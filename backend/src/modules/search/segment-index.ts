import type { EmbeddedSegment } from '../transcription/transcript.model.js';

export interface IndexedSegment extends EmbeddedSegment {
  videoId: string;
  videoName: string;
}

/**
 * Read-side port of the vector index. Vectors live in Postgres (REAL[]) and are compared
 * in memory; a 90-second short has only tens of segments, so a brute-force scan is fast.
 * Swap in pgvector or a hosted vector DB behind this interface when the corpus grows.
 */
export interface SegmentIndex {
  findByVideo(videoId: string): Promise<IndexedSegment[]>;
  findByOwner(ownerId: string): Promise<IndexedSegment[]>;
}
