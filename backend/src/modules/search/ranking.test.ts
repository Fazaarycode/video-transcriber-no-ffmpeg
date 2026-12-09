import { describe, expect, it } from 'vitest';
import { cosineSimilarity, hasKeywordMatch, queryTerms, rankSegments } from './ranking.js';

const segment = (index: number, text: string, embedding: number[]) => ({
  index,
  text,
  embedding,
  startSeconds: index,
  endSeconds: index + 1,
});

describe('cosineSimilarity', () => {
  it('is 1 for identical direction, 0 for orthogonal, -1 for opposite', () => {
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1);
  });

  it('returns 0 for zero vectors instead of NaN', () => {
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });

  it('rejects vectors of different length', () => {
    expect(() => cosineSimilarity([1], [1, 2])).toThrow(/mismatch/);
  });
});

describe('queryTerms / hasKeywordMatch', () => {
  it('drops stopwords and duplicates', () => {
    expect(queryTerms('What is the price of the price?')).toEqual(['price']);
    expect(queryTerms('can I try it for free')).toEqual(['try', 'free']);
  });

  it('matches word forms with a simple stem', () => {
    expect(hasKeywordMatch('We went hiking yesterday', queryTerms('hike'))).toBe(true);
    expect(hasKeywordMatch('Pricing starts at ten dollars', queryTerms('prices'))).toBe(true);
    expect(hasKeywordMatch('Nothing relevant here', queryTerms('hike'))).toBe(false);
  });

  it('never matches an empty query', () => {
    expect(hasKeywordMatch('anything', [])).toBe(false);
  });
});

describe('rankSegments', () => {
  const options = { minScore: 0.5, keywordBoost: 0.2, limit: 10 };

  it('orders by semantic similarity and drops results below the threshold', () => {
    const segments = [
      segment(0, 'unrelated', [0, 1]),
      segment(1, 'close', [0.9, 0.1]),
      segment(2, 'exact', [1, 0]),
    ];
    const ranked = rankSegments(segments, [1, 0], 'zzz', options);
    expect(ranked.map((hit) => hit.segment.text)).toEqual(['exact', 'close']);
    expect(ranked[0]!.keywordMatch).toBe(false);
  });

  it('boosts keyword matches and keeps them even below the semantic threshold', () => {
    const segments = [segment(0, 'semantic only', [1, 0]), segment(1, 'we talk about pricing', [0, 1])];
    const ranked = rankSegments(segments, [1, 0], 'pricing', options);
    const keywordHit = ranked.find((hit) => hit.segment.index === 1)!;
    expect(keywordHit.keywordMatch).toBe(true);
    expect(keywordHit.score).toBeCloseTo(0.2);
  });

  it('caps the score at 1 and respects the limit', () => {
    const segments = [segment(0, 'pricing', [1, 0]), segment(1, 'pricing too', [1, 0])];
    const ranked = rankSegments(segments, [1, 0], 'pricing', { ...options, limit: 1 });
    expect(ranked).toHaveLength(1);
    expect(ranked[0]!.score).toBe(1);
  });
});
