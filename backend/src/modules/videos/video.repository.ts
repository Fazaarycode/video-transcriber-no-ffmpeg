import type { NewVideo, Video } from './video.model.js';

/** Persistence port for user-facing video operations. All reads are scoped to an owner. */
export interface VideoRepository {
  create(video: NewVideo): Promise<Video>;
  findForOwner(id: string, ownerId: string): Promise<Video | null>;
  listForOwner(ownerId: string): Promise<Video[]>;
  deleteForOwner(id: string, ownerId: string): Promise<boolean>;
  /** Moves a `failed` video back to `pending` with a fresh attempt budget. */
  requeueFailed(id: string, ownerId: string): Promise<Video | null>;
}
