import { randomUUID } from 'crypto';
import {
  InMemoryStateStore,
  REDIS_ATOMIC_LEASE_LUA,
  REDIS_ATOMIC_QUOTA_LUA,
  adaptSyncStoreToAsync,
  type AsyncDistributedStateStore,
  type ConcurrencyLease,
  type QuotaCheckSpec,
  type QuotaConsumeResult,
  type ScalabilityEvaluation,
} from './distributedStore.ts';
import { logStructuredEvent } from './telemetry.ts';

export type DistributedFailureMode = 'local_fallback' | 'fail_closed';

export interface UpstashRedisStoreOptions {
  restUrl: string;
  restToken: string;
  keyPrefix?: string;
  timeoutMs?: number;
  failureMode?: DistributedFailureMode;
  allowInsecureLocalhost?: boolean;
  fetchImpl?: typeof fetch;
  fallbackStore?: InMemoryStateStore;
}

interface UpstashResponse<T = unknown> {
  result?: T;
  error?: string;
}

export interface RedisStoreHealthStatus {
  degraded: boolean;
  outageCount: number;
  lastErrorCode: string | null;
  lastErrorAtMs: number | null;
  lastSuccessAtMs: number | null;
  failureMode: DistributedFailureMode;
}

function validateUpstashUrl(rawUrl: string, allowInsecureLocalhost: boolean): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('INVALID_REDIS_REST_URL');
  }
  if (parsed.username || parsed.password) {
    throw new Error('REDIS_URL_EMBEDDED_CREDENTIALS');
  }
  const isLocal =
    parsed.hostname === 'localhost' ||
    parsed.hostname === '127.0.0.1' ||
    parsed.hostname === '::1';
  if (parsed.protocol === 'https:') {
    return trimmed;
  }
  if (parsed.protocol === 'http:' && allowInsecureLocalhost && isLocal) {
    return trimmed;
  }
  throw new Error('INSECURE_REDIS_REST_URL');
}

function classifyRedisError(err: unknown): string {
  if (err instanceof Error && err.name === 'AbortError') {
    return 'REDIS_TIMEOUT';
  }
  if (err instanceof Error && /^REDIS_HTTP_\d+$/.test(err.message)) {
    return err.message;
  }
  if (err instanceof Error && /^REDIS_[A-Z0-9_]+$/.test(err.message)) {
    return err.message;
  }
  return 'REDIS_ERROR';
}

/**
 * Production-capable, zero-dependency async Redis/Valkey adapter implementing
 * AsyncDistributedStateStore over the Upstash Redis REST API (HTTPS/TLS + atomic Lua EVAL).
 *
 * Compatible with Upstash Redis Free Tier (zero idle cost, serverless HTTP/TLS) and any
 * self-hosted Upstash-compatible REST proxy in front of Valkey or Redis.
 */
export class UpstashRedisStateStore implements AsyncDistributedStateStore {
  readonly backendName = 'upstash-redis' as const;
  readonly isDistributed = true;

  private readonly baseUrl: string;
  private readonly token: string;
  private readonly keyPrefix: string;
  private readonly timeoutMs: number;
  private readonly failureMode: DistributedFailureMode;
  private readonly fetchImpl: typeof fetch;
  private readonly fallback: InMemoryStateStore;
  private lastErrorLogAtMs = 0;
  private lastErrorAtMs: number | null = null;
  private lastErrorCode: string | null = null;
  private lastSuccessAtMs: number | null = null;
  private outageCount = 0;
  private degraded = false;

  constructor(options: UpstashRedisStoreOptions) {
    this.baseUrl = validateUpstashUrl(
      options.restUrl,
      Boolean(options.allowInsecureLocalhost)
    );
    const token = options.restToken.trim();
    if (!token) {
      throw new Error('MISSING_REDIS_REST_TOKEN');
    }
    this.token = token;
    this.keyPrefix = (options.keyPrefix ?? 'orbit:v1:').trim() || 'orbit:v1:';
    this.timeoutMs = Math.max(250, Math.min(options.timeoutMs ?? 2500, 10_000));
    this.failureMode = options.failureMode ?? 'local_fallback';
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.fallback = options.fallbackStore ?? new InMemoryStateStore(20_000);
  }

