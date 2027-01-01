import { randomUUID } from 'crypto';

export interface QuotaCheckSpec {
  key: string;
  windowMs: number;
  limit: number;
  scope: 'minute' | 'day';
}

export interface QuotaConsumeResult {
  allowed: boolean;
  failedCheck?: QuotaCheckSpec;
  storeUnavailable?: boolean;
  count: number;
  limit: number;
  resetAt: number;
  retryAfterSec: number;
}

export interface ConcurrencyLease {
  acquired: boolean;
  token?: string;
  activeCount: number;
  retryAfterSec: number;
}

export type StateStoreBackend = 'in-memory' | 'upstash-redis' | 'redis-configured-adapter-pending';

export interface DistributedStateStore {
  readonly backendName: StateStoreBackend;
  readonly isDistributed: boolean;
  checkAndConsumeQuotas(checks: QuotaCheckSpec[], nowMs?: number): QuotaConsumeResult;
  getCooldownUntil(key: string, nowMs?: number): number;
  setCooldown(key: string, untilMs: number, reason?: string | null): void;
  clearCooldown(key: string): void;
  acquireConcurrencySlot(
    key: string,
    maxConcurrent: number,
    ttlMs: number,
    nowMs?: number
  ): ConcurrencyLease;
  releaseConcurrencySlot(key: string, token: string): void;
  getTrackedKeyCount(): number;
  reset(): void;
}

interface WindowBucket {
  count: number;
  resetAt: number;
}

interface CooldownRecord {
  untilMs: number;
  reason: string | null;
}

/**
 * Bounded, atomic single-process state store used by default (zero external cost or latency).
 * Mirrors the exact interface required to drop in a Redis-compatible / Valkey adapter
 * (using atomic Lua scripts for INCR/PEXPIRE and lease sets) when scaling horizontally.
 */
export class InMemoryStateStore implements DistributedStateStore {
  readonly backendName: StateStoreBackend = 'in-memory';
  readonly isDistributed = false;

  private readonly quotaBuckets = new Map<string, WindowBucket>();
  private readonly cooldowns = new Map<string, CooldownRecord>();
  private readonly leases = new Map<string, Map<string, number>>();
  private readonly maxKeys: number;

  constructor(maxKeys = 20_000) {
    this.maxKeys = Math.max(50, Math.floor(maxKeys));
  }

  private evictIfNeeded(nowMs: number): void {
    if (this.quotaBuckets.size < this.maxKeys) return;
    for (const [k, v] of this.quotaBuckets.entries()) {
      if (v.resetAt <= nowMs) {
        this.quotaBuckets.delete(k);
      }
    }
    while (this.quotaBuckets.size >= this.maxKeys) {
      const oldest = this.quotaBuckets.keys().next().value;
      if (oldest === undefined) break;
      this.quotaBuckets.delete(oldest);
    }
  }

  checkAndConsumeQuotas(checks: QuotaCheckSpec[], nowMs: number = Date.now()): QuotaConsumeResult {
    // Pass 1: check every dimension without mutating so a rejected request charges zero buckets.
    for (const check of checks) {
      const existing = this.quotaBuckets.get(check.key);
      const count = existing && existing.resetAt > nowMs ? existing.count : 0;
      const resetAt = existing && existing.resetAt > nowMs ? existing.resetAt : nowMs + check.windowMs;
      if (count >= check.limit) {
        return {
          allowed: false,
          failedCheck: check,
          count,
          limit: check.limit,
          resetAt,
          retryAfterSec: Math.max(1, Math.ceil((resetAt - nowMs) / 1000)),
        };
      }
    }

    // Pass 2: increment synchronously in the same event-loop turn (atomic within process).
    let primaryCount = 0;
    let primaryResetAt = nowMs + 60_000;
    let primaryLimit = 1;

    for (let i = 0; i < checks.length; i++) {
      const check = checks[i];
      let bucket = this.quotaBuckets.get(check.key);
      if (!bucket || bucket.resetAt <= nowMs) {
        this.evictIfNeeded(nowMs);
        bucket = { count: 0, resetAt: nowMs + check.windowMs };
      }
      bucket.count += 1;
      // Refresh LRU insertion order
      this.quotaBuckets.delete(check.key);
      this.quotaBuckets.set(check.key, bucket);

      if (i === 0) {
        primaryCount = bucket.count;
        primaryResetAt = bucket.resetAt;
        primaryLimit = check.limit;
      }
    }

    return {
      allowed: true,
      count: primaryCount,
      limit: primaryLimit,
      resetAt: primaryResetAt,
      retryAfterSec: Math.max(1, Math.ceil((primaryResetAt - nowMs) / 1000)),
    };
  }

