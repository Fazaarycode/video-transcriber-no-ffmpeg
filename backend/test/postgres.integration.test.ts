import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createDatabase, migrate, type Database } from '../src/db/database.js';
import { PgSegmentIndex } from '../src/modules/search/pg-segment-index.js';
import { PgTranscriptionQueue } from '../src/modules/transcription/pg-transcription-queue.js';
import { PgVideoRepository } from '../src/modules/videos/pg-video.repository.js';
import { silentLogger } from './helpers.js';

/**
 * Exercises the real Postgres adapters. Runs only when TEST_DATABASE_URL is set, e.g.
 *   docker run --rm -d -p 5433:5432 -e POSTGRES_PASSWORD=test postgres:17-alpine
 *   TEST_DATABASE_URL=postgres://postgres:test@localhost:5433/postgres npm test
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('Postgres adapters', () => {
  let db: Database;
  let videos: PgVideoRepository;
  let queue: PgTranscriptionQueue;
  let index: PgSegmentIndex;

  const newVideo = (ownerId = 'alice') => ({
    id: randomUUID(),
    ownerId,
    originalName: 'clip.mp4',
    storageKey: 'videos/x.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 1234,
    durationSeconds: 12.5,
  });

  beforeAll(async () => {
    db = createDatabase(url!);
    await migrate(db, silentLogger);
    await migrate(db, silentLogger); // idempotent
    videos = new PgVideoRepository(db);
    queue = new PgTranscriptionQueue(db);
    index = new PgSegmentIndex(db);
  });

  beforeEach(async () => {
    await db.query('TRUNCATE videos CASCADE');
  });

  afterAll(async () => {
    await db?.end();
  });

  it('creates, lists (owner scoped) and deletes videos', async () => {
    const created = await videos.create(newVideo());
    await videos.create(newVideo('bob'));

    expect(created).toMatchObject({ status: 'pending', sizeBytes: 1234, attempts: 0 });
    expect(await videos.listForOwner('alice')).toHaveLength(1);
    expect(await videos.findForOwner(created.id, 'bob')).toBeNull();
    expect(await videos.deleteForOwner(created.id, 'alice')).toBe(true);
    expect(await videos.findForOwner(created.id, 'alice')).toBeNull();
  });

  it('never hands the same job to two concurrent workers', async () => {
    await Promise.all(Array.from({ length: 5 }, () => videos.create(newVideo())));
    const claims = await Promise.all(Array.from({ length: 8 }, () => queue.claimNext()));
    const ids = claims.filter(Boolean).map((video) => video!.id);
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
  });

  it('completes a job: stores segments with embeddings and marks ready', async () => {
    const video = await videos.create(newVideo());
    await queue.claimNext();
    await queue.complete(video.id, {
      transcriptKey: `transcripts/${video.id}.json`,
      language: 'en',
      summary: 'Summary',
      segments: [
        { index: 0, startSeconds: 0, endSeconds: 1.5, text: 'hello', embedding: [0.1, 0.2, 0.3] },
        { index: 1, startSeconds: 1.5, endSeconds: 3, text: 'world', embedding: [0.3, 0.2, 0.1] },
      ],
    });

    expect(await videos.findForOwner(video.id, 'alice')).toMatchObject({
      status: 'ready',
      transcriptKey: `transcripts/${video.id}.json`,
      language: 'en',
    });
    const segments = await index.findByVideo(video.id);
    expect(segments.map((s) => s.text)).toEqual(['hello', 'world']);
    expect(segments[0]!.embedding[1]).toBeCloseTo(0.2);
    expect(await index.findByOwner('alice')).toHaveLength(2);
    expect(await index.findByOwner('bob')).toHaveLength(0);
  });

  it('reports when the video was deleted before completion', async () => {
    const video = await videos.create(newVideo());
    await queue.claimNext();
    await videos.deleteForOwner(video.id, 'alice');
    const completed = await queue.complete(video.id, {
      transcriptKey: 'k',
      language: null,
      summary: null,
      segments: [{ index: 0, startSeconds: 0, endSeconds: 1, text: 'x', embedding: [1] }],
    });
    expect(completed).toBe(false);
  });

  it('retries with back-off, then fails, and can be re-queued', async () => {
    const video = await videos.create(newVideo());
    const policy = { maxAttempts: 2, retryDelaySeconds: 60 };

    await queue.claimNext();
    expect(await queue.fail(video.id, 'first', policy)).toBe('pending');
    expect(await queue.claimNext()).toBeNull(); // back-off: not available yet

    await db.query('UPDATE videos SET available_at = now()');
    await queue.claimNext();
    expect(await queue.fail(video.id, 'second', policy)).toBe('failed');

    const requeued = await videos.requeueFailed(video.id, 'alice');
    expect(requeued).toMatchObject({ status: 'pending', attempts: 0, errorMessage: null });
  });

  it('recovers jobs stuck in transcribing', async () => {
    const video = await videos.create(newVideo());
    await queue.claimNext();
    await db.query(`UPDATE videos SET updated_at = now() - interval '1 hour' WHERE id = $1`, [video.id]);

    expect(await queue.recoverStale(10)).toBe(1);
    expect((await videos.findForOwner(video.id, 'alice'))!.status).toBe('pending');
  });
});
