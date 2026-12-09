import type { Video, VideoStatus } from '../videos/video.model.js';
import type { CompletedTranscription } from './transcript.model.js';

export interface RetryPolicy {
  maxAttempts: number;
  retryDelaySeconds: number;
}

/**
 * Job-queue port used by the transcription worker.
 * The `videos` table doubles as the queue, so a job is simply a video in `pending` state.
 */
export interface TranscriptionJobQueue {
  /** Atomically moves the oldest available `pending` video to `transcribing` and returns it. */
  claimNext(): Promise<Video | null>;
  /**
   * Stores the search index and marks the video `ready` in one transaction.
   * Returns false if the video was deleted while it was being transcribed.
   */
  complete(videoId: string, result: CompletedTranscription): Promise<boolean>;
  /** Records a failed attempt; returns the resulting status (`pending` for retry, else `failed`). */
  fail(videoId: string, errorMessage: string, policy: RetryPolicy): Promise<VideoStatus>;
  /** Returns jobs stuck in `transcribing` (e.g. worker crashed) to `pending`. */
  recoverStale(olderThanMinutes: number): Promise<number>;
}
