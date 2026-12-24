import { AppError } from "@/server/http/errors";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window in-memory rate limiter protecting write endpoints
 * from burst abuse while returning standard HTTP 429 + Retry-After semantics.
 */
export class SlidingWindowRateLimiter {
  private readonly timestamps = new Map<string, number[]>();

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number
  ) {}

  consume(key: string, nowMs = Date.now()): RateLimitResult {
    const windowStart = nowMs - this.windowMs;
    const recent = (this.timestamps.get(key) ?? []).filter(
      (ts) => ts > windowStart
    );

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      this.timestamps.set(key, recent);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    recent.push(nowMs);
    this.timestamps.set(key, recent);

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
    };
  }

  reset(key?: string) {
    if (key) {
      this.timestamps.delete(key);
    } else {
      this.timestamps.clear();
    }
  }
}

export function assertWithinRateLimit(
  limiter: SlidingWindowRateLimiter,
  key: string,
  nowMs?: number
): RateLimitResult {
  const result = limiter.consume(key, nowMs);
  if (!result.allowed) {
    throw new AppError(
      "RATE_LIMITED",
      `Too many requests. Retry after ${result.retryAfterSeconds}s.`,
      429,
      { retryAfterSeconds: result.retryAfterSeconds }
    );
  }
  return result;
}

const RATE_LIMITER_SYMBOL = Symbol.for("ledgerguard.write.ratelimiter.v1");

export function getWriteRateLimiter(): SlidingWindowRateLimiter {
  const g = globalThis as Record<
    symbol,
    SlidingWindowRateLimiter | undefined
  >;
  if (!g[RATE_LIMITER_SYMBOL]) {
    // Generous 60 write requests per 60s window per sandbox identity
    g[RATE_LIMITER_SYMBOL] = new SlidingWindowRateLimiter(60, 60_000);
  }
  return g[RATE_LIMITER_SYMBOL];
}

export const agentPipelineRateLimiter = new SlidingWindowRateLimiter(12, 60_000);
