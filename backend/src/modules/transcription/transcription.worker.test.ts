import { describe, expect, it, vi } from 'vitest';
import { InMemoryVideoStore } from '../../../test/fakes/in-memory-video-store.js';
import { silentLogger } from '../../../test/helpers.js';
import { TranscriptionWorker, type VideoProcessor } from './transcription.worker.js';

const options = {
  concurrency: 1,
  pollIntervalMs: 5,
  maxAttempts: 2,
  retryDelaySeconds: 0,
  staleJobMinutes: 10,
};

async function seed(store: InMemoryVideoStore) {
  await store.create({
    id: 'v1',
    ownerId: 'alice',
    originalName: 'a.mp4',
    storageKey: 'videos/v1.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 1,
    durationSeconds: 1,
  });
}

describe('TranscriptionWorker', () => {
  it('returns false when the queue is empty', async () => {
    const worker = new TranscriptionWorker(new InMemoryVideoStore(), { process: vi.fn() }, options, silentLogger);
    expect(await worker.runOnce()).toBe(false);
  });

  it('hands claimed videos to the processor', async () => {
    const store = new InMemoryVideoStore();
    await seed(store);
    const processor: VideoProcessor = { process: vi.fn().mockResolvedValue(undefined) };
    const worker = new TranscriptionWorker(store, processor, options, silentLogger);

    expect(await worker.runOnce()).toBe(true);
    expect(processor.process).toHaveBeenCalledWith(expect.objectContaining({ id: 'v1', status: 'transcribing' }));
  });

  it('retries failed jobs, then marks them failed when attempts run out', async () => {
    const store = new InMemoryVideoStore();
    await seed(store);
    const processor: VideoProcessor = { process: vi.fn().mockRejectedValue(new Error('boom')) };
    const worker = new TranscriptionWorker(store, processor, options, silentLogger);

    await worker.runOnce();
    expect(store.videos.get('v1')).toMatchObject({ status: 'pending', attempts: 1, errorMessage: 'boom' });

    await worker.runOnce();
    expect(store.videos.get('v1')).toMatchObject({ status: 'failed', attempts: 2 });
    expect(await worker.runOnce()).toBe(false);
  });

  it('starts, processes in the background and stops gracefully', async () => {
    const store = new InMemoryVideoStore();
    await seed(store);
    let markProcessed!: () => void;
    const processed = new Promise<void>((resolve) => (markProcessed = resolve));
    const processor: VideoProcessor = { process: async () => markProcessed() };
    const worker = new TranscriptionWorker(store, processor, options, silentLogger);

    await worker.start();
    await processed;
    await expect(worker.stop()).resolves.toBeUndefined();
  });
});
