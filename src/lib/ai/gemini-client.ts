import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import { z, type ZodType } from 'zod';

const DEFAULT_GEMINI_FLASH_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;
const DEFAULT_GEMINI_MODEL = DEFAULT_GEMINI_FLASH_MODELS[0];
const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;
const MAX_RATE_LIMIT_RETRY_DELAY_MS = 4_000;
const TRANSIENT_COOLDOWN_MS = 60_000;
const NOT_FOUND_COOLDOWN_MS = 30 * 60_000;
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
  const raw = process.env.GEMINI_FALLBACK_MODELS;
  if (raw === undefined) {
    return [...DEFAULT_GEMINI_FLASH_MODELS];
  }
  const models = raw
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

function resolveTimeoutMs(explicitTimeoutMs?: number): number {
  if (typeof explicitTimeoutMs === 'number' && explicitTimeoutMs > 0) {
    return explicitTimeoutMs;
  }
  const envMs = Number(process.env.GEMINI_TIMEOUT_MS);
  if (Number.isFinite(envMs) && envMs > 0) {
    return envMs;
  }
  return DEFAULT_REQUEST_TIMEOUT_MS;
}

export function getConfiguredGeminiModel(): string {
  return resolveGeminiModel();
}

export function getConfiguredGeminiModels(): string[] {
  const primaryModel = resolveGeminiModel();
  const fallbacks = getGeminiFallbackModels().filter(
    (candidate, index, candidates) =>
      candidate && candidate !== primaryModel && candidates.indexOf(candidate) === index
  );
  return [primaryModel, ...fallbacks];
}

export interface GeminiCallResult<T> {
  ok: boolean;
  data?: T;
  modelUsed?: string;
  modelsAttempted?: string[];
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
const modelCooldownUntil = new Map<string, number>();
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
  modelCooldownUntil.clear();
}

