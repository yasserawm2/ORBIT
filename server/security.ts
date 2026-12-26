import type { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Redacts API keys, bearer tokens, query-string keys, and sensitive credential patterns
 * from logs and error text before leaving the server.
 */
export function scrubSecret(input: unknown): string {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  let text = String(input ?? '');
  if (apiKey.length >= 6) {
    text = text.split(apiKey).join('[REDACTED]');
  }
  return text
    .replace(/AIza[0-9A-Za-z\-_]{15,}/g, '[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]')
    .replace(/([?&](?:key|api_key|token|secret)=)[^&\s"']+/gi, '$1[REDACTED]');
}

/**
 * Sanitizes an error message safe to send to API clients: removes secrets,
 * stack traces, and internal Unix/Windows filesystem paths.
 */
export function sanitizeClientError(input: unknown, fallback = 'An unexpected error occurred.'): string {
  const scrubbed = scrubSecret(input);
  const firstLine = scrubbed.split(/\r?\n/)[0]?.trim() || '';
  if (!firstLine) return fallback;

  const withoutPaths = firstLine
    .replace(/(?:\/[a-zA-Z0-9._-]+){2,}(?::\d+:\d+)?/g, '[path]')
    .replace(/[A-Za-z]:\\(?:[^\\:*?"<>|\r\n]+\\)+[^\\:*?"<>|\r\n]*/g, '[path]')
    .replace(/\bat\s+\S+\s*\([^)]*\)/g, '')
    .trim();

  if (!withoutPaths || withoutPaths.includes('[path]') || withoutPaths.length > 220) {
    return fallback;
  }
  return withoutPaths;
}

export interface SecurityHeadersOptions {
  isProd: boolean;
}

/**
 * Adds baseline production security headers without breaking iframe previews,
 * Google Fonts, Vite dev HMR, or inline theme pre-hydration.
 */
export function createSecurityHeadersMiddleware(options: SecurityHeadersOptions): RequestHandler {
  const cspProd = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' https:",
    "form-action 'self'",
  ].join('; ');

  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');

    if (options.isProd) {
      res.setHeader('Content-Security-Policy', cspProd);
      const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
      if (isHttps) {
        res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      }
    }

    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  };
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  maxTrackedClients?: number;
  keyPrefix?: string;
  now?: () => number;
  skip?: (req: Request) => boolean;
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0]?.trim()
      : Array.isArray(forwarded)
      ? forwarded[0]?.trim()
      : undefined;
  return (req.ip || firstForwarded || req.socket?.remoteAddress || 'unknown').slice(0, 80);
}

/**
 * Configurable bounded sliding/fixed-window rate limiter.
 * Caps tracked client buckets to prevent unbounded memory usage from spoofed IPs.
 */
export function createRateLimiter(options: RateLimiterOptions): RequestHandler & {
  getTrackedCount: () => number;
  reset: () => void;
} {
  const windowMs = Math.max(1000, Math.floor(options.windowMs));
  const maxRequests = Math.max(1, Math.floor(options.maxRequests));
  const maxTrackedClients = Math.max(10, Math.floor(options.maxTrackedClients ?? 5000));
  const keyPrefix = options.keyPrefix ?? 'global';
  const now = options.now ?? Date.now;
  const buckets = new Map<string, RateLimitBucket>();

  const pruneExpired = (current: number) => {
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= current) {
        buckets.delete(key);
      }
    }
  };

  const handler: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    if (options.skip?.(req)) {
      next();
      return;
    }

    const current = now();
    const key = `${keyPrefix}:${getClientKey(req)}`;
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= current) {
      if (!bucket && buckets.size >= maxTrackedClients) {
        pruneExpired(current);
        while (buckets.size >= maxTrackedClients) {
          const oldest = buckets.keys().next().value;
          if (oldest === undefined) break;
          buckets.delete(oldest);
        }
      }
      bucket = { count: 0, resetAt: current + windowMs };
      buckets.set(key, bucket);
    }

    const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - current) / 1000));
    res.setHeader('RateLimit-Limit', String(maxRequests));
    res.setHeader('RateLimit-Reset', String(retryAfterSec));

    if (bucket.count >= maxRequests) {
      res.setHeader('RateLimit-Remaining', '0');
      res.setHeader('Retry-After', String(retryAfterSec));
      const isArabic =
        typeof req.body === 'object' && req.body !== null && (req.body as { language?: unknown }).language === 'ar';
      res.status(429).json({
        code: 'RATE_LIMIT',
        retryable: true,
        message: isArabic
          ? 'تم إرسال عدد كبير من الطلبات. يرجى الانتظار قليلاً ثم إعادة المحاولة.'
          : 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    bucket.count += 1;
    // Refresh insertion order for active clients
    buckets.delete(key);
    buckets.set(key, bucket);
    res.setHeader('RateLimit-Remaining', String(Math.max(0, maxRequests - bucket.count)));
    next();
  };

  return Object.assign(handler, {
    getTrackedCount: () => buckets.size,
    reset: () => buckets.clear(),
  });
}
