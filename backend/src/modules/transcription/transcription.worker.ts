import { errorMessage } from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import type { Video } from '../videos/video.model.js';
import type { RetryPolicy, TranscriptionJobQueue } from './transcription-queue.js';

export interface VideoProcessor {
  process(video: Video): Promise<void>;
}

export interface TranscriptionWorkerOptions extends RetryPolicy {
  concurrency: number;
  pollIntervalMs: number;
  staleJobMinutes: number;
}

const STALE_CHECK_INTERVAL_MS = 60_000;

/**
 * Polls the job queue and runs `concurrency` jobs in parallel.
 * Postgres row locking makes it safe to run several worker processes.
 */
export class TranscriptionWorker {
  private running = false;
  private loops: Promise<void>[] = [];
  private staleTimer?: NodeJS.Timeout;
  private wakeUp = new Set<() => void>();

  constructor(
    private readonly queue: TranscriptionJobQueue,
    private readonly processor: VideoProcessor,
    private readonly options: TranscriptionWorkerOptions,
    private readonly logger: Logger,
  ) {}

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    await this.recoverStaleJobs();
    this.staleTimer = setInterval(() => void this.recoverStaleJobs(), STALE_CHECK_INTERVAL_MS);
    this.loops = Array.from({ length: this.options.concurrency }, () => this.loop());
    this.logger.info({ concurrency: this.options.concurrency }, 'Transcription worker started');
  }

  /** Stops polling and waits for in-flight jobs to finish. */
  async stop(): Promise<void> {
    this.running = false;
    clearInterval(this.staleTimer);
    for (const wake of this.wakeUp) wake();
    await Promise.all(this.loops);
    this.logger.info('Transcription worker stopped');
  }

  /** Claims and processes a single job. Returns false when the queue is empty. */
  async runOnce(): Promise<boolean> {
    const video = await this.queue.claimNext();
    if (!video) return false;

    const log = this.logger.child({ videoId: video.id, attempt: video.attempts });
    log.info('Transcribing video');
    try {
      await this.processor.process(video);
    } catch (error) {
      const status = await this.queue.fail(video.id, errorMessage(error), this.options);
      log.error({ err: error, nextStatus: status }, 'Transcription attempt failed');
    }
    return true;
  }

  private async loop(): Promise<void> {
    while (this.running) {
      try {
        const worked = await this.runOnce();
        if (!worked) await this.sleep(this.options.pollIntervalMs);
      } catch (error) {
        this.logger.error({ err: error }, 'Worker loop error');
        await this.sleep(this.options.pollIntervalMs);
      }
    }
  }

  private async recoverStaleJobs(): Promise<void> {
    try {
      const recovered = await this.queue.recoverStale(this.options.staleJobMinutes);
      if (recovered > 0) this.logger.warn({ recovered }, 'Re-queued stale transcription jobs');
    } catch (error) {
      this.logger.error({ err: error }, 'Failed to recover stale jobs');
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.wakeUp.delete(done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      this.wakeUp.add(done);
    });
  }
}