function getErrorText(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

function getErrorStatus(err: unknown): number | null {
  if (err && typeof err === 'object' && 'status' in err) {
    const status = Number((err as { status?: unknown }).status);
    if (Number.isFinite(status)) return status;
  }
  return null;
}

function parseRetryDelayMs(err: unknown): number {
  const msg = getErrorText(err);
  const secMatch = msg.match(/retry[^\d]*(\d+(?:\.\d+)?)\s*s/i);
  if (secMatch) {
    return Math.min(MAX_RATE_LIMIT_RETRY_DELAY_MS, Math.ceil(Number(secMatch[1]) * 1000));
  }
  return 1_500;
}

function isRateLimitError(err: unknown): boolean {
  const status = getErrorStatus(err);
  const msg = getErrorText(err);
  return status === 429 || msg.includes('429') || /RESOURCE_EXHAUSTED|rate limit|quota/i.test(msg);
}

function isDailyQuotaExhausted(err: unknown): boolean {
  const msg = getErrorText(err);
  return /daily|per day|Quota exceeded for metric/i.test(msg);
}

function isContextWindowError(err: unknown): boolean {
  const msg = getErrorText(err);
  return /(?:input|prompt).{0,80}token.{0,80}(?:exceed|maximum|limit)|(?:exceed|maximum|limit).{0,80}(?:input|prompt)?.{0,20}token|context.{0,40}(?:window|length|limit)|too many tokens/i.test(
    msg
  );
}

function isModelNotFoundError(err: unknown): boolean {
  const status = getErrorStatus(err);
  const msg = getErrorText(err);
  return (
    status === 404 ||
    /\b404\b|NOT_FOUND|no longer available|not found for api version/i.test(msg)
  );
}

function isTimeoutOrTransientError(err: unknown): boolean {
  const status = getErrorStatus(err);
  const msg = getErrorText(err);
  return (
    (status !== null && status >= 500 && status <= 504) ||
    /AbortError|aborted|timed?\s*out|DEADLINE_EXCEEDED|UNAVAILABLE|high demand|overloaded|503|502|504|500/i.test(
      msg
    )
  );
}

function markModelCooldown(model: string, durationMs: number): void {
  modelCooldownUntil.set(model, Date.now() + durationMs);
}

function sortModelsByHealth(models: string[]): string[] {
  const now = Date.now();
  const healthy: string[] = [];
  const cooling: string[] = [];
  for (const model of models) {
    const until = modelCooldownUntil.get(model) ?? 0;
    if (until > now) cooling.push(model);
    else healthy.push(model);
  }
  return [...healthy, ...cooling];
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Gọi Gemini ở phía server với danh sách nhiều model Flash:
 * - Tự động timeout mỗi lần gọi để không bị treo giao diện.
 * - Tự động chuyển sang model Flash tiếp theo khi gặp 404/503/timeout/context limit/429.
 * - Ghi nhớ tạm model đang lỗi (cooldown) để các bước sau ưu tiên ngay model khỏe.
 */
export async function callGeminiStructured<T>(params: {
  systemInstruction: string;
  prompt: string;
  schema: ZodType<T>;
  model?: string;
  useCache?: boolean;
  timeoutMs?: number;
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
      errorMessage:
        'Chưa cấu hình GEMINI_API_KEY ở server. Hãy dùng chế độ Demo hoặc điền key vào .env.local.',
    };
  }

  const primaryModel = resolveGeminiModel(params.model);
  const fallbackModels = getGeminiFallbackModels().filter(
    (candidate, index, candidates) =>
      candidate && candidate !== primaryModel && candidates.indexOf(candidate) === index
  );
  const models = sortModelsByHealth([primaryModel, ...fallbackModels]);
  const timeoutMs = resolveTimeoutMs(params.timeoutMs);
  const responseJsonSchema = z.toJSONSchema(params.schema, { target: 'draft-7' });
  const useCache = params.useCache ?? true;

  if (useCache) {
    for (const candidate of models) {
      const hitKey = makeCacheKey(
        candidate,
        params.systemInstruction,
        params.prompt,
        responseJsonSchema
      );
      const hit = responseCache.get(hitKey);
      if (hit && Date.now() - hit.cachedAt < CACHE_TTL_MS) {
        return {
          ok: true,
          data: hit.data as T,
          modelUsed: candidate,
          modelsAttempted: [candidate],
          fromCache: true,
          tokenUsage: 0,
        };
      }
    }
  }

  const ai = new GoogleGenAI({ apiKey });
  const modelsAttempted: string[] = [];
  let modelIndex = 0;
  let model = models[modelIndex];
  let currentPrompt = params.prompt;
  let schemaRetriesLeft = 1;
  let rateLimitRetriesLeft = 1;
  let sawContextLimit = false;
  let sawRateLimit = false;
  let totalTokens = 0;

  const advanceToNextModel = (): boolean => {
    if (modelIndex + 1 >= models.length) return false;
    modelIndex++;
    model = models[modelIndex];
    currentPrompt = params.prompt;
    schemaRetriesLeft = 1;
    rateLimitRetriesLeft = 1;
    return true;
  };

  while (true) {
    if (!modelsAttempted.includes(model)) {
      modelsAttempted.push(model);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await ai.models.generateContent({
        model,
        contents: currentPrompt,
        config: {
          systemInstruction: params.systemInstruction,
          responseMimeType: 'application/json',
          responseJsonSchema,
          temperature: 0.2,
          abortSignal: controller.signal,
        },
      });
      clearTimeout(timer);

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
        if (advanceToNextModel()) continue;
        return {
          ok: false,
          modelsAttempted,
          fromCache: false,
          tokenUsage: totalTokens,
          errorCode: 'INVALID_SCHEMA',
          errorMessage: 'Gemini trả về JSON không hợp lệ sau khi đã thử lại.',
        };
      }

      const validated = params.schema.safeParse(parsedJson);
      if (!validated.success) {
        if (schemaRetriesLeft > 0) {
          schemaRetriesLeft--;
          const issues = validated.error.issues
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ');
          currentPrompt = `${params.prompt}\n\nJSON trước đó sai schema (${issues}). Hãy sửa đúng schema và chỉ trả về JSON.`;
          continue;
        }
        if (advanceToNextModel()) continue;
        return {
          ok: false,
          modelsAttempted,
          fromCache: false,
          tokenUsage: totalTokens,
          errorCode: 'INVALID_SCHEMA',
          errorMessage: 'Gemini trả về JSON không đúng cấu trúc sau khi đã thử lại.',
        };
      }

      if (useCache) {
        const cacheKey = makeCacheKey(
          model,
          params.systemInstruction,
          params.prompt,
          responseJsonSchema
        );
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
        modelsAttempted,
        fromCache: false,
        tokenUsage: totalTokens,
      };
    } catch (err) {
      clearTimeout(timer);

      if (isRateLimitError(err)) {
        sawRateLimit = true;
        markModelCooldown(model, TRANSIENT_COOLDOWN_MS);
        // Nếu còn model Flash dự phòng thì chuyển ngay thay vì chờ lâu
        if (advanceToNextModel()) continue;
        if (!isDailyQuotaExhausted(err) && rateLimitRetriesLeft > 0) {
          rateLimitRetriesLeft--;
          await sleep(parseRetryDelayMs(err));
          continue;
        }
        return {
          ok: false,
          modelsAttempted,
          fromCache: false,
          tokenUsage: totalTokens,
          errorCode: 'QUOTA_EXHAUSTED',
          errorMessage: isDailyQuotaExhausted(err)
            ? `Đã hết hạn mức Gemini API trong ngày (429) trên các model (${modelsAttempted.join(', ')}). Vui lòng dùng chế độ Demo.`
            : `Gemini API đang quá tải (429) trên các model (${modelsAttempted.join(', ')}).`,
        };
      }

      if (isContextWindowError(err)) {
        sawContextLimit = true;
        if (advanceToNextModel()) continue;
        return {
          ok: false,
          modelsAttempted,
          fromCache: false,
          tokenUsage: totalTokens,
          errorCode: 'CONTEXT_LIMIT',
          errorMessage: `Prompt vượt giới hạn ngữ cảnh của các model đã thử (${modelsAttempted.join(', ')}). Hãy thêm model có context lớn hơn vào GEMINI_FALLBACK_MODELS.`,
        };
      }

      if (isModelNotFoundError(err)) {
        markModelCooldown(model, NOT_FOUND_COOLDOWN_MS);
        if (advanceToNextModel()) continue;
      }

      if (isTimeoutOrTransientError(err)) {
        markModelCooldown(model, TRANSIENT_COOLDOWN_MS);
        if (advanceToNextModel()) continue;
      }

      return {
        ok: false,
        modelsAttempted,
        fromCache: false,
        tokenUsage: totalTokens,
        errorCode: sawContextLimit
          ? 'CONTEXT_LIMIT'
          : sawRateLimit
            ? 'QUOTA_EXHAUSTED'
            : 'API_ERROR',
        errorMessage:
          err instanceof Error ? err.message : 'Lỗi không xác định khi gọi Gemini API.',
      };
    }
  }
}
