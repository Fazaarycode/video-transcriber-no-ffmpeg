import { UPLOAD_RULES } from '@/config/constants';
import { formatBytes } from '@/utils/format';

/**
 * Client-side checks give instant feedback; the server re-validates everything
 * (format, container, duration) because the client can't be trusted.
 */

export type ValidationResult = { ok: true } | { ok: false; reason: string };

export function validateVideoFile(file: Pick<File, 'name' | 'size'>): ValidationResult {
  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
  if (!(UPLOAD_RULES.acceptedExtensions as readonly string[]).includes(extension)) {
    return { ok: false, reason: 'Only .mp4 and .mov videos are supported.' };
  }
  if (file.size === 0) return { ok: false, reason: 'The file is empty.' };
  if (file.size > UPLOAD_RULES.maxSizeBytes) {
    return { ok: false, reason: `The file is larger than ${formatBytes(UPLOAD_RULES.maxSizeBytes)}.` };
  }
  return { ok: true };
}

export function validateDuration(durationSeconds: number | null): ValidationResult {
  if (durationSeconds !== null && durationSeconds > UPLOAD_RULES.maxDurationSeconds) {
    return {
      ok: false,
      reason: `Shorts must be ${UPLOAD_RULES.maxDurationSeconds} seconds or less (this one is ${Math.round(durationSeconds)}s).`,
    };
  }
  return { ok: true };
}

/**
 * Reads the duration from the file's metadata in the browser.
 * Resolves `null` when the browser cannot decode the file (e.g. some MOV codecs);
 * the server still enforces the limit in that case.
 */
export function readVideoDuration(file: File, timeoutMs = 5000): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    const finish = (value: number | null) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    video.preload = 'metadata';
    video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? video.duration : null);
    video.onerror = () => finish(null);
    video.src = url;
  });
}
