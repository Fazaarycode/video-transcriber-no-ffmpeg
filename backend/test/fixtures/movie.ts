/** Builds minimal but structurally valid MP4/MOV containers for tests. */

function box(type: string, payload: Buffer): Buffer {
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + payload.length, 0);
  header.write(type, 4, 'latin1');
  return Buffer.concat([header, payload]);
}

function mvhd(durationSeconds: number, timescale: number, version: 0 | 1): Buffer {
  const duration = Math.round(durationSeconds * timescale);
  if (version === 1) {
    const payload = Buffer.alloc(32);
    payload.writeUInt8(1, 0);
    payload.writeUInt32BE(timescale, 20);
    payload.writeBigUInt64BE(BigInt(duration), 24);
    return box('mvhd', payload);
  }
  const payload = Buffer.alloc(20);
  payload.writeUInt32BE(timescale, 12);
  payload.writeUInt32BE(duration, 16);
  return box('mvhd', payload);
}

export interface MovieOptions {
  durationSeconds: number;
  brand?: string;
  timescale?: number;
  version?: 0 | 1;
  /** Put `moov` after `mdat` like many cameras do (non "fast start"). */
  moovAtEnd?: boolean;
}

export function buildMovie(options: MovieOptions): Buffer {
  const ftyp = box('ftyp', Buffer.from(`${(options.brand ?? 'isom').padEnd(4)}\0\0\0\0isommp42`, 'latin1'));
  const moov = box('moov', Buffer.concat([mvhd(options.durationSeconds, options.timescale ?? 1000, options.version ?? 0)]));
  const mdat = box('mdat', Buffer.alloc(256, 7));
  return Buffer.concat(options.moovAtEnd ? [ftyp, mdat, moov] : [ftyp, moov, mdat]);
}