  private prefixed(key: string): string {
    return `${this.keyPrefix}${key}`;
  }

  private recordSuccess(): void {
    this.degraded = false;
    this.lastSuccessAtMs = Date.now();
  }

  private recordOutage(op: string, code: string): void {
    const now = Date.now();
    this.degraded = true;
    this.outageCount += 1;
    this.lastErrorAtMs = now;
    this.lastErrorCode = code;
    // Throttle warning logs so an outage doesn't flood stdout.
    if (now - this.lastErrorLogAtMs >= 15_000) {
      this.lastErrorLogAtMs = now;
      logStructuredEvent('warn', 'redis_store_unavailable', {
        op,
        code,
        failureMode: this.failureMode,
      });
    }
  }

  getHealthStatus(): RedisStoreHealthStatus {
    return {
      degraded: this.degraded,
      outageCount: this.outageCount,
      lastErrorCode: this.lastErrorCode,
      lastErrorAtMs: this.lastErrorAtMs,
      lastSuccessAtMs: this.lastSuccessAtMs,
      failureMode: this.failureMode,
    };
  }

  private async runCommand<T = unknown>(command: Array<string | number>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await this.fetchImpl(this.baseUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(command),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`REDIS_HTTP_${res.status}`);
      }
      const data = (await res.json()) as UpstashResponse<T>;
      if (data && typeof data.error === 'string' && data.error.length > 0) {
        throw new Error('REDIS_COMMAND_ERROR');
      }
      this.recordSuccess();
      return data.result as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async ping(): Promise<{ ok: boolean; latencyMs: number; errorCode: string | null }> {
    const start = Date.now();
    try {
      const raw = await this.runCommand<string>(['PING']);
      const ok = String(raw || '').toUpperCase() === 'PONG';
      if (!ok) {
        this.recordOutage('ping', 'REDIS_BAD_PONG');
        return { ok: false, latencyMs: Date.now() - start, errorCode: 'REDIS_BAD_PONG' };
      }
      return { ok: true, latencyMs: Date.now() - start, errorCode: null };
    } catch (err) {
      const code = classifyRedisError(err);
      this.recordOutage('ping', code);
      return { ok: false, latencyMs: Date.now() - start, errorCode: code };
    }
  }

  async checkAndConsumeQuotas(
    checks: QuotaCheckSpec[],
    nowMs: number = Date.now()
  ): Promise<QuotaConsumeResult> {
    if (checks.length === 0) {
      return {
        allowed: true,
        count: 0,
        limit: 1,
        resetAt: nowMs + 60_000,
        retryAfterSec: 1,
      };
    }

    const keys = checks.map((c) => this.prefixed(`q:${c.key}`));
    const args: Array<string | number> = [];
    for (const check of checks) {
      args.push(Math.max(1000, Math.floor(check.windowMs)));
      args.push(Math.max(1, Math.floor(check.limit)));
    }

    try {
      const raw = await this.runCommand<Array<number | string>>([
        'EVAL',
        REDIS_ATOMIC_QUOTA_LUA,
        keys.length,
        ...keys,
        ...args,
      ]);

      if (!Array.isArray(raw) || raw.length < 4) {
        throw new Error('REDIS_INVALID_EVAL_REPLY');
      }
      const allowedFlag = Number(raw[0]);
      if (allowedFlag === 1) {
        const count = Math.max(0, Number(raw[1]) || 0);
        const pttlMs = Math.max(1000, Number(raw[2]) || checks[0].windowMs);
        const limit = Math.max(1, Number(raw[3]) || checks[0].limit);
        return {
          allowed: true,
          count,
          limit,
          resetAt: nowMs + pttlMs,
          retryAfterSec: Math.max(1, Math.ceil(pttlMs / 1000)),
        };
      }

      const failedIdx = Math.max(0, Math.min(checks.length - 1, (Number(raw[1]) || 1) - 1));
      const failedCheck = checks[failedIdx];
      const count = Math.max(0, Number(raw[2]) || failedCheck.limit);
      const pttlMs = Math.max(1000, Number(raw[3]) || failedCheck.windowMs);
      return {
        allowed: false,
        failedCheck,
        count,
        limit: failedCheck.limit,
        resetAt: nowMs + pttlMs,
        retryAfterSec: Math.max(1, Math.ceil(pttlMs / 1000)),
      };
    } catch (err) {
      const code = classifyRedisError(err);
      this.recordOutage('checkAndConsumeQuotas', code);
      if (this.failureMode === 'fail_closed') {
        const failedCheck = checks[0];
        return {
          allowed: false,
          failedCheck,
          storeUnavailable: true,
          count: failedCheck.limit,
          limit: failedCheck.limit,
          resetAt: nowMs + 10_000,
          retryAfterSec: 10,
        };
      }
      // Bounded single-process fallback (never unlimited).
      return this.fallback.checkAndConsumeQuotas(checks, nowMs);
    }
  }

