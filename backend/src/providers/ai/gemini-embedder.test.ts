import type { GoogleGenAI } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import { GeminiEmbedder } from './gemini-embedder.js';

function stubClient(embedContent: ReturnType<typeof vi.fn>) {
  return { models: { embedContent } } as unknown as GoogleGenAI;
}

describe('GeminiEmbedder', () => {
  it('sends one Content per text so each text gets its own vector', async () => {
    const embedContent = vi.fn().mockResolvedValue({ embeddings: [{ values: [1, 0] }, { values: [0, 1] }] });
    const embedder = new GeminiEmbedder(stubClient(embedContent), 'embed-model', 2);

    expect(await embedder.embedDocuments(['first', 'second'])).toEqual([[1, 0], [0, 1]]);
    expect(embedContent).toHaveBeenCalledWith({
      model: 'embed-model',
      contents: [{ parts: [{ text: 'first' }] }, { parts: [{ text: 'second' }] }],
      config: { taskType: 'RETRIEVAL_DOCUMENT', outputDimensionality: 2 },
    });
  });

  it('uses the query task type for search queries', async () => {
    const embedContent = vi.fn().mockResolvedValue({ embeddings: [{ values: [0.5, 0.5] }] });
    await new GeminiEmbedder(stubClient(embedContent), 'm', 2).embedQuery('hello');
    expect(embedContent.mock.calls[0]![0].config.taskType).toBe('RETRIEVAL_QUERY');
  });

  it('fails loudly when the API returns the wrong number of vectors', async () => {
    const embedContent = vi.fn().mockResolvedValue({ embeddings: [{ values: [1, 0] }] });
    const embedder = new GeminiEmbedder(stubClient(embedContent), 'm', 2);
    await expect(embedder.embedDocuments(['a', 'b'])).rejects.toThrow(/1 vectors for 2 inputs/);
  });

  it('skips the API for empty input', async () => {
    const embedContent = vi.fn();
    expect(await new GeminiEmbedder(stubClient(embedContent), 'm', 2).embedDocuments([])).toEqual([]);
    expect(embedContent).not.toHaveBeenCalled();
  });
});
