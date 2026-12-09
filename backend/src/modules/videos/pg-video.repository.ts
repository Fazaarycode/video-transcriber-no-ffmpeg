import type { Database } from '../../db/database.js';
import type { NewVideo, Video, VideoStatus } from './video.model.js';
import type { VideoRepository } from './video.repository.js';

export const VIDEO_COLUMNS = `
  id, owner_id, original_name, storage_key, mime_type, size_bytes, duration_seconds,
  status, attempts, error_message, transcript_key, language, summary, created_at, updated_at
`;

export interface VideoRow {
  id: string;
  owner_id: string;
  original_name: string;
  storage_key: string;
  mime_type: string;
  size_bytes: string; // BIGINT arrives as a string from node-postgres
  duration_seconds: number;
  status: VideoStatus;
  attempts: number;
  error_message: string | null;
  transcript_key: string | null;
  language: string | null;
  summary: string | null;
  created_at: Date;
  updated_at: Date;
}

export function mapVideoRow(row: VideoRow): Video {
  return {
    id: row.id,
    ownerId: row.owner_id,
    originalName: row.original_name,
    storageKey: row.storage_key,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    durationSeconds: row.duration_seconds,
    status: row.status,
    attempts: row.attempts,
    errorMessage: row.error_message,
    transcriptKey: row.transcript_key,
    language: row.language,
    summary: row.summary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class PgVideoRepository implements VideoRepository {
  constructor(private readonly db: Database) {}

  async create(video: NewVideo): Promise<Video> {
    const { rows } = await this.db.query<VideoRow>(
      `INSERT INTO videos (id, owner_id, original_name, storage_key, mime_type, size_bytes, duration_seconds)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${VIDEO_COLUMNS}`,
      [
        video.id,
        video.ownerId,
        video.originalName,
        video.storageKey,
        video.mimeType,
        video.sizeBytes,
        video.durationSeconds,
      ],
    );
    return mapVideoRow(rows[0]!);
  }

  async findForOwner(id: string, ownerId: string): Promise<Video | null> {
    const { rows } = await this.db.query<VideoRow>(
      `SELECT ${VIDEO_COLUMNS} FROM videos WHERE id = $1 AND owner_id = $2`,
      [id, ownerId],
    );
    return rows[0] ? mapVideoRow(rows[0]) : null;
  }

  async listForOwner(ownerId: string): Promise<Video[]> {
    const { rows } = await this.db.query<VideoRow>(
      `SELECT ${VIDEO_COLUMNS} FROM videos WHERE owner_id = $1 ORDER BY created_at DESC`,
      [ownerId],
    );
    return rows.map(mapVideoRow);
  }

  async deleteForOwner(id: string, ownerId: string): Promise<boolean> {
    const result = await this.db.query('DELETE FROM videos WHERE id = $1 AND owner_id = $2', [
      id,
      ownerId,
    ]);
    return (result.rowCount ?? 0) > 0;
  }

  async requeueFailed(id: string, ownerId: string): Promise<Video | null> {
    const { rows } = await this.db.query<VideoRow>(
      `UPDATE videos
          SET status = 'pending', attempts = 0, error_message = NULL,
              available_at = now(), updated_at = now()
        WHERE id = $1 AND owner_id = $2 AND status = 'failed'
        RETURNING ${VIDEO_COLUMNS}`,
      [id, ownerId],
    );
    return rows[0] ? mapVideoRow(rows[0]) : null;
  }
}
