export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface RateLimiter {
  check(key: string): RateLimitResult;
}

const MAX_TRACKED_KEYS = 5000;

/**
 * Fixed-window limiter held in memory. On serverless hosting each instance has its own
 * counters, so this is a best-effort brake against accidental loops; a platform firewall
 * rule is the real control (see docs/SECURITY.md).
 */
export function createRateLimiter(
  limit: number,
  windowMs = 60_000,
  now: () => number = Date.now,
): RateLimiter {
  const windows = new Map<string, { start: number; count: number }>();
  return {
    check(key) {
      const time = now();
      if (windows.size > MAX_TRACKED_KEYS) {
        for (const [candidate, entry] of windows) {
          if (time - entry.start >= windowMs) windows.delete(candidate);
        }
        if (windows.size > MAX_TRACKED_KEYS) windows.clear();
      }
      const current = windows.get(key);
      if (!current || time - current.start >= windowMs) {
        windows.set(key, { start: time, count: 1 });
        return { allowed: true, retryAfterSeconds: 0 };
      }
      if (current.count >= limit) {
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil((current.start + windowMs - time) / 1000),
        };
      }
      current.count += 1;
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

/** The caller's address as set by the hosting proxy; falls back to one shared bucket. */
export function clientKey(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || 'unknown';
}
