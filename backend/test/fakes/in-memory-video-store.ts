import type { IndexedSegment, SegmentIndex } from '../../src/modules/search/segment-index.js';
import type { CompletedTranscription, EmbeddedSegment } from '../../src/modules/transcription/transcript.model.js';
import type { RetryPolicy, TranscriptionJobQueue } from '../../src/modules/transcription/transcription-queue.js';
import type { NewVideo, Video, VideoStatus } from '../../src/modules/videos/video.model.js';
import type { VideoRepository } from '../../src/modules/videos/video.repository.js';

/**
 * In-memory stand-in for the three Postgres adapters. It implements the same ports,
 * which is what lets services and HTTP routes be tested without a database.
 */
export class InMemoryVideoStore implements VideoRepository, TranscriptionJobQueue, SegmentIndex {
  readonly videos = new Map<string, Video>();
  readonly segments = new Map<string, EmbeddedSegment[]>();
  private clock = Date.parse('2026-01-01T00:00:00Z');

  private now(): Date {
    this.clock += 1000;
    return new Date(this.clock);
  }

  private update(id: string, patch: Partial<Video>): Video {
    const video = { ...this.videos.get(id)!, ...patch, updatedAt: this.now() };
    this.videos.set(id, video);
    return video;
  }

  // --- VideoRepository ---
  async create(input: NewVideo): Promise<Video> {
    const now = this.now();
    const video: Video = {
      ...input,
      status: 'pending',
      attempts: 0,
      errorMessage: null,
      transcriptKey: null,
      language: null,
      summary: null,
      createdAt: now,
      updatedAt: now,
    };
    this.videos.set(video.id, video);
    return video;
  }

  async findForOwner(id: string, ownerId: string): Promise<Video | null> {
    const video = this.videos.get(id);
    return video && video.ownerId === ownerId ? video : null;
  }

  async listForOwner(ownerId: string): Promise<Video[]> {
    return [...this.videos.values()]
      .filter((video) => video.ownerId === ownerId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async deleteForOwner(id: string, ownerId: string): Promise<boolean> {
    if (!(await this.findForOwner(id, ownerId))) return false;
    this.segments.delete(id);
    return this.videos.delete(id);
  }

  async requeueFailed(id: string, ownerId: string): Promise<Video | null> {
    const video = await this.findForOwner(id, ownerId);
    if (!video || video.status !== 'failed') return null;
    return this.update(id, { status: 'pending', attempts: 0, errorMessage: null });
  }

  // --- TranscriptionJobQueue ---
  async claimNext(): Promise<Video | null> {
    const next = [...this.videos.values()]
      .filter((video) => video.status === 'pending')
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];
    if (!next) return null;
    return this.update(next.id, { status: 'transcribing', attempts: next.attempts + 1 });
  }

  async complete(videoId: string, result: CompletedTranscription): Promise<boolean> {
    if (!this.videos.has(videoId)) return false;
    this.segments.set(videoId, result.segments);
    this.update(videoId, {
      status: 'ready',
      errorMessage: null,
      transcriptKey: result.transcriptKey,
      language: result.language,
      summary: result.summary,
    });
    return true;
  }

  async fail(videoId: string, errorMessage: string, policy: RetryPolicy): Promise<VideoStatus> {
    const video = this.videos.get(videoId)!;
    const status: VideoStatus = video.attempts >= policy.maxAttempts ? 'failed' : 'pending';
    this.update(videoId, { status, errorMessage });
    return status;
  }

  async recoverStale(): Promise<number> {
    return 0;
  }

  // --- SegmentIndex ---
  async findByVideo(videoId: string): Promise<IndexedSegment[]> {
    const video = this.videos.get(videoId);
    return (this.segments.get(videoId) ?? []).map((segment) => ({
      ...segment,
      videoId,
      videoName: video?.originalName ?? '',
    }));
  }

  async findByOwner(ownerId: string): Promise<IndexedSegment[]> {
    const ready = [...this.videos.values()].filter((v) => v.ownerId === ownerId && v.status === 'ready');
    return (await Promise.all(ready.map((video) => this.findByVideo(video.id)))).flat();
  }
}
