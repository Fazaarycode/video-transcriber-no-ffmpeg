import { describe, expect, it } from 'vitest';
import { queryTerms, splitHighlights } from './highlight';

describe('queryTerms', () => {
  it('drops stopwords, short words and duplicates', () => {
    expect(queryTerms('What is the Price of the price, a?')).toEqual(['price']);
    // Auxiliaries like "can" must not highlight words such as "cancel".
    expect(queryTerms('can I try it for free')).toEqual(['try', 'free']);
  });
});

describe('splitHighlights', () => {
  it('marks matching words and keeps the rest of the text intact', () => {
    const parts = splitHighlights('We went hiking, then had coffee.', 'hike coffee');
    expect(parts).toEqual([
      { text: 'We went ', match: false },
      { text: 'hiking', match: true },
      { text: ', then had ', match: false },
      { text: 'coffee', match: true },
      { text: '.', match: false },
    ]);
    expect(parts.map((p) => p.text).join('')).toBe('We went hiking, then had coffee.');
  });

  it('is case-insensitive and supports unicode words', () => {
    expect(splitHighlights('Café and CAFÉ', 'café')).toEqual([
      { text: 'Café', match: true },
      { text: ' and ', match: false },
      { text: 'CAFÉ', match: true },
    ]);
  });

  it('returns the plain text when the query has no meaningful terms', () => {
    expect(splitHighlights('the cat', 'the')).toEqual([{ text: 'the cat', match: false }]);
    expect(splitHighlights('anything', '')).toEqual([{ text: 'anything', match: false }]);
  });
});
