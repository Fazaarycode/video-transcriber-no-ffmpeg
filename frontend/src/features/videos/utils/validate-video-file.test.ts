import { describe, expect, it } from 'vitest';
import { validateDuration, validateVideoFile } from './validate-video-file';

describe('validateVideoFile', () => {
  it('accepts mp4 and mov (any case)', () => {
    expect(validateVideoFile({ name: 'a.mp4', size: 10 })).toEqual({ ok: true });
    expect(validateVideoFile({ name: 'IMG_01.MOV', size: 10 })).toEqual({ ok: true });
  });

  it('rejects other formats, empty and oversized files', () => {
    expect(validateVideoFile({ name: 'a.webm', size: 10 })).toMatchObject({ ok: false });
    expect(validateVideoFile({ name: 'noext', size: 10 })).toMatchObject({ ok: false });
    expect(validateVideoFile({ name: 'a.mp4', size: 0 })).toMatchObject({ ok: false });
    expect(validateVideoFile({ name: 'a.mp4', size: 201 * 1024 * 1024 })).toMatchObject({ ok: false });
  });
});

describe('validateDuration', () => {
  it('allows up to 90 seconds and unknown durations', () => {
    expect(validateDuration(90)).toEqual({ ok: true });
    expect(validateDuration(null)).toEqual({ ok: true });
  });

  it('rejects longer videos with a helpful message', () => {
    expect(validateDuration(95)).toEqual({ ok: false, reason: expect.stringMatching(/90 seconds.*95s/) });
  });
});
