import { createHmac, createPublicKey, createVerify, randomBytes, timingSafeEqual } from 'crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { getTrustedClientIp } from './security.ts';
import type { AsyncDistributedStateStore } from './distributedStore.ts';

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const GUEST_COOKIE_NAME = 'orbit_gid';
const GUEST_COOKIE_MAX_AGE_SEC = 30 * 24 * 60 * 60; // 30 days
const CLOCK_SKEW_SEC = 300;
const MIN_CERT_REFRESH_INTERVAL_MS = 15_000;
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

export type OrbitQuotaBucket = 'chat' | 'research' | 'focusPlan';

export interface VerifiedFirebaseUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export type OrbitCaller =
  | { kind: 'user'; uid: string; email: string | null; emailVerified: boolean; ip: string }
  | { kind: 'guest'; guestId: string; ip: string };

declare global {
  namespace Express {
    interface Request {
      orbitCaller?: OrbitCaller;
    }
  }
}

export interface VerifyFirebaseTokenOptions {
  projectId: string;
  now?: () => number; // epoch ms
  fetchCerts?: () => Promise<{ certs: Record<string, string>; maxAgeSec: number }>;
}

export type VerifyFirebaseTokenResult =
  | { ok: true; user: VerifiedFirebaseUser }
  | { ok: false; code: 'AUTH_INVALID' | 'AUTH_EXPIRED' | 'AUTH_CONFIG_MISSING'; reason: string };

interface CachedCerts {
  certs: Record<string, string>;
  expiresAtMs: number;
  fetchedAtMs: number;
}

const defaultCertCache = new Map<string, CachedCerts>();
const inFlightCertFetches = new Map<
  string,
  Promise<{ certs: Record<string, string>; maxAgeSec: number }>
>();

function parseMaxAgeSec(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  if (/\bno-store\b/i.test(cacheControl)) return 60;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const val = Number.parseInt(match[1], 10);
  if (!Number.isFinite(val)) return 3600;
  return Math.max(60, Math.min(val, 21_600));
}

async function fetchGooglePublicCerts(): Promise<{ certs: Record<string, string>; maxAgeSec: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(FIREBASE_CERTS_URL, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`CERT_FETCH_${res.status}`);
    }
    const certs = (await res.json()) as Record<string, string>;
    if (!certs || typeof certs !== 'object' || Object.keys(certs).length === 0) {
      throw new Error('CERT_FETCH_EMPTY');
    }
    return {
      certs,
      maxAgeSec: parseMaxAgeSec(res.headers.get('cache-control')),
    };
  } finally {
    clearTimeout(timer);
  }
}

function decodeBase64Url(segment: string): Buffer | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(segment)) return null;
  try {
    return Buffer.from(segment, 'base64url');
  } catch {
    return null;
  }
}