  async getCooldownUntil(key: string, nowMs: number = Date.now()): Promise<number> {
    try {
      const raw = await this.runCommand<string | number | null>(['GET', this.prefixed(`cd:${key}`)]);
      if (raw === null || raw === undefined) {
        this.fallback.clearCooldown(key);
        return 0;
      }
      const untilMs = Number(raw);
      if (!Number.isFinite(untilMs) || untilMs <= nowMs) {
        this.fallback.clearCooldown(key);
        return 0;
      }
      // Mirror active cooldown locally so outages never fail-open past an active cooldown.
      this.fallback.setCooldown(key, untilMs, null);
      return untilMs;
    } catch (err) {
      this.recordOutage('getCooldownUntil', classifyRedisError(err));
      return this.fallback.getCooldownUntil(key, nowMs);
    }
  }

  async setCooldown(key: string, untilMs: number, reason: string | null = null): Promise<void> {
    this.fallback.setCooldown(key, untilMs, reason);
    const ttlMs = Math.max(1000, Math.ceil(untilMs - Date.now()));
    try {
      await this.runCommand(['SET', this.prefixed(`cd:${key}`), String(Math.floor(untilMs)), 'PX', ttlMs]);
    } catch (err) {
      this.recordOutage('setCooldown', classifyRedisError(err));
    }
  }

  async clearCooldown(key: string): Promise<void> {
    this.fallback.clearCooldown(key);
    try {
      await this.runCommand(['DEL', this.prefixed(`cd:${key}`)]);
    } catch (err) {
      this.recordOutage('clearCooldown', classifyRedisError(err));
    }
  }

  async acquireConcurrencySlot(
    key: string,
    maxConcurrent: number,
    ttlMs: number,
    nowMs: number = Date.now()
  ): Promise<ConcurrencyLease> {
    const safeMax = Math.max(1, Math.floor(maxConcurrent));
    const safeTtl = Math.max(1000, Math.floor(ttlMs));
    const token = randomUUID();
    try {
      const raw = await this.runCommand<Array<number | string>>([
        'EVAL',
        REDIS_ATOMIC_LEASE_LUA,
        1,
        this.prefixed(`lease:${key}`),
        Math.floor(nowMs),
        safeMax,
        safeTtl,
        token,
      ]);
      if (!Array.isArray(raw) || raw.length < 2) {
        throw new Error('REDIS_INVALID_LEASE_REPLY');
      }
      const acquired = Number(raw[0]) === 1;
      const activeCount = Math.max(0, Number(raw[1]) || 0);
      return {
        acquired,
        token: acquired ? token : undefined,
        activeCount,
        retryAfterSec: acquired ? 0 : 2,
      };
    } catch (err) {
      this.recordOutage('acquireConcurrencySlot', classifyRedisError(err));
      if (this.failureMode === 'fail_closed') {
        return { acquired: false, activeCount: safeMax, retryAfterSec: 5 };
      }
      return this.fallback.acquireConcurrencySlot(key, safeMax, safeTtl, nowMs);
    }
  }

  async releaseConcurrencySlot(key: string, token: string): Promise<void> {
    try {
      await this.runCommand(['ZREM', this.prefixed(`lease:${key}`), token]);
    } catch (err) {
      this.recordOutage('releaseConcurrencySlot', classifyRedisError(err));
      if (this.failureMode !== 'fail_closed') {
        this.fallback.releaseConcurrencySlot(key, token);
      }
    }
  }

