import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Embedder, Transcriber } from '../../providers/ai/ai.ports.js';
import type { ObjectStorage } from '../../providers/storage/object-storage.js';
import type { Logger } from '../../shared/logger.js';
import type { Video } from '../videos/video.model.js';
import type { TranscriptStore } from './transcript-store.js';
import type { TranscriptionJobQueue } from './transcription-queue.js';

export interface TranscriptionProcessorDeps {
  storage: ObjectStorage;
  transcriber: Transcriber;
  embedder: Embedder;
  transcripts: TranscriptStore;
  queue: TranscriptionJobQueue;
  tmpDir: string;
  logger: Logger;
  now?: () => Date;
}

/**
 * Processes one claimed video:
 *   download from storage → speech-to-text → embed segments →
 *   save transcript JSON to storage → index segments + mark `ready`.
 * Errors propagate to the worker, which applies the retry policy.
 */
export class TranscriptionProcessor {
  constructor(private readonly deps: TranscriptionProcessorDeps) {}

  async process(video: Video): Promise<void> {
    const { storage, transcriber, embedder, transcripts, queue, logger } = this.deps;
    await mkdir(this.deps.tmpDir, { recursive: true });
    const localPath = path.join(this.deps.tmpDir, `job-${video.id}${path.extname(video.storageKey)}`);

    try {
      await storage.downloadToFile(video.storageKey, localPath);

      const transcription = await transcriber.transcribe({ filePath: localPath, mimeType: video.mimeType });
      const embeddings = await embedder.embedDocuments(transcription.segments.map((s) => s.text));

      const transcriptKey = await transcripts.save({
        videoId: video.id,
        model: transcriber.model,
        createdAt: (this.deps.now?.() ?? new Date()).toISOString(),
        ...transcription,
      });

      const completed = await queue.complete(video.id, {
        transcriptKey,
        language: transcription.language,
        summary: transcription.summary,
        segments: transcription.segments.map((segment, i) => ({ ...segment, embedding: embeddings[i]! })),
      });
      if (!completed) {
        // The user deleted the video mid-transcription: don't leave an orphaned transcript in storage.
        await transcripts.delete(transcriptKey);
        logger.info({ videoId: video.id }, 'Video was deleted during transcription; discarded result');
        return;
      }

      logger.info({ videoId: video.id, segments: transcription.segments.length }, 'Video transcribed');
    } finally {
      await rm(localPath, { force: true });
    }
  }
}
