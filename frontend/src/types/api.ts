/** Types mirroring the backend OpenAPI contract (backend/openapi/openapi.yaml). */

export type User = {
  id: string;
  username: string;
};

export type VideoStatus = 'pending' | 'transcribing' | 'ready' | 'failed';

export type Video = {
  id: string;
  originalName: string;
  mimeType: 'video/mp4' | 'video/quicktime';
  sizeBytes: number;
  durationSeconds: number;
  status: VideoStatus;
  errorMessage: string | null;
  language: string | null;
  summary: string | null;
  mediaUrl: string;
  createdAt: string;
  updatedAt: string;
};

export type VideoStatusResponse = Pick<Video, 'id' | 'status' | 'errorMessage' | 'updatedAt'>;

export type TranscriptSegment = {
  index: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
};

export type Transcript = {
  videoId: string;
  language: string | null;
  summary: string | null;
  model: string;
  createdAt: string;
  segments: TranscriptSegment[];
};

export type SearchHit = {
  videoId: string;
  videoName: string;
  segmentIndex: number;
  startSeconds: number;
  endSeconds: number;
  text: string;
  score: number;
  semanticScore: number;
  keywordMatch: boolean;
};

export type SearchResponse = {
  query: string;
  results: SearchHit[];
};

export type ApiErrorBody = {
  error: { code: string; message: string; details?: unknown };
};
