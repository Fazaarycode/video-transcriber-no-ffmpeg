/** Upload rules, kept in sync with the backend defaults (UPLOAD_MAX_MB, UPLOAD_MAX_DURATION_SECONDS). */
export const UPLOAD_RULES = {
  maxDurationSeconds: 90,
  maxSizeBytes: 200 * 1024 * 1024,
  acceptedExtensions: ['.mp4', '.mov'],
  acceptedMimeTypes: ['video/mp4', 'video/quicktime'],
} as const;

/** How often in-progress videos are polled. */
export const STATUS_POLL_INTERVAL_MS = 3000;

export const API_BASE_URL = import.meta.env.VITE_API_URL ?? '/api';
