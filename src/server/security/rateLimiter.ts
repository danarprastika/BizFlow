import type { NextFunction, Request, Response } from 'express';

export interface RateLimitRule {
  bucket: string;
  maxRequests: number;
  windowMs: number;
}

export interface RateLimitOutcome {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Storage contract enabling drop-in replacement with shared Redis / MySQL storage
 * before horizontal multi-instance deployment.
 */
export interface RateLimitStore {
  check(key: string, maxRequests: number, windowMs: number, now?: number): RateLimitOutcome;
  clear(): void;
}

interface CounterEntry {
  count: number;
  resetAt: number;
}

/**
 * Single-instance in-memory rate limiter (suitable for single-process MVP only).
 * Before horizontal scaling across multiple nodes, swap with a shared Redis or
 * MySQL-backed RateLimitStore implementation.
 */
export class MemoryRateLimiter implements RateLimitStore {
  private readonly store = new Map<string, CounterEntry>();
  private lastCleanup = Date.now();

  check(key: string, maxRequests: number, windowMs: number, now = Date.now()): RateLimitOutcome {
    if (now - this.lastCleanup > 60_000) {
      this.prune(now);
    }

    const existing = this.store.get(key);
    if (!existing || now >= existing.resetAt) {
      this.store.set(key, { count: 1, resetAt: now + windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        retryAfterSeconds: Math.ceil(windowMs / 1000),
      };
    }

    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  prune(now = Date.now()): void {
    for (const [k, entry] of this.store.entries()) {
      if (now >= entry.resetAt) {
        this.store.delete(k);
      }
    }
    this.lastCleanup = now;
  }

  clear(): void {
    this.store.clear();
  }
}

export function createRateLimitMiddleware(
  limiter: MemoryRateLimiter,
  rule: RateLimitRule,
  keyFn?: (req: Request) => string
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const extra = keyFn ? `:${keyFn(req)}` : '';
    const key = `${rule.bucket}:${clientIp}${extra}`;
    const outcome = limiter.check(key, rule.maxRequests, rule.windowMs);

    res.setHeader('X-RateLimit-Limit', String(rule.maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(outcome.remaining));

    if (!outcome.allowed) {
      res.setHeader('Retry-After', String(outcome.retryAfterSeconds));
      res.status(429).json({
        error: 'Terlalu banyak permintaan. Silakan coba lagi beberapa saat.',
        code: 'RATE_LIMITED',
        retryAfterSeconds: outcome.retryAfterSeconds,
      });
      return;
    }

    next();
  };
}
