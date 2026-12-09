export interface TranscriptSegment {
  index: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
}

/** What speech-to-text produces for one video. */
export interface Transcription {
  language: string | null;
  summary: string | null;
  segments: TranscriptSegment[];
}

/** The transcript document persisted to object storage (R2) as JSON. */
export interface TranscriptDocument extends Transcription {
  videoId: string;
  model: string;
  createdAt: string;
}

export interface EmbeddedSegment extends TranscriptSegment {
  embedding: number[];
}

/** Everything the queue needs to mark a job as done. */
export interface CompletedTranscription {
  transcriptKey: string;
  language: string | null;
  summary: string | null;
  segments: EmbeddedSegment[];
}
