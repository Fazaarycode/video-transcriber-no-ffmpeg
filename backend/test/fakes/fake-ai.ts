import { createHash } from 'node:crypto';
import type { Embedder, Transcriber, TranscriptionInput } from '../../src/providers/ai/ai.ports.js';
import type { Transcription } from '../../src/modules/transcription/transcript.model.js';

const DIMENSIONS = 64;

/**
 * Deterministic bag-of-words embedder: each word is hashed into one of 64 buckets.
 * Texts sharing words get a high cosine similarity, which is enough to exercise ranking.
 * An optional synonym map lets tests simulate "semantic" matches.
 */
export class FakeEmbedder implements Embedder {
  readonly queries: string[] = [];

  constructor(private readonly synonyms: Record<string, string> = {}) {}

  private vector(text: string): number[] {
    const vector = new Array<number>(DIMENSIONS).fill(0);
    for (const raw of text.toLowerCase().match(/[a-z0-9']+/g) ?? []) {
      const word = this.synonyms[raw] ?? raw;
      const bucket = createHash('md5').update(word).digest().readUInt32BE(0) % DIMENSIONS;
      vector[bucket]! += 1;
    }
    return vector;
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return texts.map((text) => this.vector(text));
  }

  async embedQuery(text: string): Promise<number[]> {
    this.queries.push(text);
    return this.vector(text);
  }
}

export class FakeTranscriber implements Transcriber {
  readonly model = 'fake-stt';
  readonly calls: TranscriptionInput[] = [];

  constructor(private readonly result: Transcription | Error) {}

  async transcribe(input: TranscriptionInput): Promise<Transcription> {
    this.calls.push(input);
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }
}

export const sampleTranscription: Transcription = {
  language: 'en',
  summary: 'A quick tour of a mountain hike and a coffee recommendation.',
  segments: [
    { index: 0, startSeconds: 0, endSeconds: 3.5, text: 'Welcome back to the channel everyone.' },
    { index: 1, startSeconds: 3.5, endSeconds: 8, text: 'Today we are hiking up the mountain trail.' },
    { index: 2, startSeconds: 8, endSeconds: 12.2, text: 'My favourite coffee shop is right at the bottom.' },
  ],
};