function parseJsonObject(buf: Buffer | null): Record<string, unknown> | null {
  if (!buf) return null;
  try {
    const parsed = JSON.parse(buf.toString('utf8')) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function isPemLike(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (value.includes('-----BEGIN CERTIFICATE-----') ||
      value.includes('-----BEGIN PUBLIC KEY-----'))
  );
}

async function resolveCertForKid(
  kid: string,
  cacheKey: string,
  nowMs: number,
  fetchCerts: () => Promise<{ certs: Record<string, string>; maxAgeSec: number }>
): Promise<string | null> {
  const cached = defaultCertCache.get(cacheKey);
  if (cached && cached.expiresAtMs > nowMs && isPemLike(cached.certs[kid])) {
    return cached.certs[kid];
  }

  // Coalesce concurrent refreshes so key rotation or unknown kids cannot stampede Google's endpoint.
  const existingFlight = inFlightCertFetches.get(cacheKey);
  if (existingFlight) {
    const fresh = await existingFlight;
    return isPemLike(fresh.certs[kid]) ? fresh.certs[kid] : null;
  }

  // Allow at most one bounded refresh if the cert cache is expired or the kid rotated.
  const canRefresh =
    !cached ||
    cached.expiresAtMs <= nowMs ||
    nowMs - cached.fetchedAtMs >= MIN_CERT_REFRESH_INTERVAL_MS;
  if (!canRefresh) {
    return null;
  }

  const refreshPromise = fetchCerts();
  inFlightCertFetches.set(cacheKey, refreshPromise);
  try {
    const fresh = await refreshPromise;
    defaultCertCache.set(cacheKey, {
      certs: fresh.certs,
      fetchedAtMs: nowMs,
      expiresAtMs: nowMs + Math.max(60, fresh.maxAgeSec) * 1000,
    });
    return isPemLike(fresh.certs[kid]) ? fresh.certs[kid] : null;
  } finally {
    if (inFlightCertFetches.get(cacheKey) === refreshPromise) {
      inFlightCertFetches.delete(cacheKey);
    }
  }
}

export function clearFirebaseCertCacheForTests(): void {
  defaultCertCache.clear();
  inFlightCertFetches.clear();
}

/**
 * Verifies a Firebase Auth ID token (RS256) strictly using Google's public x509 certificates
 * and Node's built-in crypto module (zero external dependencies or service-account secrets).
 */
export async function verifyFirebaseIdToken(
  token: string,
  options: VerifyFirebaseTokenOptions
): Promise<VerifyFirebaseTokenResult> {
  const projectId = options.projectId.trim();
  if (!projectId) {
    return { ok: false, code: 'AUTH_CONFIG_MISSING', reason: 'missing_project_id' };
  }

  const trimmed = token.trim();
  if (!trimmed || trimmed.length > 8192) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'malformed_length' };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'malformed_segments' };
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = parseJsonObject(decodeBase64Url(headerB64));
  const payload = parseJsonObject(decodeBase64Url(payloadB64));
  const signature = decodeBase64Url(signatureB64);

  if (!header || !payload || !signature || signature.length === 0) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'malformed_encoding' };
  }

  if (header.alg !== 'RS256') {
    return { ok: false, code: 'AUTH_INVALID', reason: 'unsupported_alg' };
  }

  const kid = typeof header.kid === 'string' ? header.kid.trim() : '';
  if (!kid || kid.length > 128) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'missing_kid' };
  }

  const nowMs = (options.now ?? Date.now)();
  const nowSec = Math.floor(nowMs / 1000);
  const fetchCerts = options.fetchCerts ?? fetchGooglePublicCerts;
  const cacheKey = options.fetchCerts ? `custom:${projectId}` : `google:${projectId}`;

  let certPem: string | null = null;
  try {
    certPem = await resolveCertForKid(kid, cacheKey, nowMs, fetchCerts);
  } catch {
    return { ok: false, code: 'AUTH_INVALID', reason: 'cert_lookup_failed' };
  }

  if (!certPem) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'unknown_kid' };
  }

  let signatureValid = false;
  try {
    const publicKey = createPublicKey(certPem);
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    signatureValid = verifier.verify(publicKey, signature);
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'bad_signature' };
  }

  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload.aud !== projectId) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'bad_aud' };
  }
  if (payload.iss !== expectedIssuer) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'bad_iss' };
  }

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : '';
  if (!sub || sub.length > 128) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'bad_sub' };
  }

  const exp = typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp : 0;
  if (exp <= 0 || exp <= nowSec) {
    return { ok: false, code: 'AUTH_EXPIRED', reason: 'token_expired' };
  }

  const iat = typeof payload.iat === 'number' && Number.isFinite(payload.iat) ? payload.iat : NaN;
  if (!Number.isFinite(iat) || iat <= 0 || iat > nowSec + CLOCK_SKEW_SEC || exp <= iat) {
    return { ok: false, code: 'AUTH_INVALID', reason: 'bad_iat' };
  }

  if (payload.auth_time !== undefined) {
    const authTime =
      typeof payload.auth_time === 'number' && Number.isFinite(payload.auth_time)
        ? payload.auth_time
        : NaN;
    if (!Number.isFinite(authTime) || authTime <= 0 || authTime > nowSec + CLOCK_SKEW_SEC) {
      return { ok: false, code: 'AUTH_INVALID', reason: 'bad_auth_time' };
    }
  }

  if (payload.nbf !== undefined) {
    const nbf =
      typeof payload.nbf === 'number' && Number.isFinite(payload.nbf) ? payload.nbf : NaN;
    if (!Number.isFinite(nbf) || nbf <= 0 || nbf > nowSec + CLOCK_SKEW_SEC) {
      return { ok: false, code: 'AUTH_INVALID', reason: 'not_yet_valid' };
    }
  }

  const email = typeof payload.email === 'string' && payload.email.trim() ? payload.email.trim() : null;
  const emailVerified = payload.email_verified === true;

  return {
    ok: true,
    user: {
      uid: sub,
      email,
      emailVerified,
    },
  };
}

