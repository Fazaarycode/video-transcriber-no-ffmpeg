import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { InMemoryObjectStorage } from '../../../test/fakes/in-memory-object-storage.js';
import { InMemoryVideoStore } from '../../../test/fakes/in-memory-video-store.js';
import { buildMovie } from '../../../test/fixtures/movie.js';
import { silentLogger, tempDir } from '../../../test/helpers.js';
import { inspectMovieFile } from './media-inspector.js';
import { VideoUploadService } from './video-upload.service.js';

async function setup(movie: Buffer, fileName = 'clip.mp4') {
  const store = new InMemoryVideoStore();
  const storage = new InMemoryObjectStorage();
  const service = new VideoUploadService({
    videos: store,
    storage,
    inspectMovieFile,
    maxDurationSeconds: 90,
    logger: silentLogger,
    generateId: () => '11111111-1111-4111-8111-111111111111',
  });
  const filePath = path.join(tempDir(), 'upload.tmp');
  await writeFile(filePath, movie);
  const file = { path: filePath, originalName: fileName, sizeBytes: movie.length };
  return { store, storage, service, file };
}

describe('VideoUploadService', () => {
  it('stores the file and creates a pending video', async () => {
    const { service, storage, file } = await setup(buildMovie({ durationSeconds: 60 }));
    const video = await service.upload('alice', file);

    expect(video).toMatchObject({
      ownerId: 'alice',
      status: 'pending',
      mimeType: 'video/mp4',
      durationSeconds: 60,
      storageKey: 'videos/11111111-1111-4111-8111-111111111111.mp4',
    });
    expect(storage.objects.get(video.storageKey)?.contentType).toBe('video/mp4');
  });

  it('accepts .mov files as video/quicktime', async () => {
    const { service, file } = await setup(buildMovie({ durationSeconds: 5, brand: 'qt' }), 'IMG_0001.MOV');
    expect((await service.upload('alice', file)).mimeType).toBe('video/quicktime');
  });

  it('rejects videos longer than 90 seconds with 422', async () => {
    const { service, storage, file } = await setup(buildMovie({ durationSeconds: 90.5 }));
    await expect(service.upload('alice', file)).rejects.toMatchObject({ status: 422 });
    expect(storage.objects.size).toBe(0);
  });

  it('rejects unsupported extensions and non-video content with 415', async () => {
    const wrongExt = await setup(buildMovie({ durationSeconds: 5 }), 'clip.avi');
    await expect(wrongExt.service.upload('alice', wrongExt.file)).rejects.toMatchObject({ status: 415 });

    const notVideo = await setup(Buffer.from('hello'), 'clip.mp4');
    await expect(notVideo.service.upload('alice', notVideo.file)).rejects.toMatchObject({ status: 415 });
  });

  it('removes the stored object when the database insert fails', async () => {
    const { service, store, storage, file } = await setup(buildMovie({ durationSeconds: 5 }));
    vi.spyOn(store, 'create').mockRejectedValueOnce(new Error('db down'));

    await expect(service.upload('alice', file)).rejects.toThrow('db down');
    expect(storage.objects.size).toBe(0);
  });
});
