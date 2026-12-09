import { z } from 'zod';
import type { TranscriptSegment, Transcription } from '../../modules/transcription/transcript.model.js';

/**
 * Parses and sanitises the JSON returned by the speech-to-text model.
 * Kept separate from the Gemini client so it can be unit-tested without network calls.
 */

/** Accepts seconds as a number or as "SS", "MM:SS", "HH:MM:SS(.ms)". */
const timestamp = z.union([z.number(), z.string()]).transform((value, ctx) => {
  if (typeof value === 'number') return value;
  const parts = value.trim().split(':').map(Number);
  if (parts.length === 0 || parts.length > 3 || parts.some((part) => Number.isNaN(part))) {
    ctx.addIssue({ code: 'custom', message: `Invalid timestamp "${value}"` });
    return z.NEVER;
  }
  return parts.reduce((total, part) => total * 60 + part, 0);
});

const responseSchema = z.object({
  language: z.string().nullish(),
  summary: z.string().nullish(),
  segments: z.array(
    z.object({
      start: timestamp,
      end: timestamp,
      text: z.string(),
    }),
  ),
});

const round = (value: number) => Math.round(value * 100) / 100;

export function parseTranscriptionResponse(raw: string): Transcription {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error('Transcription model returned invalid JSON');
  }
  const parsed = responseSchema.parse(json);

  const segments: TranscriptSegment[] = parsed.segments
    .map((segment) => ({
      text: segment.text.replace(/\s+/g, ' ').trim(),
      startSeconds: Math.max(0, segment.start),
      endSeconds: Math.max(0, segment.end),
    }))
    .filter((segment) => segment.text.length > 0)
    .sort((a, b) => a.startSeconds - b.startSeconds)
    .map((segment, index) => ({
      index,
      text: segment.text,
      startSeconds: round(segment.startSeconds),
      endSeconds: round(Math.max(segment.startSeconds, segment.endSeconds)),
    }));

  return {
    language: parsed.language?.trim() || null,
    summary: parsed.summary?.trim() || null,
    segments,
  };
}
