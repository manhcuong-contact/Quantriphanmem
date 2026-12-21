import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import { z, type ZodType } from 'zod';

const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
const FLASH_MODEL_PATTERN = /^gemini-[a-z0-9._-]*flash[a-z0-9._-]*$/i;

function assertFlashModel(model: string): string {
  if (!FLASH_MODEL_PATTERN.test(model)) {
    throw new Error(
      `Chỉ hỗ trợ model Gemini Flash. Model "${model}" không hợp lệ; hãy dùng ID có dạng gemini-*-flash*.`
    );
  }
  return model;
}

function getGeminiFallbackModels(): string[] {
  const models = (process.env.GEMINI_FALLBACK_MODELS ?? '')
    .split(',')
    .map((candidate) => candidate.trim())
    .filter((candidate, index, candidates) => candidate && candidates.indexOf(candidate) === index);
  return models.map(assertFlashModel);
}

function resolveGeminiModel(configuredModel?: string): string {
  const configured = configuredModel?.trim() || process.env.GEMINI_MODEL?.trim();
  if (configured && configured.toLowerCase() !== 'auto') {
    return assertFlashModel(configured);
  }
  return getGeminiFallbackModels()[0] || DEFAULT_GEMINI_MODEL;
}

export function getConfiguredGeminiModel(): string {
  return resolveGeminiModel();
}

export interface GeminiCallResult<T> {
  ok: boolean;
  data?: T;
  modelUsed?: string;
  fromCache: boolean;
  tokenUsage: number;
  errorCode?:
    | 'MISSING_API_KEY'
    | 'QUOTA_EXHAUSTED'
    | 'CONTEXT_LIMIT'
    | 'INVALID_SCHEMA'
    | 'API_ERROR';
  errorMessage?: string;
}

const responseCache = new Map<string, { data: unknown; tokenUsage: number; cachedAt: number }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function makeCacheKey(
  model: string,
  systemInstruction: string,
  prompt: string,
  responseJsonSchema: unknown
): string {
  return crypto
    .createHash('sha256')
    .update(
      `${model}\n---\n${systemInstruction}\n---\n${prompt}\n---\n${JSON.stringify(responseJsonSchema)}`
    )
    .digest('hex');
}

export function clearGeminiCache(): void {
  responseCache.clear();
}

function parseRetryDelayMs(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err);
  const secMatch = msg.match(/retry[^\d]*(\d+(?:\.\d+)?)\s*s/i);
  if (secMatch) {
    return Math.min(15000, Math.ceil(Number(secMatch[1]) * 1000));
  }
  return 2000;
}

function isRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(msg);
}

function isDailyQuotaExhausted(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /daily|per day|Quota exceeded for metric/i.test(msg);
}

function isContextWindowError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /(?:input|prompt).{0,80}token.{0,80}(?:exceed|maximum|limit)|(?:exceed|maximum|limit).{0,80}(?:input|prompt)?.{0,20}token|context.{0,40}(?:window|length|limit)|too many tokens/i.test(
    msg
  );
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Gọi Gemini ở phía server, có cache khi đầu vào không đổi,
 * retry có giới hạn khi gặp 429 và retry 1 lần nếu JSON sai schema Zod.
 */
