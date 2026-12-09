/**
 * Forward-only SQL migrations, applied in order by `migrate()`.
 * Kept in TypeScript (not .sql files) so they ship inside the compiled bundle.
 *
 * Postgres stores only metadata and the search index. Video files and the
 * transcript documents themselves live in object storage (Cloudflare R2).
 */
export interface Migration {
  id: string;
  sql: string;
}

export const migrations: Migration[] = [
  {
    id: '001_init',
    sql: `
      CREATE TABLE videos (
        id                UUID PRIMARY KEY,
        owner_id          TEXT        NOT NULL,
        original_name     TEXT        NOT NULL,
        storage_key       TEXT        NOT NULL,
        mime_type         TEXT        NOT NULL,
        size_bytes        BIGINT      NOT NULL CHECK (size_bytes >= 0),
        duration_seconds  REAL        NOT NULL CHECK (duration_seconds >= 0),
        status            TEXT        NOT NULL DEFAULT 'pending'
                          CHECK (status IN ('pending', 'transcribing', 'ready', 'failed')),
        attempts          INTEGER     NOT NULL DEFAULT 0,
        error_message     TEXT,
        transcript_key    TEXT,
        language          TEXT,
        summary           TEXT,
        available_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
        created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX videos_owner_created_idx ON videos (owner_id, created_at DESC);
      CREATE INDEX videos_pending_queue_idx ON videos (available_at) WHERE status = 'pending';

      -- Search index: one row per transcript segment with its sentence embedding.
      -- Derived data: it can be rebuilt from the transcript documents in object storage.
      CREATE TABLE transcript_segments (
        video_id       UUID    NOT NULL REFERENCES videos (id) ON DELETE CASCADE,
        segment_index  INTEGER NOT NULL,
        start_seconds  REAL    NOT NULL,
        end_seconds    REAL    NOT NULL,
        text           TEXT    NOT NULL,
        embedding      REAL[]  NOT NULL,
        PRIMARY KEY (video_id, segment_index)
      );
    `,
  },
];
