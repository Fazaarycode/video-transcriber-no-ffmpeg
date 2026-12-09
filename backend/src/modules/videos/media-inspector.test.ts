import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildMovie } from '../../../test/fixtures/movie.js';
import { tempDir } from '../../../test/helpers.js';
import { bufferReader, inspectMovie, inspectMovieFile } from './media-inspector.js';

describe('inspectMovie', () => {
  it('reads the duration of an MP4 (mvhd version 0)', async () => {
    const info = await inspectMovie(bufferReader(buildMovie({ durationSeconds: 42.5 })));
    expect(info).toEqual({ durationSeconds: 42.5, majorBrand: 'isom' });
  });

  it('reads 64-bit durations (mvhd version 1)', async () => {
    const info = await inspectMovie(
      bufferReader(buildMovie({ durationSeconds: 75, version: 1, timescale: 90_000 })),
    );
    expect(info?.durationSeconds).toBe(75);
  });

  it('recognises QuickTime MOV files', async () => {
    const info = await inspectMovie(bufferReader(buildMovie({ durationSeconds: 10, brand: 'qt' })));
    expect(info?.majorBrand).toBe('qt  ');
  });

  it('finds moov when it comes after mdat', async () => {
    const info = await inspectMovie(bufferReader(buildMovie({ durationSeconds: 91, moovAtEnd: true })));
    expect(info?.durationSeconds).toBe(91);
  });

  it('returns null for files that are not movies', async () => {
    expect(await inspectMovie(bufferReader(Buffer.from('definitely not a video file')))).toBeNull();
    expect(await inspectMovie(bufferReader(Buffer.alloc(0)))).toBeNull();
  });

  it('returns null for truncated containers', async () => {
    const movie = buildMovie({ durationSeconds: 5 });
    expect(await inspectMovie(bufferReader(movie.subarray(0, 30)))).toBeNull();
  });
});

describe('inspectMovieFile', () => {
  it('reads from disk', async () => {
    const file = path.join(tempDir(), 'clip.mp4');
    await writeFile(file, buildMovie({ durationSeconds: 30 }));
    expect((await inspectMovieFile(file))?.durationSeconds).toBe(30);
  });
});
