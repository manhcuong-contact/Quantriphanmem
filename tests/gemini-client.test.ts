import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  callGeminiStructured,
  clearGeminiCache,
  getConfiguredGeminiModels,
} from '@/lib/ai/gemini-client';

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
  GEMINI_TIMEOUT_MS: process.env.GEMINI_TIMEOUT_MS,
};

describe('Gemini model fallback', () => {
  beforeEach(() => {
    process.env.GEMINI_API_KEY = 'test-key';
    process.env.GEMINI_MODEL = 'gemini-3.1-flash-lite';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.8-flash';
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
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.1-flash-lite,gemini-3.8-flash';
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
      modelUsed: 'gemini-3.8-flash',
      tokenUsage: 12,
    });
    expect(generateContentMock.mock.calls.map(([args]) => args.model)).toEqual([
      'gemini-3.1-flash-lite',
      'gemini-3.8-flash',
    ]);
  });

  it('rejects non-Flash model IDs before making a Gemini request', async () => {
    process.env.GEMINI_MODEL = 'gemini-3.1-pro';

    await expect(
      callGeminiStructured({
        systemInstruction: 'Summarize.',
        prompt: 'A request.',
        schema: z.object({ summary: z.string() }),
        useCache: false,
      })
    ).rejects.toThrow('Chỉ hỗ trợ model Gemini Flash');
    expect(generateContentMock).not.toHaveBeenCalled();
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

  it('uses default Flash fallback pool when GEMINI_FALLBACK_MODELS is undefined', () => {
    delete process.env.GEMINI_FALLBACK_MODELS;
    process.env.GEMINI_MODEL = 'auto';
    expect(getConfiguredGeminiModels()).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
  });

  it('switches automatically on 503 UNAVAILABLE errors', async () => {
    process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.1-flash-lite';
    generateContentMock
      .mockRejectedValueOnce(Object.assign(new Error('UNAVAILABLE: high demand'), { status: 503 }))
      .mockResolvedValueOnce({
        text: '{"summary":"fallback-503"}',
        usageMetadata: { totalTokenCount: 9 },
      });

    const result = await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'Test 503.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });

    expect(result).toMatchObject({
      ok: true,
      data: { summary: 'fallback-503' },
      modelUsed: 'gemini-3.1-flash-lite',
      modelsAttempted: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    });
  });

  it('switches automatically on 404 model not found errors', async () => {
    process.env.GEMINI_MODEL = 'gemini-2.5-flash-lite';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.5-flash-lite,gemini-3.1-flash-lite';
    generateContentMock
      .mockRejectedValueOnce(Object.assign(new Error('404 NOT_FOUND: no longer available'), { status: 404 }))
      .mockResolvedValueOnce({
        text: '{"summary":"fallback-404"}',
        usageMetadata: { totalTokenCount: 7 },
      });

    const result = await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'Test 404.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });

    expect(result).toMatchObject({
      ok: true,
      data: { summary: 'fallback-404' },
      modelUsed: 'gemini-3.5-flash-lite',
      modelsAttempted: ['gemini-2.5-flash-lite', 'gemini-3.5-flash-lite'],
    });
  });

  it('switches automatically on AbortError / timeout errors', async () => {
    process.env.GEMINI_MODEL = 'gemini-3.5-flash';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.1-flash-lite';
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    generateContentMock.mockRejectedValueOnce(abortErr).mockResolvedValueOnce({
      text: '{"summary":"fallback-timeout"}',
      usageMetadata: { totalTokenCount: 8 },
    });

    const result = await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'Test timeout.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });

    expect(result).toMatchObject({
      ok: true,
      data: { summary: 'fallback-timeout' },
      modelUsed: 'gemini-3.1-flash-lite',
      modelsAttempted: ['gemini-3.5-flash', 'gemini-3.1-flash-lite'],
    });
  });

  it('switches immediately on 429 rate limit when a fallback Flash model exists', async () => {
    process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.1-flash-lite';
    generateContentMock
      .mockRejectedValueOnce(Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 }))
      .mockResolvedValueOnce({
        text: '{"summary":"fallback-429"}',
        usageMetadata: { totalTokenCount: 10 },
      });

    const result = await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'Test 429.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });

    expect(result).toMatchObject({
      ok: true,
      data: { summary: 'fallback-429' },
      modelUsed: 'gemini-3.1-flash-lite',
      modelsAttempted: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
    });
  });

  it('prioritizes healthy models on subsequent calls while a failed model cools down', async () => {
    process.env.GEMINI_MODEL = 'gemini-3.5-flash-lite';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-3.1-flash-lite';
    generateContentMock
      .mockRejectedValueOnce(Object.assign(new Error('503 UNAVAILABLE'), { status: 503 }))
      .mockResolvedValueOnce({
        text: '{"summary":"first-fallback"}',
        usageMetadata: { totalTokenCount: 5 },
      })
      .mockResolvedValueOnce({
        text: '{"summary":"second-direct"}',
        usageMetadata: { totalTokenCount: 5 },
      });

    await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'First call.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });
    const secondResult = await callGeminiStructured({
      systemInstruction: 'Summarize.',
      prompt: 'Second call.',
      schema: z.object({ summary: z.string() }),
      useCache: false,
    });

    expect(secondResult).toMatchObject({
      ok: true,
      data: { summary: 'second-direct' },
      modelUsed: 'gemini-3.1-flash-lite',
      modelsAttempted: ['gemini-3.1-flash-lite'],
    });
    expect(generateContentMock.mock.calls.map(([args]) => args.model)).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
  });
});
