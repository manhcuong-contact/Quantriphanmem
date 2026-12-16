interface RateEntry {
  timestamps: number[];
}

const store = new Map<string, RateEntry>();

/**
 * Giới hạn số lần chạy AI Agent theo người dùng / IP trong cửa sổ thời gian (sliding window).
 */
export function checkAgentRateLimit(
  actorKey: string,
  maxRequests = 15,
  windowMs = 60_000
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const entry = store.get(actorKey) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0];
    const retryAfterSeconds = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    store.set(actorKey, entry);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  entry.timestamps.push(now);
  store.set(actorKey, entry);
  return {
    allowed: true,
    remaining: maxRequests - entry.timestamps.length,
    retryAfterSeconds: 0,
  };
}

export function resetRateLimits(): void {
  store.clear();
}