  getCooldownUntil(key: string, nowMs: number = Date.now()): number {
    const entry = this.cooldowns.get(key);
    if (!entry) return 0;
    if (entry.untilMs <= nowMs) {
      this.cooldowns.delete(key);
      return 0;
    }
    return entry.untilMs;
  }

  setCooldown(key: string, untilMs: number, reason: string | null = null): void {
    const prev = this.cooldowns.get(key);
    this.cooldowns.set(key, {
      untilMs: Math.max(prev?.untilMs ?? 0, untilMs),
      reason: reason ?? prev?.reason ?? null,
    });
  }

  clearCooldown(key: string): void {
    this.cooldowns.delete(key);
  }

  acquireConcurrencySlot(
    key: string,
    maxConcurrent: number,
    ttlMs: number,
    nowMs: number = Date.now()
  ): ConcurrencyLease {
    const safeMax = Math.max(1, Math.floor(maxConcurrent));
    const safeTtl = Math.max(1000, Math.floor(ttlMs));
    let bucket = this.leases.get(key);
    if (!bucket) {
      bucket = new Map<string, number>();
      this.leases.set(key, bucket);
    }

    // Reclaim expired leases so crashed/disconnected requests never permanently consume slots.
    let earliestExpiry = Infinity;
    for (const [token, expiresAt] of bucket.entries()) {
      if (expiresAt <= nowMs) {
        bucket.delete(token);
      } else if (expiresAt < earliestExpiry) {
        earliestExpiry = expiresAt;
      }
    }

    if (bucket.size >= safeMax) {
      return {
        acquired: false,
        activeCount: bucket.size,
        retryAfterSec:
          Number.isFinite(earliestExpiry) && earliestExpiry > nowMs
            ? Math.max(1, Math.ceil((earliestExpiry - nowMs) / 1000))
            : 2,
      };
    }

    const token = randomUUID();
    bucket.set(token, nowMs + safeTtl);
    return {
      acquired: true,
      token,
      activeCount: bucket.size,
      retryAfterSec: 0,
    };
  }

  releaseConcurrencySlot(key: string, token: string): void {
    const bucket = this.leases.get(key);
    if (!bucket) return;
    bucket.delete(token);
    if (bucket.size === 0) {
      this.leases.delete(key);
    }
  }

  getTrackedKeyCount(): number {
    return this.quotaBuckets.size + this.cooldowns.size + this.leases.size;
  }

  reset(): void {
    this.quotaBuckets.clear();
    this.cooldowns.clear();
    this.leases.clear();
  }
}

export interface ScalabilityEvaluation {
  activeBackend: StateStoreBackend;
  isDistributed: boolean;
  redisUrlConfigured: boolean;
  freeTierOptions: readonly string[];
  migrationStatus: string;
}

export function createStateStoreFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  maxKeys = 20_000
): { store: DistributedStateStore; info: ScalabilityEvaluation } {
  const redisUrlConfigured = Boolean((env.REDIS_URL || env.UPSTASH_REDIS_REST_URL || '').trim());
  // Zero-cost default: InMemoryStateStore until a Redis/Valkey adapter is explicitly provisioned & approved.
  const store = new InMemoryStateStore(maxKeys);
  return {
    store,
    info: {
      activeBackend: redisUrlConfigured ? 'redis-configured-adapter-pending' : 'in-memory',
      isDistributed: false,
      redisUrlConfigured,
      freeTierOptions: [
        'Upstash Redis Free Tier (serverless REST/TLS, zero idle cost)',
        'Redis Cloud Free 30 MB (managed standard Redis protocol)',
        'Self-hosted Valkey / Redis container (single shared VPC instance)',
      ],
      migrationStatus: redisUrlConfigured
        ? 'REDIS_URL detected; plug in RedisStateStore adapter using atomic Lua INCR/PEXPIRE scripts before multi-replica launch.'
        : 'Running single-instance InMemoryStateStore (atomic inside one Node process; not shared across replicas).',
    },
  };
}

/**
 * Async distributed store contract matching real Redis / Upstash / Valkey network I/O.
 * Multi-instance deployments MUST enforce quotas and leases atomically server-side
 * (e.g., via Lua scripts below) rather than relying on local process memory.
 */
