import {
  createPartFromUri,
  createUserContent,
  FileState,
  Type,
  type GoogleGenAI,
  type Schema,
} from '@google/genai';
import type { Transcription } from '../../modules/transcription/transcript.model.js';
import type { Transcriber, TranscriptionInput } from './ai.ports.js';
import { parseTranscriptionResponse } from './transcription-response.js';

const PROMPT = `You are a professional transcriber.
Transcribe all spoken words in this video verbatim, in the language they are spoken.
Split the transcript into short segments of one sentence (or a natural phrase of at most ~15 words).
For every segment give its start and end time in seconds from the beginning of the video.
Also return the ISO 639-1 code of the main spoken language and a one-sentence summary of the video.
If nobody speaks, return an empty segments array.`;

const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    language: { type: Type.STRING, description: 'ISO 639-1 language code, e.g. "en"' },
    summary: { type: Type.STRING, description: 'One-sentence summary of the video' },
    segments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          start: { type: Type.NUMBER, description: 'Start time in seconds' },
          end: { type: Type.NUMBER, description: 'End time in seconds' },
          text: { type: Type.STRING },
        },
        required: ['start', 'end', 'text'],
        propertyOrdering: ['start', 'end', 'text'],
      },
    },
  },
  required: ['language', 'summary', 'segments'],
  propertyOrdering: ['language', 'summary', 'segments'],
};

/** Gemini's Files API names QuickTime as video/mov. */
function toGeminiMimeType(mimeType: string): string {
  return mimeType === 'video/quicktime' ? 'video/mov' : mimeType;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface GeminiTranscriberOptions {
  pollIntervalMs?: number;
  processingTimeoutMs?: number;
}

/** Speech-to-text with Gemini: upload the video, wait for processing, ask for a structured transcript. */
export class GeminiTranscriber implements Transcriber {
  private readonly pollIntervalMs: number;
  private readonly processingTimeoutMs: number;

  constructor(
    private readonly ai: GoogleGenAI,
    readonly model: string,
    options: GeminiTranscriberOptions = {},
  ) {
    this.pollIntervalMs = options.pollIntervalMs ?? 1500;
    this.processingTimeoutMs = options.processingTimeoutMs ?? 3 * 60_000;
  }

  async transcribe({ filePath, mimeType }: TranscriptionInput): Promise<Transcription> {
    const uploaded = await this.ai.files.upload({
      file: filePath,
      config: { mimeType: toGeminiMimeType(mimeType) },
    });
    if (!uploaded.name) throw new Error('Gemini did not return a file name');

    try {
      const file = await this.waitUntilActive(uploaded.name);
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: createUserContent([createPartFromUri(file.uri, file.mimeType), PROMPT]),
        config: {
          temperature: 0,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
        },
      });
      return parseTranscriptionResponse(response.text ?? '');
    } finally {
      // Best effort: Gemini also deletes uploaded files automatically after 48h.
      await this.ai.files.delete({ name: uploaded.name }).catch(() => undefined);
    }
  }

  private async waitUntilActive(name: string): Promise<{ uri: string; mimeType: string }> {
    const deadline = Date.now() + this.processingTimeoutMs;
    for (;;) {
      const file = await this.ai.files.get({ name });
      if (file.state === FileState.ACTIVE && file.uri && file.mimeType) {
        return { uri: file.uri, mimeType: file.mimeType };
      }
      if (file.state === FileState.FAILED) {
        throw new Error(`Gemini could not process the video: ${file.error?.message ?? 'unknown error'}`);
      }
      if (Date.now() > deadline) throw new Error('Timed out waiting for Gemini to process the video');
      await sleep(this.pollIntervalMs);
    }
  }
}