export async function callGeminiStructured<T>(params: {
  systemInstruction: string;
  prompt: string;
  schema: ZodType<T>;
  model?: string;
  useCache?: boolean;
}): Promise<GeminiCallResult<T>> {
  if (typeof window !== 'undefined') {
    throw new Error('Gemini API chỉ được phép gọi từ phía server.');
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      fromCache: false,
      tokenUsage: 0,
      errorCode: 'MISSING_API_KEY',
      errorMessage: 'Chưa cấu hình GEMINI_API_KEY ở server. Hãy dùng chế độ Demo hoặc điền key vào .env.local.',
    };
  }

  const primaryModel = resolveGeminiModel(params.model);
  const fallbackModels = getGeminiFallbackModels()
    .filter(
      (candidate, index, candidates) =>
        candidate && candidate !== primaryModel && candidates.indexOf(candidate) === index
    );
  const models = [primaryModel, ...fallbackModels];
  let modelIndex = 0;
  let model = models[modelIndex];
  const responseJsonSchema = z.toJSONSchema(params.schema, { target: 'draft-7' });
  const useCache = params.useCache ?? true;
  let cacheKey = makeCacheKey(
    model,
    params.systemInstruction,
    params.prompt,
    responseJsonSchema
  );

  if (useCache) {
    const hit = responseCache.get(cacheKey);
    if (hit && Date.now() - hit.cachedAt < CACHE_TTL_MS) {
      return {
        ok: true,
        data: hit.data as T,
        modelUsed: model,
        fromCache: true,
        tokenUsage: 0,
      };
    }
  }

  const ai = new GoogleGenAI({ apiKey });
  let currentPrompt = params.prompt;
  let schemaRetriesLeft = 1;
  let rateLimitRetriesLeft = 2;
  let totalTokens = 0;

  while (true) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: currentPrompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseJsonSchema,
          temperature: 0.2,
        },
      });

      totalTokens += response.usageMetadata?.totalTokenCount ?? 0;
      const rawText = response.text?.trim() ?? '';

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        if (schemaRetriesLeft > 0) {
          schemaRetriesLeft--;
          currentPrompt = `${params.prompt}\n\nLẦN TRƯỚC TRẢ VỀ KHÔNG PHẢI JSON HỢP LỆ. Hãy chỉ trả về duy nhất 1 object JSON hợp lệ.`;
          continue;
        }
        return {
          ok: false,
          fromCache: false,
          tokenUsage: totalTokens,
          errorCode: 'INVALID_SCHEMA',
          errorMessage: 'Gemini trả về JSON không hợp lệ sau một lần thử lại.',
        };
      }

      const validated = params.schema.safeParse(parsedJson);
      if (!validated.success) {
        if (schemaRetriesLeft > 0) {
          schemaRetriesLeft--;
          const issues = validated.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
          currentPrompt = `${params.prompt}\n\nJSON trước đó sai schema (${issues}). Hãy sửa đúng schema và chỉ trả về JSON.`;
          continue;
        }
        return {
          ok: false,
          fromCache: false,
          tokenUsage: totalTokens,
          errorCode: 'INVALID_SCHEMA',
          errorMessage: 'Gemini trả về JSON không đúng cấu trúc sau một lần thử lại.',
        };
      }

      if (useCache) {
        responseCache.set(cacheKey, {
          data: validated.data,
          tokenUsage: totalTokens,
          cachedAt: Date.now(),
        });
      }

      return {
        ok: true,
        data: validated.data,
        modelUsed: model,
        fromCache: false,
        tokenUsage: totalTokens,
      };
    } catch (err) {
      if (isRateLimitError(err)) {
        if (isDailyQuotaExhausted(err)) {
          return {
            ok: false,
            fromCache: false,
            tokenUsage: totalTokens,
            errorCode: 'QUOTA_EXHAUSTED',
            errorMessage: 'Đã hết hạn mức Gemini API trong ngày (429). Vui lòng chuyển sang chế độ Demo (Dữ liệu mẫu).',
          };
        }
        if (rateLimitRetriesLeft > 0) {
          rateLimitRetriesLeft--;
          await sleep(parseRetryDelayMs(err));
          continue;
        }
        return {
          ok: false,
          fromCache: false,
          tokenUsage: totalTokens,
          errorCode: 'QUOTA_EXHAUSTED',
          errorMessage: 'Gemini API đang quá tải (429) sau khi đã thử lại. Bạn có thể chuyển sang chế độ Demo.',
        };
      }

      if (isContextWindowError(err)) {
        if (modelIndex + 1 < models.length) {
          modelIndex++;
          model = models[modelIndex];
          cacheKey = makeCacheKey(
            model,
            params.systemInstruction,
            params.prompt,
            responseJsonSchema
          );
          const fallbackHit = useCache ? responseCache.get(cacheKey) : undefined;
          if (fallbackHit && Date.now() - fallbackHit.cachedAt < CACHE_TTL_MS) {
            return {
              ok: true,
              data: fallbackHit.data as T,
              modelUsed: model,
              fromCache: true,
              tokenUsage: 0,
            };
          }
          currentPrompt = params.prompt;
          schemaRetriesLeft = 1;
          rateLimitRetriesLeft = 2;
          continue;
        }

        return {
          ok: false,
          fromCache: false,
          tokenUsage: totalTokens,
          errorCode: 'CONTEXT_LIMIT',
          errorMessage: `Prompt vượt giới hạn ngữ cảnh của các model đã thử (${models.join(', ')}). Hãy thêm model có context lớn hơn vào GEMINI_FALLBACK_MODELS.`,
        };
      }

      return {
        ok: false,
        fromCache: false,
        tokenUsage: totalTokens,
        errorCode: 'API_ERROR',
        errorMessage: err instanceof Error ? err.message : 'Lỗi không xác định khi gọi Gemini API.',
      };
    }
  }
}