export interface AsyncDistributedStateStore {
  readonly backendName: StateStoreBackend | 'redis' | 'upstash-redis' | 'valkey';
  readonly isDistributed: boolean;
  checkAndConsumeQuotas(checks: QuotaCheckSpec[], nowMs?: number): Promise<QuotaConsumeResult>;
  getCooldownUntil(key: string, nowMs?: number): Promise<number>;
  setCooldown(key: string, untilMs: number, reason?: string | null): Promise<void>;
  clearCooldown(key: string): Promise<void>;
  acquireConcurrencySlot(
    key: string,
    maxConcurrent: number,
    ttlMs: number,
    nowMs?: number
  ): Promise<ConcurrencyLease>;
  releaseConcurrencySlot(key: string, token: string): Promise<void>;
  getTrackedKeyCount(): Promise<number>;
  reset(): Promise<void>;
}

/**
 * Wraps a synchronous local store in the async distributed interface so callers and
 * integration tests can migrate cleanly once a Redis/Valkey adapter is approved.
 */
export function adaptSyncStoreToAsync(syncStore: DistributedStateStore): AsyncDistributedStateStore {
  return {
    backendName: syncStore.backendName,
    isDistributed: syncStore.isDistributed,
    async checkAndConsumeQuotas(checks, nowMs) {
      return syncStore.checkAndConsumeQuotas(checks, nowMs);
    },
    async getCooldownUntil(key, nowMs) {
      return syncStore.getCooldownUntil(key, nowMs);
    },
    async setCooldown(key, untilMs, reason) {
      syncStore.setCooldown(key, untilMs, reason);
    },
    async clearCooldown(key) {
      syncStore.clearCooldown(key);
    },
    async acquireConcurrencySlot(key, maxConcurrent, ttlMs, nowMs) {
      return syncStore.acquireConcurrencySlot(key, maxConcurrent, ttlMs, nowMs);
    },
    async releaseConcurrencySlot(key, token) {
      syncStore.releaseConcurrencySlot(key, token);
    },
    async getTrackedKeyCount() {
      return syncStore.getTrackedKeyCount();
    },
    async reset() {
      syncStore.reset();
    },
  };
}

/**
 * Reference atomic Lua script for multi-dimension fixed-window quota enforcement on
 * Redis-compatible / Valkey / Upstash backends. Checks all keys before incrementing any.
 *
 * KEYS: quota keys [k1, k2, ...]
 * ARGV: triplets per key [windowMs, limit, ...]
 * Returns: {1, primaryCount, primaryPttlMs, primaryLimit} or {0, failedIndex1Based, count, pttlMs}
 */
export const REDIS_ATOMIC_QUOTA_LUA = `
local n = #KEYS
for i = 1, n do
  local win = tonumber(ARGV[(i - 1) * 2 + 1])
  local limit = tonumber(ARGV[(i - 1) * 2 + 2])
  local cur = tonumber(redis.call('GET', KEYS[i]) or '0')
  if cur >= limit then
    local pttl = redis.call('PTTL', KEYS[i])
    if pttl == -1 then
      redis.call('PEXPIRE', KEYS[i], win)
      pttl = win
    elseif pttl < 1 then
      pttl = win
    end
    return {0, i, cur, pttl}
  end
end
local primaryCount = 0
local primaryPttl = 0
local primaryLimit = tonumber(ARGV[2])
for i = 1, n do
  local win = tonumber(ARGV[(i - 1) * 2 + 1])
  local count = redis.call('INCR', KEYS[i])
  if count == 1 then
    redis.call('PEXPIRE', KEYS[i], win)
  end
  if i == 1 then
    primaryCount = count
    primaryPttl = redis.call('PTTL', KEYS[i])
    if primaryPttl < 1 then primaryPttl = win end
  end
end
return {1, primaryCount, primaryPttl, primaryLimit}
`.trim();

/**
 * Reference atomic Lua script for expiring concurrency leases on Redis/Valkey/Upstash.
 *
 * KEYS[1]: sorted-set lease key
 * ARGV: [nowMs, maxConcurrent, ttlMs, token]
 * Returns: {1, activeCount} on acquire, or {0, activeCount} when at capacity.
 */
export const REDIS_ATOMIC_LEASE_LUA = `
local key = KEYS[1]
local nowMs = tonumber(ARGV[1])
local maxConcurrent = tonumber(ARGV[2])
local ttlMs = tonumber(ARGV[3])
local token = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, '-inf', nowMs)
local active = redis.call('ZCARD', key)
if active >= maxConcurrent then
  return {0, active}
end
redis.call('ZADD', key, nowMs + ttlMs, token)
redis.call('PEXPIRE', key, ttlMs + 5000)
return {1, active + 1}
`.trim();

