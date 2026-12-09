import { randomUUID } from 'node:crypto';
import path from 'node:path';
import {
  UnprocessableEntityError,
  UnsupportedMediaTypeError,
} from '../../shared/errors.js';
import type { Logger } from '../../shared/logger.js';
import type { ObjectStorage } from '../../providers/storage/object-storage.js';
import type { MovieInfo } from './media-inspector.js';
import { SUPPORTED_VIDEO_TYPES, type SupportedExtension, type Video } from './video.model.js';
import type { VideoRepository } from './video.repository.js';

export interface UploadedFile {
  /** Temporary path on local disk (cleaned up by the caller). */
  path: string;
  originalName: string;
  sizeBytes: number;
}

export interface VideoUploadDeps {
  videos: VideoRepository;
  storage: ObjectStorage;
  inspectMovieFile: (filePath: string) => Promise<MovieInfo | null>;
  maxDurationSeconds: number;
  logger: Logger;
  generateId?: () => string;
}

export function videoStorageKey(videoId: string, extension: string): string {
  return `videos/${videoId}${extension}`;
}

function supportedExtension(fileName: string): SupportedExtension | null {
  const extension = path.extname(fileName).toLowerCase();
  return extension in SUPPORTED_VIDEO_TYPES ? (extension as SupportedExtension) : null;
}

/**
 * Upload flow: validate format + duration → store in object storage → create `pending` record.
 * The transcription worker picks up `pending` records asynchronously.
 */
export class VideoUploadService {
  private readonly generateId: () => string;

  constructor(private readonly deps: VideoUploadDeps) {
    this.generateId = deps.generateId ?? randomUUID;
  }

  async upload(ownerId: string, file: UploadedFile): Promise<Video> {
    const extension = supportedExtension(file.originalName);
    if (!extension) {
      throw new UnsupportedMediaTypeError('Only .mp4 and .mov videos are supported');
    }

    const info = await this.deps.inspectMovieFile(file.path);
    if (!info) {
      throw new UnsupportedMediaTypeError('The file is not a valid MP4/MOV video');
    }
    if (info.durationSeconds <= 0) {
      throw new UnprocessableEntityError('The video has no playable duration');
    }
    if (info.durationSeconds > this.deps.maxDurationSeconds) {
      throw new UnprocessableEntityError(
        `Videos must be at most ${this.deps.maxDurationSeconds} seconds long`,
        { durationSeconds: Math.round(info.durationSeconds * 10) / 10 },
      );
    }

    const id = this.generateId();
    const storageKey = videoStorageKey(id, extension);
    const mimeType = SUPPORTED_VIDEO_TYPES[extension];

    await this.deps.storage.uploadFile(storageKey, file.path, mimeType);
    try {
      return await this.deps.videos.create({
        id,
        ownerId,
        originalName: path.basename(file.originalName).slice(0, 255),
        storageKey,
        mimeType,
        sizeBytes: file.sizeBytes,
        durationSeconds: info.durationSeconds,
      });
    } catch (error) {
      // Keep storage consistent with the database if the insert fails.
      await this.deps.storage.delete(storageKey).catch((cleanupError: unknown) => {
        this.deps.logger.warn({ err: cleanupError, storageKey }, 'Failed to clean up orphaned upload');
      });
      throw error;
    }
  }
}
