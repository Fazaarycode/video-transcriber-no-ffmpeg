import type { Embedder } from '../../providers/ai/ai.ports.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import type { VideoRepository } from '../videos/video.repository.js';
import { rankSegments, type RankedSegment, type RankingOptions } from './ranking.js';
import type { IndexedSegment, SegmentIndex } from './segment-index.js';

export interface SearchServiceDeps {
  videos: VideoRepository;
  index: SegmentIndex;
  embedder: Embedder;
  options: Omit<RankingOptions, 'limit'> & { defaultLimit: number };
}

export interface SearchResults {
  query: string;
  results: RankedSegment<IndexedSegment>[];
}

/** Semantic search: embed the query once, then rank candidate segments by cosine similarity. */
export class SearchService {
  constructor(private readonly deps: SearchServiceDeps) {}

  /** Search inside a single (ready) video's transcript. */
  async searchVideo(ownerId: string, videoId: string, query: string, limit?: number): Promise<SearchResults> {
    const video = await this.deps.videos.findForOwner(videoId, ownerId);
    if (!video) throw new NotFoundError('Video not found');
    if (video.status !== 'ready') {
      throw new ConflictError(`Video is not searchable yet (status: ${video.status})`);
    }
    return this.rank(await this.deps.index.findByVideo(videoId), query, limit);
  }

  /** Search across all of the user's ready videos. */
  async searchAll(ownerId: string, query: string, limit?: number): Promise<SearchResults> {
    return this.rank(await this.deps.index.findByOwner(ownerId), query, limit);
  }

  private async rank(segments: IndexedSegment[], query: string, limit?: number): Promise<SearchResults> {
    if (segments.length === 0) return { query, results: [] };
    const queryVector = await this.deps.embedder.embedQuery(query);
    const { minScore, keywordBoost, defaultLimit } = this.deps.options;
    return {
      query,
      results: rankSegments(segments, queryVector, query, {
        minScore,
        keywordBoost,
        limit: limit ?? defaultLimit,
      }),
    };
  }
}
