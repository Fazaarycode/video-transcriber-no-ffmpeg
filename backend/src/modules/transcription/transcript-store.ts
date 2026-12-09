import type { ObjectStorage } from '../../providers/storage/object-storage.js';
import type { TranscriptDocument } from './transcript.model.js';

/** Persists transcript documents as JSON in object storage (Cloudflare R2). */
export interface TranscriptStore {
  /** Saves the document and returns its storage key. */
  save(document: TranscriptDocument): Promise<string>;
  load(key: string): Promise<TranscriptDocument>;
  delete(key: string): Promise<void>;
}

export function transcriptStorageKey(videoId: string): string {
  return `transcripts/${videoId}.json`;
}

export class ObjectStorageTranscriptStore implements TranscriptStore {
  constructor(private readonly storage: ObjectStorage) {}

  async save(document: TranscriptDocument): Promise<string> {
    const key = transcriptStorageKey(document.videoId);
    await this.storage.putObject(key, JSON.stringify(document, null, 2), 'application/json');
    return key;
  }

  async load(key: string): Promise<TranscriptDocument> {
    const buffer = await this.storage.getObject(key);
    return JSON.parse(buffer.toString('utf8')) as TranscriptDocument;
  }

  async delete(key: string): Promise<void> {
    await this.storage.delete(key);
  }
}
