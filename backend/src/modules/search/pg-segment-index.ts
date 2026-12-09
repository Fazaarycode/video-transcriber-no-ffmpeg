import type { Database } from '../../db/database.js';
import type { IndexedSegment, SegmentIndex } from './segment-index.js';

interface SegmentRow {
  video_id: string;
  original_name: string;
  segment_index: number;
  start_seconds: number;
  end_seconds: number;
  text: string;
  embedding: number[];
}

const SELECT_SEGMENTS = `
  SELECT s.video_id, v.original_name, s.segment_index, s.start_seconds, s.end_seconds, s.text, s.embedding
    FROM transcript_segments s
    JOIN videos v ON v.id = s.video_id
`;

function mapRow(row: SegmentRow): IndexedSegment {
  return {
    videoId: row.video_id,
    videoName: row.original_name,
    index: row.segment_index,
    startSeconds: row.start_seconds,
    endSeconds: row.end_seconds,
    text: row.text,
    embedding: row.embedding,
  };
}

export class PgSegmentIndex implements SegmentIndex {
  constructor(private readonly db: Database) {}

  async findByVideo(videoId: string): Promise<IndexedSegment[]> {
    const { rows } = await this.db.query<SegmentRow>(
      `${SELECT_SEGMENTS} WHERE s.video_id = $1 ORDER BY s.segment_index`,
      [videoId],
    );
    return rows.map(mapRow);
  }

  async findByOwner(ownerId: string): Promise<IndexedSegment[]> {
    const { rows } = await this.db.query<SegmentRow>(
      `${SELECT_SEGMENTS} WHERE v.owner_id = $1 AND v.status = 'ready'`,
      [ownerId],
    );
    return rows.map(mapRow);
  }
}
