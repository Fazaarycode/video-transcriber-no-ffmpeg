import type { EmbeddedSegment } from '../transcription/transcript.model.js';

/** Pure ranking functions for hybrid (semantic + keyword) search. */

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new Error(`Vector length mismatch: ${a.length} vs ${b.length}`);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    normA += a[i]! * a[i]!;
    normB += b[i]! * b[i]!;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / Math.sqrt(normA * normB);
}

const STOPWORDS = new Set(
  'a about all also an and any are as at be been but by can could did do does for from had has have he her his how i if in into is it its just me my no not of on or our she should so some than that the their them then there these they this those to was we were what when where which who why will with would you your'.split(' '),
);

/** Lower-cased words (Unicode aware). */
export function tokenize(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [];
}

/** Meaningful query words: no stopwords, at least two characters. */
export function queryTerms(query: string): string[] {
  return [...new Set(tokenize(query))].filter((word) => word.length >= 2 && !STOPWORDS.has(word));
}

/** Crude stem: drop up to two trailing letters so "hike" also matches "hiking"/"hiked". */
function stem(term: string): string {
  return term.length > 4 ? term.slice(0, term.length - 2) : term.slice(0, Math.max(3, term.length - 1));
}

/** True when any query term occurs in the text as a word (or word prefix after stemming). */
export function hasKeywordMatch(text: string, terms: string[]): boolean {
  if (terms.length === 0) return false;
  const words = tokenize(text);
  return terms.some((term) => {
    const prefix = stem(term);
    return words.some((word) => word.startsWith(prefix));
  });
}

export interface RankingOptions {
  minScore: number;
  keywordBoost: number;
  limit: number;
}

export interface RankedSegment<T extends EmbeddedSegment> {
  segment: T;
  score: number;
  semanticScore: number;
  keywordMatch: boolean;
}

/**
 * Scores every segment by cosine similarity to the query embedding, boosts exact keyword
 * matches, drops weak results and returns the best `limit` hits (highest score first).
 */
export function rankSegments<T extends EmbeddedSegment>(
  segments: T[],
  queryVector: number[],
  query: string,
  options: RankingOptions,
): RankedSegment<T>[] {
  const terms = queryTerms(query);
  return segments
    .map((segment) => {
      const semanticScore = cosineSimilarity(segment.embedding, queryVector);
      const keywordMatch = hasKeywordMatch(segment.text, terms);
      const score = Math.min(1, semanticScore + (keywordMatch ? options.keywordBoost : 0));
      return { segment, score, semanticScore, keywordMatch };
    })
    .filter((hit) => hit.keywordMatch || hit.semanticScore >= options.minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, options.limit);
}
