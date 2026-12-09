import { readFileSync } from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import { parse as parseYaml } from 'yaml';
import type { AppConfig } from './config/env.js';
import { createDatabase, type Database } from './db/database.js';
import { AuthService, SessionTokenService } from './modules/auth/auth.service.js';
import { PgSegmentIndex } from './modules/search/pg-segment-index.js';
import { SearchService } from './modules/search/search.service.js';
import { PgTranscriptionQueue } from './modules/transcription/pg-transcription-queue.js';
import { ObjectStorageTranscriptStore } from './modules/transcription/transcript-store.js';
import { TranscriptionProcessor } from './modules/transcription/transcription.processor.js';
import { TranscriptionWorker } from './modules/transcription/transcription.worker.js';
import { inspectMovieFile } from './modules/videos/media-inspector.js';
import { PgVideoRepository } from './modules/videos/pg-video.repository.js';
import { createUploadMiddleware } from './modules/videos/video.http.js';
import { VideoService } from './modules/videos/video.service.js';
import { VideoUploadService } from './modules/videos/video-upload.service.js';
import { GeminiEmbedder } from './providers/ai/gemini-embedder.js';
import { GeminiTranscriber } from './providers/ai/gemini-transcriber.js';
import { LocalObjectStorage } from './providers/storage/local-object-storage.js';
import type { ObjectStorage } from './providers/storage/object-storage.js';
import { R2ObjectStorage } from './providers/storage/r2-object-storage.js';
import type { Logger } from './shared/logger.js';
import type { AppDeps } from './app.js';

/**
 * Composition root: the only place that knows concrete implementations.
 * Everything else depends on interfaces (ports) and receives them via constructors.
 */

function createStorage(config: AppConfig): ObjectStorage {
  return config.storage.driver === 'r2'
    ? new R2ObjectStorage(config.storage)
    : new LocalObjectStorage(config.storage.directory);
}

export function loadOpenApiDocument(): Record<string, unknown> {
  const specPath = path.resolve(process.cwd(), 'openapi/openapi.yaml');
  return parseYaml(readFileSync(specPath, 'utf8')) as Record<string, unknown>;
}

function createShared(config: AppConfig) {
  const db = createDatabase(config.databaseUrl);
  const storage = createStorage(config);
  const ai = new GoogleGenAI({ apiKey: config.gemini.apiKey });
  const embedder = new GeminiEmbedder(ai, config.gemini.embeddingModel, config.gemini.embeddingDimensions);
  const transcripts = new ObjectStorageTranscriptStore(storage);
  return { db, storage, ai, embedder, transcripts };
}

export function createApiContainer(config: AppConfig, logger: Logger): { db: Database; appDeps: AppDeps } {
  const { db, storage, embedder, transcripts } = createShared(config);
  const videos = new PgVideoRepository(db);

  return {
    db,
    appDeps: {
      logger,
      cookieSecure: config.auth.cookieSecure,
      openApiDocument: loadOpenApiDocument(),
      authService: new AuthService(config.auth.demoUsers),
      tokens: new SessionTokenService(config.auth.jwtSecret, config.auth.sessionTtlMinutes * 60),
      videoService: new VideoService({ videos, storage, transcripts, logger }),
      uploadService: new VideoUploadService({
        videos,
        storage,
        inspectMovieFile,
        maxDurationSeconds: config.upload.maxDurationSeconds,
        logger,
      }),
      searchService: new SearchService({
        videos,
        index: new PgSegmentIndex(db),
        embedder,
        options: config.search,
      }),
      uploadMiddleware: createUploadMiddleware(config.upload.tmpDir, config.upload.maxBytes),
      healthCheck: async () => {
        await db.query('SELECT 1');
      },
    },
  };
}

export function createWorkerContainer(config: AppConfig, logger: Logger) {
  const { db, storage, ai, embedder, transcripts } = createShared(config);
  const queue = new PgTranscriptionQueue(db);
  const processor = new TranscriptionProcessor({
    storage,
    transcriber: new GeminiTranscriber(ai, config.gemini.transcriptionModel),
    embedder,
    transcripts,
    queue,
    tmpDir: path.join(config.upload.tmpDir, 'jobs'),
    logger,
  });
  const worker = new TranscriptionWorker(queue, processor, config.worker, logger);
  return { db, worker };
}
