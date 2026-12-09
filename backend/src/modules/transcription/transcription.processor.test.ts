import { readdir } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { FakeEmbedder, FakeTranscriber, sampleTranscription } from '../../../test/fakes/fake-ai.js';
import { InMemoryObjectStorage } from '../../../test/fakes/in-memory-object-storage.js';
import { InMemoryVideoStore } from '../../../test/fakes/in-memory-video-store.js';
import { silentLogger, tempDir } from '../../../test/helpers.js';
import { ObjectStorageTranscriptStore } from './transcript-store.js';
import { TranscriptionProcessor } from './transcription.processor.js';

async function setup(transcriber: FakeTranscriber) {
  const store = new InMemoryVideoStore();
  const storage = new InMemoryObjectStorage();
  const transcripts = new ObjectStorageTranscriptStore(storage);
  const tmpDir = tempDir();
  const processor = new TranscriptionProcessor({
    storage,
    transcriber,
    embedder: new FakeEmbedder(),
    transcripts,
    queue: store,
    tmpDir,
    logger: silentLogger,
    now: () => new Date('2026-02-03T04:05:06Z'),
  });

  await storage.putObject('videos/v1.mov', Buffer.from('movie-bytes'), 'video/quicktime');
  await store.create({
    id: 'v1',
    ownerId: 'alice',
    originalName: 'clip.mov',
    storageKey: 'videos/v1.mov',
    mimeType: 'video/quicktime',
    sizeBytes: 11,
    durationSeconds: 12,
  });
  const claimed = (await store.claimNext())!;
  return { store, storage, transcripts, processor, claimed, tmpDir };
}

describe('TranscriptionProcessor', () => {
  it('transcribes, saves the transcript JSON to storage, indexes segments and marks ready', async () => {
    const transcriber = new FakeTranscriber(sampleTranscription);
    const { store, transcripts, processor, claimed } = await setup(transcriber);

    await processor.process(claimed);

    expect(transcriber.calls[0]?.mimeType).toBe('video/quicktime');
    const video = store.videos.get('v1')!;
    expect(video).toMatchObject({ status: 'ready', transcriptKey: 'transcripts/v1.json', language: 'en' });

    const document = await transcripts.load('transcripts/v1.json');
    expect(document).toMatchObject({
      videoId: 'v1',
      model: 'fake-stt',
      createdAt: '2026-02-03T04:05:06.000Z',
      segments: sampleTranscription.segments,
    });

    const indexed = store.segments.get('v1')!;
    expect(indexed).toHaveLength(3);
    expect(indexed[0]!.embedding.length).toBeGreaterThan(0);
  });

  it('discards the transcript when the video was deleted mid-transcription', async () => {
    const { store, storage, processor, claimed } = await setup(new FakeTranscriber(sampleTranscription));
    await store.deleteForOwner('v1', 'alice');

    await expect(processor.process(claimed)).resolves.toBeUndefined();
    expect(storage.objects.has('transcripts/v1.json')).toBe(false);
  });

  it('propagates failures and always removes the temp file', async () => {
    const { processor, claimed, tmpDir, store } = await setup(new FakeTranscriber(new Error('quota exceeded')));

    await expect(processor.process(claimed)).rejects.toThrow('quota exceeded');
    expect(await readdir(tmpDir)).toEqual([]);
    expect(store.videos.get('v1')!.status).toBe('transcribing'); // the worker decides what happens next
  });
});
