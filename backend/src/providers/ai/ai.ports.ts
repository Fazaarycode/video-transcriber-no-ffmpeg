import type { Transcription } from '../../modules/transcription/transcript.model.js';

export interface TranscriptionInput {
  filePath: string;
  mimeType: string;
}

/** Speech-to-text port. */
export interface Transcriber {
  readonly model: string;
  transcribe(input: TranscriptionInput): Promise<Transcription>;
}

/**
 * Sentence-embedding port. Documents and queries are embedded separately because
 * retrieval models optimise each side differently (asymmetric search).
 */
export interface Embedder {
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}
