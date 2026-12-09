import type { GoogleGenAI } from '@google/genai';
import type { Embedder } from './ai.ports.js';

const MAX_BATCH_SIZE = 100;

/** Sentence embeddings from Gemini's embedding model. */
export class GeminiEmbedder implements Embedder {
  constructor(
    private readonly ai: GoogleGenAI,
    private readonly model: string,
    private readonly dimensions: number,
  ) {}

  async embedDocuments(texts: string[]): Promise<number[][]> {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += MAX_BATCH_SIZE) {
      vectors.push(...(await this.embed(texts.slice(i, i + MAX_BATCH_SIZE), 'RETRIEVAL_DOCUMENT')));
    }
    return vectors;
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vector] = await this.embed([text], 'RETRIEVAL_QUERY');
    return vector!;
  }

  private async embed(texts: string[], taskType: string): Promise<number[][]> {
    if (texts.length === 0) return [];
    const response = await this.ai.models.embedContent({
      model: this.model,
      // One Content per text. A bare string[] is treated as the parts of a single Content,
      // which multimodal embedding models collapse into one vector.
      contents: texts.map((text) => ({ parts: [{ text }] })),
      config: { taskType, outputDimensionality: this.dimensions },
    });
    const vectors = (response.embeddings ?? []).map((embedding) => embedding.values ?? []);
    if (vectors.length !== texts.length || vectors.some((vector) => vector.length === 0)) {
      throw new Error(`Embedding model returned ${vectors.length} vectors for ${texts.length} inputs`);
    }
    return vectors;
  }
}
