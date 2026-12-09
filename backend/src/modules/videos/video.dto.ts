import type { TranscriptDocument } from '../transcription/transcript.model.js';
import type { Video } from './video.model.js';

/** Response shapes. They mirror the schemas in openapi/openapi.yaml. */

export function toVideoDto(video: Video) {
  return {
    id: video.id,
    originalName: video.originalName,
    mimeType: video.mimeType,
    sizeBytes: video.sizeBytes,
    durationSeconds: Math.round(video.durationSeconds * 100) / 100,
    status: video.status,
    errorMessage: video.errorMessage,
    language: video.language,
    summary: video.summary,
    mediaUrl: `/api/videos/${video.id}/media`,
    createdAt: video.createdAt.toISOString(),
    updatedAt: video.updatedAt.toISOString(),
  };
}

export function toVideoStatusDto(video: Video) {
  return {
    id: video.id,
    status: video.status,
    errorMessage: video.errorMessage,
    updatedAt: video.updatedAt.toISOString(),
  };
}

export function toTranscriptDto(document: TranscriptDocument) {
  return {
    videoId: document.videoId,
    language: document.language,
    summary: document.summary,
    model: document.model,
    createdAt: document.createdAt,
    segments: document.segments.map((segment) => ({
      index: segment.index,
      startSeconds: segment.startSeconds,
      endSeconds: segment.endSeconds,
      text: segment.text,
    })),
  };
}
