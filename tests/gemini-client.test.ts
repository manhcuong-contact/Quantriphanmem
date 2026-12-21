import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { callGeminiStructured, clearGeminiCache } from '@/lib/ai/gemini-client';

const { generateContentMock } = vi.hoisted(() => ({
  generateContentMock: vi.fn(),
}));

vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: generateContentMock };
  },
}));

const originalEnv = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GEMINI_MODEL: process.env.GEMINI_MODEL,
  GEMINI_FALLBACK_MODELS: process.env.GEMINI_FALLBACK_MODELS,
};

describe('Gemini model fallback', () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'small-model';
    process.env.GEMINI_FALLBACK_MODELS = 'large-model';
    generateContentMock.mockReset();
    clearGeminiCache();
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it('switches to a configured model when the primary model rejects the input context', async () => {
    process.env.GEMINI_MODEL = 'auto';
    process.env.GEMINI_FALLBACK_MODELS = 'small-model,large-model';
    generateContentMock
      .mockRejectedValueOnce(
        new Error(
          '400 INVALID_ARGUMENT: input token count exceeds the maximum number of tokens allowed'
        )
      )
      .mockResolvedValueOnce({
        text: '{"summary":"ok"}',
        usageMetadata: { totalTokenCount: 12 },
      });

    const result = await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'A long request.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });

    expect(result).toMatchObject({
      ok: true,
      data: { summary: 'ok' },
      tokenUsage: 12,
    });
    expect(generateContentMock.mock.calls.map(([args]) => args.model)).toEqual([
      'small-model',
      'large-model',
    ]);
  });

  it('returns a context-limit error when no fallback model is configured', async () => {
    process.env.GEMINI_FALLBACK_MODELS = '';
    generateContentMock.mockRejectedValueOnce(
      new Error('input token count exceeds the maximum number of tokens allowed')
    );

    const result = await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'A long request.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });

    expect(result).toMatchObject({
      ok: false,
      errorCode: 'CONTEXT_LIMIT',
    });
    expect(generateContentMock).toHaveBeenCalledTimes(1);
  });

  it('sends the Zod output shape to Gemini as a constrained JSON response schema', async () => {
    generateContentMock.mockResolvedValueOnce({
      text: '{"summary":"structured"}',
      usageMetadata: { totalTokenCount: 6 },
    });

    await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'Summarize this request.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });

    expect(generateContentMock.mock.calls[0][0].config).toMatchObject({
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: 'object',
        properties: { summary: { type: 'string' } },
        required: ['summary'],
      },
    });
  });
});
