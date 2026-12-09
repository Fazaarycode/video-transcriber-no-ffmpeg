/**
 * Lifecycle of an uploaded short:
 *
 *   pending ──(worker claims job)──▶ transcribing ──(success)──▶ ready
 *      ▲                                   │
 *      └──────(retry, attempts left)───────┤
 *                                          └──(attempts exhausted)──▶ failed
 *
 * `pending`, `transcribing` and `ready` are the three states shown to users;
 * `failed` is the terminal error state (users can retry it).
 */
export const VIDEO_STATUSES = ['pending', 'transcribing', 'ready', 'failed'] as const;
export type VideoStatus = (typeof VIDEO_STATUSES)[number];

export const SUPPORTED_VIDEO_TYPES = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
} as const;
export type SupportedExtension = keyof typeof SUPPORTED_VIDEO_TYPES;

export interface Video {
  id: string;
  ownerId: string;
  originalName: string;
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
  status: VideoStatus;
  attempts: number;
  errorMessage: string | null;
  transcriptKey: string | null;
  language: string | null;
  summary: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type NewVideo = Pick<
  Video,
  'id' | 'ownerId' | 'originalName' | 'storageKey' | 'mimeType' | 'sizeBytes' | 'durationSeconds'
>;
