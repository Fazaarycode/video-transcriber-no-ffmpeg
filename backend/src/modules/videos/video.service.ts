import { ConflictError, NotFoundError } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import type { ObjectStorage, PlaybackSource } from '../../providers/storage/object-storage.js';
import type { TranscriptDocument } from '../transcription/transcript.model.js';
import type { TranscriptStore } from '../transcription/transcript-store.js';
import type { Video } from './video.model.js';
import type { VideoRepository } from './video.repository.js';

export interface VideoServiceDeps {
  videos: VideoRepository;
  storage: ObjectStorage;
  transcripts: TranscriptStore;
  logger: Logger;
}

/** Read and management use cases for a user's videos. */
export class VideoService {
  constructor(private readonly deps: VideoServiceDeps) {}

  list(ownerId: string): Promise<Video[]> {
    return this.deps.videos.listForOwner(ownerId);
  }

  async get(ownerId: string, videoId: string): Promise<Video> {
    const video = await this.deps.videos.findForOwner(videoId, ownerId);
    if (!video) throw new NotFoundError('Video not found');
    return video;
  }

  async getTranscript(ownerId: string, videoId: string): Promise<TranscriptDocument> {
    const video = await this.get(ownerId, videoId);
    if (video.status !== 'ready' || !video.transcriptKey) {
      throw new ConflictError(`Transcript is not available yet (status: ${video.status})`);
    }
    return this.deps.transcripts.load(video.transcriptKey);
  }

  async getPlaybackSource(ownerId: string, videoId: string): Promise<PlaybackSource> {
    const video = await this.get(ownerId, videoId);
    return this.deps.storage.getPlaybackSource(video.storageKey, video.mimeType);
  }

  async retry(ownerId: string, videoId: string): Promise<Video> {
    const video = await this.get(ownerId, videoId);
    const requeued = await this.deps.videos.requeueFailed(video.id, ownerId);
    if (!requeued) throw new ConflictError(`Only failed videos can be retried (status: ${video.status})`);
    return requeued;
  }

  async delete(ownerId: string, videoId: string): Promise<void> {
    const video = await this.get(ownerId, videoId);
    await this.deps.videos.deleteForOwner(video.id, ownerId);
    // The database row is the source of truth; orphaned objects are only logged.
    const cleanups = [this.deps.storage.delete(video.storageKey)];
    if (video.transcriptKey) cleanups.push(this.deps.transcripts.delete(video.transcriptKey));
    const results = await Promise.allSettled(cleanups);
    for (const result of results) {
      if (result.status === 'rejected') {
        this.deps.logger.warn({ err: result.reason, videoId }, 'Failed to delete stored object');
      }
    }
  }
}
