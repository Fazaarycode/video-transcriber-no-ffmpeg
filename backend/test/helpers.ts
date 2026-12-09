import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { loadOpenApiDocument } from '../src/container.js';
import { AuthService, SessionTokenService } from '../src/modules/auth/auth.service.js';
import { SearchService } from '../src/modules/search/search.service.js';
import { ObjectStorageTranscriptStore } from '../src/modules/transcription/transcript-store.js';
import { inspectMovieFile } from '../src/modules/videos/media-inspector.js';
import { createUploadMiddleware } from '../src/modules/videos/video.http.js';
import { VideoService } from '../src/modules/videos/video.service.js';
import { VideoUploadService } from '../src/modules/videos/video-upload.service.js';
import { createLogger } from '../src/shared/logger.js';
import { FakeEmbedder } from './fakes/fake-ai.js';
import { InMemoryObjectStorage } from './fakes/in-memory-object-storage.js';
import { InMemoryVideoStore } from './fakes/in-memory-video-store.js';

export const silentLogger = createLogger('silent', 'test');

export const TEST_USERS = [
  { username: 'alice', password: 'alice-pass' },
  { username: 'bob', password: 'bob-pass' },
];

export function tempDir(prefix = 'shorts-test-'): string {
  return mkdtempSync(path.join(os.tmpdir(), prefix));
}

/**
 * The real Express app wired with in-memory adapters.
 * supertest speaks plain HTTP, and cookie jars drop `Secure` cookies over HTTP,
 * so agent-based tests run with `cookieSecure: false`.
 */
export function buildTestApp({ cookieSecure = false } = {}) {
  const store = new InMemoryVideoStore();
  const storage = new InMemoryObjectStorage();
  const embedder = new FakeEmbedder({ trek: 'hiking', trekking: 'hiking', espresso: 'coffee' });
  const transcripts = new ObjectStorageTranscriptStore(storage);

  const app = createApp({
    logger: silentLogger,
    cookieSecure,
    openApiDocument: loadOpenApiDocument(),
    authService: new AuthService(TEST_USERS),
    tokens: new SessionTokenService('test-secret-that-is-at-least-32-characters', 3600),
    videoService: new VideoService({ videos: store, storage, transcripts, logger: silentLogger }),
    uploadService: new VideoUploadService({
      videos: store,
      storage,
      inspectMovieFile,
      maxDurationSeconds: 90,
      logger: silentLogger,
    }),
    searchService: new SearchService({
      videos: store,
      index: store,
      embedder,
      options: { minScore: 0.5, keywordBoost: 0.15, defaultLimit: 10 },
    }),
    uploadMiddleware: createUploadMiddleware(tempDir(), 5 * 1024 * 1024),
    healthCheck: async () => undefined,
  });

  return { app, store, storage, embedder, transcripts };
}
