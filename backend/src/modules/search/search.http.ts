import { Router } from 'express';
import { z } from 'zod';
import { currentUser } from '../auth/auth.http.js';
import type { RankedSegment } from './ranking.js';
import type { SearchService } from './search.service.js';
import type { IndexedSegment } from './segment-index.js';

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Query must not be empty').max(200),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

const round3 = (value: number) => Math.round(value * 1000) / 1000;

export function toSearchHitDto(hit: RankedSegment<IndexedSegment>) {
  return {
    videoId: hit.segment.videoId,
    videoName: hit.segment.videoName,
    segmentIndex: hit.segment.index,
    startSeconds: hit.segment.startSeconds,
    endSeconds: hit.segment.endSeconds,
    text: hit.segment.text,
    score: round3(hit.score),
    semanticScore: round3(hit.semanticScore),
    keywordMatch: hit.keywordMatch,
  };
}

/** GET /api/search — semantic search across all of the user's transcripts. */
export function createSearchRouter(searchService: SearchService): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    const { q, limit } = searchQuerySchema.parse(req.query);
    const { query, results } = await searchService.searchAll(currentUser(req).id, q, limit);
    res.json({ query, results: results.map(toSearchHitDto) });
  });
  return router;
}
