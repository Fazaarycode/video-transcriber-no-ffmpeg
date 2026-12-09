import { describe, expect, it } from 'vitest';
import { parseTranscriptionResponse } from './transcription-response.js';

describe('parseTranscriptionResponse', () => {
  it('maps model output to indexed, sorted segments', () => {
    const result = parseTranscriptionResponse(
      JSON.stringify({
        language: 'en',
        summary: ' A short demo. ',
        segments: [
          { start: 4.123, end: 6, text: 'Second   sentence.' },
          { start: 0, end: 4.1, text: 'First sentence.' },
        ],
      }),
    );
    expect(result).toEqual({
      language: 'en',
      summary: 'A short demo.',
      segments: [
        { index: 0, startSeconds: 0, endSeconds: 4.1, text: 'First sentence.' },
        { index: 1, startSeconds: 4.12, endSeconds: 6, text: 'Second sentence.' },
      ],
    });
  });

  it('accepts "MM:SS" timestamps', () => {
    const result = parseTranscriptionResponse(
      JSON.stringify({ segments: [{ start: '00:05', end: '1:02.5', text: 'hi' }] }),
    );
    expect(result.segments[0]).toMatchObject({ startSeconds: 5, endSeconds: 62.5 });
  });

  it('drops empty segments and fixes end < start', () => {
    const result = parseTranscriptionResponse(
      JSON.stringify({
        segments: [
          { start: 1, end: 2, text: '   ' },
          { start: 5, end: 3, text: 'oops' },
        ],
      }),
    );
    expect(result.segments).toEqual([{ index: 0, startSeconds: 5, endSeconds: 5, text: 'oops' }]);
    expect(result.language).toBeNull();
  });

  it('handles silent videos', () => {
    expect(parseTranscriptionResponse('{"language":"","summary":"","segments":[]}')).toEqual({
      language: null,
      summary: null,
      segments: [],
    });
  });

  it('rejects malformed output', () => {
    expect(() => parseTranscriptionResponse('not json')).toThrow(/invalid JSON/);
    expect(() => parseTranscriptionResponse('{"segments":"nope"}')).toThrow();
    expect(() => parseTranscriptionResponse('{"segments":[{"start":"abc","end":1,"text":"x"}]}')).toThrow();
  });
});
