import { open } from 'node:fs/promises';

/**
 * Reads the duration of an MP4/MOV file straight from its container metadata,
 * with no ffmpeg dependency.
 *
 * Both formats are ISO Base Media / QuickTime "atom" containers:
 *   [size:uint32][type:4cc][payload...]   (size == 1 → 64-bit size follows, size == 0 → to EOF)
 * The duration lives in moov → mvhd as `duration / timescale`.
 */

export interface ByteReader {
  readonly size: number;
  read(offset: number, length: number): Promise<Buffer>;
}

export interface MovieInfo {
  durationSeconds: number;
  /** ftyp major brand, e.g. "isom", "mp42" or "qt  " (QuickTime). Null for legacy MOVs without ftyp. */
  majorBrand: string | null;
}

interface Box {
  type: string;
  start: number;
  headerSize: number;
  end: number;
}

const MAX_BOXES_PER_LEVEL = 10_000;

async function* iterateBoxes(reader: ByteReader, start: number, end: number): AsyncGenerator<Box> {
  let offset = start;
  let count = 0;
  while (offset + 8 <= end && count++ < MAX_BOXES_PER_LEVEL) {
    const header = await reader.read(offset, 16);
    if (header.length < 8) return;
    let size = header.readUInt32BE(0);
    const type = header.toString('latin1', 4, 8);
    let headerSize = 8;
    if (size === 1) {
      if (header.length < 16) return;
      size = Number(header.readBigUInt64BE(8));
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < headerSize || offset + size > end) return; // corrupt or truncated
    yield { type, start: offset, headerSize, end: offset + size };
    offset += size;
  }
}

async function findChild(reader: ByteReader, parent: Box, type: string): Promise<Box | undefined> {
  for await (const box of iterateBoxes(reader, parent.start + parent.headerSize, parent.end)) {
    if (box.type === type) return box;
  }
  return undefined;
}

async function readMvhdDuration(reader: ByteReader, mvhd: Box): Promise<number | null> {
  const payload = await reader.read(mvhd.start + mvhd.headerSize, 32);
  const version = payload.readUInt8(0);
  let timescale: number;
  let duration: number;
  if (version === 1) {
    if (payload.length < 32) return null;
    timescale = payload.readUInt32BE(20);
    duration = Number(payload.readBigUInt64BE(24));
  } else {
    if (payload.length < 20) return null;
    timescale = payload.readUInt32BE(12);
    duration = payload.readUInt32BE(16);
  }
  if (timescale === 0) return null;
  return duration / timescale;
}

/** Returns movie info, or null if the bytes are not a readable MP4/MOV container. */
export async function inspectMovie(reader: ByteReader): Promise<MovieInfo | null> {
  let majorBrand: string | null = null;
  for await (const box of iterateBoxes(reader, 0, reader.size)) {
    if (box.type === 'ftyp') {
      const brand = await reader.read(box.start + box.headerSize, 4);
      majorBrand = brand.length === 4 ? brand.toString('latin1') : null;
    }
    if (box.type === 'moov') {
      const mvhd = await findChild(reader, box, 'mvhd');
      if (!mvhd) return null;
      const durationSeconds = await readMvhdDuration(reader, mvhd);
      return durationSeconds === null ? null : { durationSeconds, majorBrand };
    }
  }
  return null;
}

export function bufferReader(buffer: Buffer): ByteReader {
  return {
    size: buffer.length,
    read: async (offset, length) => buffer.subarray(offset, Math.min(offset + length, buffer.length)),
  };
}

export async function inspectMovieFile(filePath: string): Promise<MovieInfo | null> {
  const handle = await open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    const reader: ByteReader = {
      size,
      read: async (offset, length) => {
        const buffer = Buffer.alloc(Math.max(0, Math.min(length, size - offset)));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, offset);
        return buffer.subarray(0, bytesRead);
      },
    };
    return await inspectMovie(reader);
  } finally {
    await handle.close();
  }
}
