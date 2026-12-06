/**
 * Fixed-window rate limiter kept in memory. Good enough for one server process;
 * use a shared store (e.g. Redis) if the API is ever run as several instances.
 */
import { ApiError } from "../lib/errors";

export function createRateLimiter() {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return function limit(key: string, max: number, windowMs: number) {
    const now = Date.now();
    // Occasional sweep so the map cannot grow forever.
    if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);

    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    if (++entry.count > max) {
      throw new ApiError(429, "rate_limited", "Too many requests, try again later", {
        retryAfterSeconds: Math.ceil((entry.resetAt - now) / 1000),
      });
    }
  };
}
