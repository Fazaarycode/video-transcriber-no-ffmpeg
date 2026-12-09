/**
 * Splits text into highlighted / plain parts for the words of a search query.
 * Mirrors the backend keyword matcher (backend/src/modules/search/ranking.ts):
 * stopwords are ignored and words match by a crude stem, so "hike" highlights "hiking".
 */

const STOPWORDS = new Set(
  'a about all also an and any are as at be been but by can could did do does for from had has have he her his how i if in into is it its just me my no not of on or our she should so some than that the their them then there these they this those to was we were what when where which who why will with would you your'.split(
    ' ',
  ),
);

const WORD = /[\p{L}\p{N}']+/gu;

export function queryTerms(query: string): string[] {
  const words = query.toLowerCase().match(WORD) ?? [];
  return [...new Set(words)].filter((word) => word.length >= 2 && !STOPWORDS.has(word));
}

function stem(term: string): string {
  return term.length > 4 ? term.slice(0, term.length - 2) : term.slice(0, Math.max(3, term.length - 1));
}

export type TextPart = { text: string; match: boolean };

export function splitHighlights(text: string, query: string): TextPart[] {
  const prefixes = queryTerms(query).map(stem);
  if (prefixes.length === 0) return [{ text, match: false }];

  const parts: TextPart[] = [];
  let cursor = 0;
  const push = (value: string, match: boolean) => {
    if (!value) return;
    const last = parts[parts.length - 1];
    if (last && last.match === match) last.text += value;
    else parts.push({ text: value, match });
  };

  for (const found of text.matchAll(WORD)) {
    const word = found[0];
    const start = found.index;
    if (prefixes.some((prefix) => word.toLowerCase().startsWith(prefix))) {
      push(text.slice(cursor, start), false);
      push(word, true);
      cursor = start + word.length;
    }
  }
  push(text.slice(cursor), false);
  return parts;
}