let cachedFallbackSecret: string | null = null;
export function getGuestCookieSecret(configuredSecret?: string): string {
  const candidate = (configuredSecret ?? process.env.ORBIT_SESSION_SECRET ?? '').trim();
  if (candidate.length >= 16) {
    return candidate;
  }
  if (!cachedFallbackSecret) {
    cachedFallbackSecret = randomBytes(32).toString('hex');
  }
  return cachedFallbackSecret;
}

export function signGuestCookieValue(rawId: string, secret: string, expSec: number): string {
  const safeExp = Math.floor(expSec);
  const sig = createHmac('sha256', secret)
    .update(`orbit_gid_v2:${rawId}:${safeExp}`)
    .digest('base64url');
  return `v2.${rawId}.${safeExp}.${sig}`;
}

export function verifySignedGuestCookie(
  value: string | undefined,
  secret: string,
  nowMs: number = Date.now()
): string | null {
  if (!value || value.length > 220) return null;
  const parts = value.split('.');
  // Reject legacy v1 cookies without server-signed expiration so they re-issue as bounded v2 cookies.
  if (parts.length !== 4 || parts[0] !== 'v2') return null;
  const [, rawId, expRaw, sig] = parts;
  if (
    !/^[a-f0-9]{24,64}$/i.test(rawId) ||
    !/^\d{10,12}$/.test(expRaw) ||
    !/^[A-Za-z0-9\-_]+$/.test(sig)
  ) {
    return null;
  }
  const expSec = Number.parseInt(expRaw, 10);
  const nowSec = Math.floor(nowMs / 1000);
  if (
    !Number.isFinite(expSec) ||
    expSec <= nowSec ||
    expSec > nowSec + GUEST_COOKIE_MAX_AGE_SEC + CLOCK_SKEW_SEC
  ) {
    return null;
  }
  const expected = createHmac('sha256', secret)
    .update(`orbit_gid_v2:${rawId}:${expSec}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expectedBuf)) return null;
  return rawId;
}

function parseCookieValue(cookieHeader: string | undefined, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    if (eq === -1) continue;
    const key = pair.slice(0, eq).trim();
    if (key === name) {
      return pair.slice(eq + 1).trim();
    }
  }
  return undefined;
}

function lastHeaderToken(raw: string | string[] | undefined): string | null {
  const str = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw[raw.length - 1] : undefined;
  if (!str) return null;
  const parts = str.split(',');
  const last = parts[parts.length - 1]?.trim();
  return last || null;
}

function isSecureRequest(req: Request, isProd: boolean): boolean {
  if (isProd) return true;
  // Behind a single reverse proxy (trust proxy: 1), use the proxy-appended rightmost proto value.
  const proto = lastHeaderToken(req.headers['x-forwarded-proto']);
  if (proto) return proto.toLowerCase() === 'https';
  return Boolean(req.secure);
}

export function resolveGuestId(
  req: Request,
  res: Response,
  options: { secret: string; isProd: boolean; now?: () => number }
): string {
  const nowMs = (options.now ?? Date.now)();
  const existing = verifySignedGuestCookie(
    parseCookieValue(req.headers.cookie, GUEST_COOKIE_NAME),
    options.secret,
    nowMs
  );
  if (existing) return existing;

  const newId = randomBytes(16).toString('hex');
  const expSec = Math.floor(nowMs / 1000) + GUEST_COOKIE_MAX_AGE_SEC;
  const signed = signGuestCookieValue(newId, options.secret, expSec);
  const secure = isSecureRequest(req, options.isProd);
  const attrs = [
    `${GUEST_COOKIE_NAME}=${signed}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${GUEST_COOKIE_MAX_AGE_SEC}`,
    secure ? 'SameSite=None' : 'SameSite=Lax',
  ];
  if (secure) {
    attrs.push('Secure', 'Partitioned');
  }
  res.append('Set-Cookie', attrs.join('; '));
  return newId;
}

export function extractBearerToken(req: Request): {
  present: boolean;
  validFormat: boolean;
  token: string;
} {
  const header = req.headers.authorization;
  if (header === undefined) {
    return { present: false, validFormat: false, token: '' };
  }
  if (typeof header !== 'string' || !header.trim() || header.length > 8220) {
    return { present: true, validFormat: false, token: '' };
  }
  const match = header.match(/^Bearer\s+([^\s\x00-\x1f\x7f]+)$/i);
  if (!match || !match[1]) {
    return { present: true, validFormat: false, token: '' };
  }
  return { present: true, validFormat: true, token: match[1] };
}

function safeTimingEqualStrings(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    // Perform a dummy comparison to avoid leaking length trivially
    timingSafeEqual(aBuf, aBuf);
    return false;
  }
  return timingSafeEqual(aBuf, bBuf);
}

/**
 * Blocks cross-origin browser requests to state-changing AI endpoints while allowing
 * same-origin browser calls and origin-less server/CLI requests.
 */
export function createOriginGuard(options?: { isProd?: boolean }): RequestHandler {
  const isProd = Boolean(options?.isProd);
  return (req: Request, res: Response, next: NextFunction) => {
    const originHeader = req.headers.origin;
    if (!originHeader || typeof originHeader !== 'string') {
      next();
      return;
    }

    let originUrl: URL;
    try {
      originUrl = new URL(originHeader);
    } catch {
      res.status(403).json({
        code: 'FORBIDDEN_ORIGIN',
        message: 'Cross-origin request rejected.',
      });
      return;
    }

    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
      res.status(403).json({
        code: 'FORBIDDEN_ORIGIN',
        message: 'Cross-origin request rejected.',
      });
      return;
    }

    const originHost = originUrl.host.toLowerCase();
    const allowedHosts = new Set<string>();
    // Use the rightmost (proxy-appended) X-Forwarded-Host entry matching Express `trust proxy: 1`
    // so client-prepended spoofed values cannot bypass same-origin validation.
    const forwardedHost = lastHeaderToken(req.headers['x-forwarded-host']);
    if (forwardedHost) {
      allowedHosts.add(forwardedHost.toLowerCase());
    }
    const hostHeader = req.headers.host;
    if (typeof hostHeader === 'string' && hostHeader.trim()) {
      allowedHosts.add(hostHeader.trim().toLowerCase());
    }

    const isLoopback =
      !isProd &&
      (originHost.startsWith('localhost:') ||
        originHost === 'localhost' ||
        originHost.startsWith('127.0.0.1:'));

    if (!allowedHosts.has(originHost) && !isLoopback) {
      const isArabic =
        typeof req.body === 'object' &&
        req.body !== null &&
        (req.body as { language?: unknown }).language === 'ar';
      res.status(403).json({
        code: 'FORBIDDEN_ORIGIN',
        message: isArabic
          ? 'تم رفض الطلب لأنه قادم من مصدر خارجي غير مصرح به.'
          : 'Cross-origin request rejected.',
      });
      return;
    }

    next();
  };
}

interface QuotaWindowRecord {
  count: number;
  resetAt: number;
}

class BoundedQuotaStore {
  private readonly buckets = new Map<string, QuotaWindowRecord>();
  private readonly maxEntries: number;

  constructor(maxEntries: number) {
    this.maxEntries = Math.max(50, Math.floor(maxEntries));
  }

  peek(key: string, windowMs: number, nowMs: number): QuotaWindowRecord {
    const existing = this.buckets.get(key);
    if (existing && existing.resetAt > nowMs) {
      return existing;
    }
    return { count: 0, resetAt: nowMs + windowMs };
  }

  increment(key: string, windowMs: number, nowMs: number): QuotaWindowRecord {
    let record = this.buckets.get(key);
    if (!record || record.resetAt <= nowMs) {
      if (!record && this.buckets.size >= this.maxEntries) {
        for (const [k, v] of this.buckets.entries()) {
          if (v.resetAt <= nowMs) {
            this.buckets.delete(k);
          }
        }
        while (this.buckets.size >= this.maxEntries) {
          const oldest = this.buckets.keys().next().value;
          if (oldest === undefined) break;
          this.buckets.delete(oldest);
        }
      }
      record = { count: 0, resetAt: nowMs + windowMs };
    }
    record.count += 1;
    // Refresh insertion order for active entries
    this.buckets.delete(key);
    this.buckets.set(key, record);
    return record;
  }

  reset(): void {
    this.buckets.clear();
  }

  size(): number {
    return this.buckets.size;
  }
}

export interface QuotaTierLimits {
  perMinute: number;
  perDay: number;
}

export interface OrbitQuotaConfig {
  minuteWindowMs: number;
  maxTrackedKeys: number;
  guest: Record<OrbitQuotaBucket, QuotaTierLimits>;
  user: Record<OrbitQuotaBucket, QuotaTierLimits>;
  ipCeiling: Record<OrbitQuotaBucket, QuotaTierLimits>;
}

export interface AuthAndQuotaController {
  middleware: (bucket: OrbitQuotaBucket) => RequestHandler;
  reset: () => void;
  getTrackedCount: () => number;
}

function isArabicRequest(req: Request): boolean {
  return (
    typeof req.body === 'object' &&
    req.body !== null &&
    (req.body as { language?: unknown }).language === 'ar'
  );
}

export function createAuthAndQuotaController(options: {
  firebaseProjectId: string;
  requireAuthForAi: boolean;
  isProd: boolean;
  guestCookieSecret: string;
  quotas: OrbitQuotaConfig;
  asyncStateStore?: AsyncDistributedStateStore;
  now?: () => number;
  verifyToken?: (token: string) => Promise<VerifyFirebaseTokenResult>;
}): AuthAndQuotaController {
  const now = options.now ?? Date.now;
  const store = new BoundedQuotaStore(options.quotas.maxTrackedKeys);
  const asyncStore = options.asyncStateStore;
  const verifyToken =
    options.verifyToken ??
    ((token: string) =>
      verifyFirebaseIdToken(token, {
        projectId: options.firebaseProjectId,
        now,
      }));

  const middleware = (bucket: OrbitQuotaBucket): RequestHandler => {
    return async (req: Request, res: Response, next: NextFunction) => {
      const isAr = isArabicRequest(req);
      const bearer = extractBearerToken(req);
      const ip = getTrustedClientIp(req);

      let caller: OrbitCaller;

      if (bearer.present) {
        if (!bearer.validFormat) {
          res.status(401).json({
            code: 'AUTH_INVALID',
            message: isAr
              ? 'تعذّر التحقق من رمز المصادقة. يرجى تسجيل الدخول مجدداً.'
              : 'Invalid authorization header. Please sign in again.',
          });
          return;
        }

        const verified = await verifyToken(bearer.token);
        if (!verified.ok) {
          const code = verified.code === 'AUTH_EXPIRED' ? 'AUTH_EXPIRED' : 'AUTH_INVALID';
          res.status(401).json({
            code,
            message: isAr
              ? code === 'AUTH_EXPIRED'
                ? 'انتهت صلاحية جلسة الدخول. يرجى تسجيل الدخول مجدداً.'
                : 'تعذّر التحقق من جلسة الدخول. يرجى تسجيل الدخول مجدداً.'
              : code === 'AUTH_EXPIRED'
                ? 'Your sign-in session has expired. Please sign in again.'
                : 'Unable to verify your sign-in token. Please sign in again.',
          });
          return;
        }

        caller = {
          kind: 'user',
          uid: verified.user.uid,
          email: verified.user.email,
          emailVerified: verified.user.emailVerified,
          ip,
        };
      } else {
        if (options.requireAuthForAi) {
          res.status(401).json({
            code: 'AUTH_REQUIRED',
            message: isAr
              ? 'يرجى تسجيل الدخول للمتابعة واستخدام هذه الميزة.'
              : 'Please sign in to use this feature.',
          });
          return;
        }
        const guestId = resolveGuestId(req, res, {
          secret: options.guestCookieSecret,
          isProd: options.isProd,
          now,
        });
        caller = { kind: 'guest', guestId, ip };
      }

      req.orbitCaller = caller;

      const currentMs = now();
      const minuteMs = Math.max(1000, options.quotas.minuteWindowMs);
      const guestLimits = options.quotas.guest[bucket];
      const userLimits = options.quotas.user[bucket];
      const ipCeiling = options.quotas.ipCeiling[bucket];

      // Build dual-dimension checks:
      // - Guests are bounded by BOTH signed cookie ID AND IP (clearing cookies cannot bypass IP limits).
      // - Signed-in users get higher per-UID quotas AND a generous per-IP ceiling (prevents multi-account rotation).
      const checks: Array<{ key: string; windowMs: number; limit: number; scope: 'minute' | 'day' }> =
        caller.kind === 'guest'
          ? [
              { key: `g:min:${bucket}:${caller.guestId}`, windowMs: minuteMs, limit: guestLimits.perMinute, scope: 'minute' },
              { key: `g:day:${bucket}:${caller.guestId}`, windowMs: DAY_WINDOW_MS, limit: guestLimits.perDay, scope: 'day' },
              { key: `gip:min:${bucket}:${caller.ip}`, windowMs: minuteMs, limit: guestLimits.perMinute, scope: 'minute' },
              { key: `gip:day:${bucket}:${caller.ip}`, windowMs: DAY_WINDOW_MS, limit: guestLimits.perDay, scope: 'day' },
            ]
          : [
              { key: `u:min:${bucket}:${caller.uid}`, windowMs: minuteMs, limit: userLimits.perMinute, scope: 'minute' },
              { key: `u:day:${bucket}:${caller.uid}`, windowMs: DAY_WINDOW_MS, limit: userLimits.perDay, scope: 'day' },
              { key: `uip:min:${bucket}:${caller.ip}`, windowMs: minuteMs, limit: ipCeiling.perMinute, scope: 'minute' },
              { key: `uip:day:${bucket}:${caller.ip}`, windowMs: DAY_WINDOW_MS, limit: ipCeiling.perDay, scope: 'day' },
            ];

      res.setHeader('X-Quota-Scope', caller.kind);

      if (asyncStore) {
        const result = await asyncStore.checkAndConsumeQuotas(checks, currentMs);
        if (!result.allowed && result.storeUnavailable) {
          const retryAfterSec = Math.max(1, result.retryAfterSec);
          res.setHeader('Retry-After', String(retryAfterSec));
          res.status(503).json({
            code: 'SERVICE_UNAVAILABLE',
            scope: caller.kind,
            retryable: true,
            retryAfterSec,
            message: isAr
              ? 'خدمة إدارة الحصص غير متاحة مؤقتاً. يرجى إعادة المحاولة بعد لحظات.'
              : 'Quota service is temporarily unavailable. Please retry shortly.',
          });
          return;
        }
        if (!result.allowed && result.failedCheck) {
          const check = result.failedCheck;
          const retryAfterSec = Math.max(1, result.retryAfterSec);
          res.setHeader('RateLimit-Limit', String(check.limit));
          res.setHeader('RateLimit-Remaining', '0');
          res.setHeader('RateLimit-Reset', String(retryAfterSec));
          res.setHeader('Retry-After', String(retryAfterSec));
          const isDaily = check.scope === 'day';
          const code = isDaily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMIT';
          const message = isDaily
            ? caller.kind === 'guest'
              ? isAr
                ? 'تم الوصول إلى الحد اليومي لاستخدام الضيوف لهذه الميزة. يرجى تسجيل الدخول للحصول على حصة أكبر أو المحاولة غداً.'
                : 'Daily guest quota reached for this feature. Sign in for a higher limit or try again tomorrow.'
              : isAr
                ? 'تم الوصول إلى الحد اليومي لحسابك لهذه الميزة. يرجى المحاولة غداً.'
                : 'Daily account quota reached for this feature. Please try again tomorrow.'
            : isAr
              ? 'تم إرسال عدد كبير من الطلبات خلال الدقيقة الأخيرة. يرجى الانتظار قليلاً ثم إعادة المحاولة.'
              : 'Too many requests in the past minute. Please wait a moment and try again.';

          res.status(429).json({
            code,
            scope: caller.kind,
            window: check.scope,
            retryable: !isDaily,
            retryAfterSec,
            message,
          });
          return;
        }
        res.setHeader('RateLimit-Limit', String(result.limit));
        res.setHeader('RateLimit-Remaining', String(Math.max(0, result.limit - result.count)));
        res.setHeader('RateLimit-Reset', String(Math.max(1, result.retryAfterSec)));
        next();
        return;
      }

      // Atomic check before incrementing so a rejected request doesn't charge another bucket.
      for (const check of checks) {
        const snapshot = store.peek(check.key, check.windowMs, currentMs);
        if (snapshot.count >= check.limit) {
          const retryAfterSec = Math.max(1, Math.ceil((snapshot.resetAt - currentMs) / 1000));
          res.setHeader('RateLimit-Limit', String(check.limit));
          res.setHeader('RateLimit-Remaining', '0');
          res.setHeader('RateLimit-Reset', String(retryAfterSec));
          res.setHeader('Retry-After', String(retryAfterSec));
          const isDaily = check.scope === 'day';
          const code = isDaily ? 'QUOTA_EXHAUSTED' : 'RATE_LIMIT';
          const message = isDaily
            ? caller.kind === 'guest'
              ? isAr
                ? 'تم الوصول إلى الحد اليومي لاستخدام الضيوف لهذه الميزة. يرجى تسجيل الدخول للحصول على حصة أكبر أو المحاولة غداً.'
                : 'Daily guest quota reached for this feature. Sign in for a higher limit or try again tomorrow.'
              : isAr
                ? 'تم الوصول إلى الحد اليومي لحسابك لهذه الميزة. يرجى المحاولة غداً.'
                : 'Daily account quota reached for this feature. Please try again tomorrow.'
            : isAr
              ? 'تم إرسال عدد كبير من الطلبات خلال الدقيقة الأخيرة. يرجى الانتظار قليلاً ثم إعادة المحاولة.'
              : 'Too many requests in the past minute. Please wait a moment and try again.';

          res.status(429).json({
            code,
            scope: caller.kind,
            window: check.scope,
            retryable: !isDaily,
            retryAfterSec,
            message,
          });
          return;
        }
      }

      const updated = checks.map((c) => ({
        check: c,
        record: store.increment(c.key, c.windowMs, currentMs),
      }));
      const primary = updated[0];
      res.setHeader('RateLimit-Limit', String(primary.check.limit));
      res.setHeader(
        'RateLimit-Remaining',
        String(Math.max(0, primary.check.limit - primary.record.count))
      );
      res.setHeader(
        'RateLimit-Reset',
        String(Math.max(1, Math.ceil((primary.record.resetAt - currentMs) / 1000)))
      );
      next();
    };
  };

  return {
    middleware,
    reset: () => {
      store.reset();
      if (asyncStore) {
        void asyncStore.reset().catch(() => {});
      }
    },
    getTrackedCount: () => store.size(),
  };
}

/**
 * Guards GET /api/health/details so operational diagnostics are only visible to:
 *  - a configured HEALTH_ADMIN_TOKEN (>= 16 chars) via Bearer auth, OR
 *  - a verified Firebase ID token matching ADMIN_EMAIL with email_verified=true.
 */
export function createAdminHealthGuard(options: {
  firebaseProjectId: string;
  adminEmail: string;
  adminToken?: string;
  verifyToken?: (token: string) => Promise<VerifyFirebaseTokenResult>;
}): RequestHandler {
  const configuredToken = (options.adminToken ?? process.env.HEALTH_ADMIN_TOKEN ?? '').trim();
  if (configuredToken.length > 0 && configuredToken.length < 16) {
    console.warn(
      '[ORBIT Security] HEALTH_ADMIN_TOKEN is shorter than 16 characters and will be ignored.'
    );
  }
  const normalizedAdminEmail = options.adminEmail.trim().toLowerCase();
  const verifyToken =
    options.verifyToken ??
    ((token: string) =>
      verifyFirebaseIdToken(token, {
        projectId: options.firebaseProjectId,
      }));

  return async (req: Request, res: Response, next: NextFunction) => {
    const bearer = extractBearerToken(req);
    if (!bearer.present || !bearer.validFormat || bearer.token.length > 8192) {
      res.status(401).json({
        code: 'AUTH_REQUIRED',
        message: 'Authentication required to view detailed diagnostics.',
      });
      return;
    }

    if (configuredToken.length >= 16 && safeTimingEqualStrings(bearer.token, configuredToken)) {
      next();
      return;
    }

    const verified = await verifyToken(bearer.token);
    if (!verified.ok) {
      res.status(401).json({
        code: verified.code === 'AUTH_EXPIRED' ? 'AUTH_EXPIRED' : 'AUTH_INVALID',
        message: 'Invalid or expired credentials.',
      });
      return;
    }

    const userEmail = verified.user.email?.trim().toLowerCase() ?? '';
    if (!normalizedAdminEmail || !verified.user.emailVerified || userEmail !== normalizedAdminEmail) {
      res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Administrator access required.',
      });
      return;
    }

    next();
  };
}