  async getTrackedKeyCount(): Promise<number> {
    try {
      const raw = await this.runCommand<number | string>(['DBSIZE']);
      return Math.max(0, Number(raw) || 0);
    } catch (err) {
      this.recordOutage('getTrackedKeyCount', classifyRedisError(err));
      return this.fallback.getTrackedKeyCount();
    }
  }

  /**
   * Prefix-scoped reset using bounded SCAN + DEL so resetting ORBIT state
   * never executes FLUSHDB or deletes unrelated keys in a shared Redis instance.
   */
  async reset(): Promise<void> {
    this.fallback.reset();
    try {
      let cursor = '0';
      const pattern = `${this.keyPrefix}*`;
      for (let i = 0; i < 25; i++) {
        const raw = await this.runCommand<[string | number, string[]]>(
          ['SCAN', cursor, 'MATCH', pattern, 'COUNT', 200]
        );
        if (!Array.isArray(raw) || raw.length < 2) break;
        const nextCursor = String(raw[0] ?? '0');
        const keys = Array.isArray(raw[1])
          ? raw[1].filter((k): k is string => typeof k === 'string' && k.startsWith(this.keyPrefix))
          : [];
        if (keys.length > 0) {
          await this.runCommand(['DEL', ...keys]);
        }
        if (nextCursor === '0') break;
        cursor = nextCursor;
      }
    } catch {
      // Non-fatal during shutdown/tests if remote server is unavailable
    }
  }
}

export interface AsyncStoreBundle {
  store: AsyncDistributedStateStore;
  info: ScalabilityEvaluation & {
    failureMode: DistributedFailureMode;
  };
}

/**
 * Resolves the active distributed state store from environment variables:
 *  - UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN -> UpstashRedisStateStore (distributed atomic Lua)
 *  - REDIS_URL only (no REST token) -> InMemoryStateStore + migration note
 *  - Unset -> InMemoryStateStore (zero-cost single-instance default)
 */
export function createAsyncStateStoreFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  maxKeys = 20_000,
  options?: { allowInsecureLocalhost?: boolean; fetchImpl?: typeof fetch }
): AsyncStoreBundle {
  const restUrl = (env.UPSTASH_REDIS_REST_URL || '').trim();
  const restToken = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  const redisUrlConfigured = Boolean((env.REDIS_URL || restUrl).trim());
  const failureMode: DistributedFailureMode =
    env.REDIS_FAILURE_MODE?.trim().toLowerCase() === 'fail_closed'
      ? 'fail_closed'
      : 'local_fallback';

  const freeTierOptions = [
    'Upstash Redis Free Tier (serverless REST/TLS, zero idle cost — ACTIVE adapter ready)',
    'Redis Cloud Free 30 MB (managed standard Redis protocol)',
    'Self-hosted Valkey / Redis container (with Upstash-compatible REST proxy)',
  ];

  if (restUrl && restToken) {
    try {
      const store = new UpstashRedisStateStore({
        restUrl,
        restToken,
        failureMode,
        allowInsecureLocalhost: options?.allowInsecureLocalhost,
        fetchImpl: options?.fetchImpl,
        fallbackStore: new InMemoryStateStore(maxKeys),
      });
      return {
        store,
        info: {
          activeBackend: 'upstash-redis' as ScalabilityEvaluation['activeBackend'],
          isDistributed: true,
          redisUrlConfigured: true,
          failureMode,
          freeTierOptions,
          migrationStatus: `Active distributed UpstashRedisStateStore (atomic Lua EVAL, failureMode=${failureMode}).`,
        },
      };
    } catch {
      logStructuredEvent('warn', 'redis_store_init_failed', {
        reason: 'INVALID_CONFIG',
      });
    }
  }

  const localStore = adaptSyncStoreToAsync(new InMemoryStateStore(maxKeys));
  return {
    store: localStore,
    info: {
      activeBackend: redisUrlConfigured ? 'redis-configured-adapter-pending' : 'in-memory',
      isDistributed: false,
      redisUrlConfigured,
      failureMode,
      freeTierOptions,
      migrationStatus: redisUrlConfigured
        ? 'Redis URL detected without matching UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN; running single-instance InMemoryStateStore.'
        : 'Running single-instance InMemoryStateStore (atomic inside one Node process; set UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN to activate distributed enforcement).',
    },
  };
}
