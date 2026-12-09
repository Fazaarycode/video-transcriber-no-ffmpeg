import { withTransaction, type Database } from '../../db/database.js';
import { mapVideoRow, VIDEO_COLUMNS, type VideoRow } from '../videos/pg-video.repository.js';
import type { Video, VideoStatus } from '../videos/video.model.js';
import type { CompletedTranscription } from './transcript.model.js';
import type { RetryPolicy, TranscriptionJobQueue } from './transcription-queue.js';

export class PgTranscriptionQueue implements TranscriptionJobQueue {
  constructor(private readonly db: Database) {}

  async claimNext(): Promise<Video | null> {
    // SKIP LOCKED lets several workers poll the same table without double-processing.
    const { rows } = await this.db.query<VideoRow>(
      `UPDATE videos
          SET status = 'transcribing', attempts = attempts + 1, updated_at = now()
        WHERE id = (
          SELECT id FROM videos
           WHERE status = 'pending' AND available_at <= now()
           ORDER BY available_at
           LIMIT 1
           FOR UPDATE SKIP LOCKED
        )
        RETURNING ${VIDEO_COLUMNS}`,
    );
    return rows[0] ? mapVideoRow(rows[0]) : null;
  }

  async complete(videoId: string, result: CompletedTranscription): Promise<boolean> {
    return withTransaction(this.db, async (client) => {
      // Lock the row so a concurrent delete either happens before (→ false) or waits for us.
      const exists = await client.query('SELECT 1 FROM videos WHERE id = $1 FOR UPDATE', [videoId]);
      if (exists.rowCount === 0) return false;

      await client.query('DELETE FROM transcript_segments WHERE video_id = $1', [videoId]);

      if (result.segments.length > 0) {
        const values: unknown[] = [videoId];
        const tuples = result.segments.map((segment, i) => {
          const base = i * 5 + 2;
          values.push(
            segment.index,
            segment.startSeconds,
            segment.endSeconds,
            segment.text,
            segment.embedding,
          );
          return `($1, $${base}, $${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}::real[])`;
        });
        await client.query(
          `INSERT INTO transcript_segments
             (video_id, segment_index, start_seconds, end_seconds, text, embedding)
           VALUES ${tuples.join(', ')}`,
          values,
        );
      }

      await client.query(
        `UPDATE videos
            SET status = 'ready', error_message = NULL, transcript_key = $2,
                language = $3, summary = $4, updated_at = now()
          WHERE id = $1`,
        [videoId, result.transcriptKey, result.language, result.summary],
      );
      return true;
    });
  }

  async fail(videoId: string, errorMessage: string, policy: RetryPolicy): Promise<VideoStatus> {
    const { rows } = await this.db.query<{ status: VideoStatus }>(
      `UPDATE videos
          SET status = CASE WHEN attempts >= $3 THEN 'failed' ELSE 'pending' END,
              error_message = $2,
              available_at = now() + make_interval(secs => $4 * attempts),
              updated_at = now()
        WHERE id = $1
        RETURNING status`,
      [videoId, errorMessage.slice(0, 1000), policy.maxAttempts, policy.retryDelaySeconds],
    );
    return rows[0]?.status ?? 'failed';
  }

  async recoverStale(olderThanMinutes: number): Promise<number> {
    const result = await this.db.query(
      `UPDATE videos
          SET status = 'pending', available_at = now(), updated_at = now()
        WHERE status = 'transcribing'
          AND updated_at < now() - make_interval(mins => $1)`,
      [olderThanMinutes],
    );
    return result.rowCount ?? 0;
  }
}
