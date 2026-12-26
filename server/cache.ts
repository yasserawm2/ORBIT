export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface CacheStats {
  size: number;
  maxEntries: number;
  hits: number;
  misses: number;
  evictions: number;
  expiredPruned: number;
}

/**
 * Bounded in-memory TTL + LRU cache.
 * Uses JavaScript Map insertion order so recently read/written keys stay hot,
 * expired entries are purged opportunistically, and size never exceeds maxEntries.
 */
export class BoundedTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private readonly now: () => number;
  private hits = 0;
  private misses = 0;
  private evictions = 0;
  private expiredPruned = 0;

  constructor(options: { maxEntries: number; defaultTtlMs: number; now?: () => number }) {
    this.maxEntries = Math.max(1, Math.floor(options.maxEntries));
    this.defaultTtlMs = Math.max(1, Math.floor(options.defaultTtlMs));
    this.now = options.now ?? Date.now;
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      this.expiredPruned += 1;
      this.misses += 1;
      return undefined;
    }
    // Refresh recency order (LRU touch)
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key: string, value: T, ttlMs?: number): void {
    const effectiveTtl = ttlMs !== undefined ? Math.max(1, Math.floor(ttlMs)) : this.defaultTtlMs;
    const expiresAt = this.now() + effectiveTtl;

    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      this.pruneExpired();
      while (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey === undefined) break;
        this.store.delete(oldestKey);
        this.evictions += 1;
      }
    }

    this.store.set(key, { value, expiresAt });
  }

  has(key: string): boolean {
    const entry = this.store.get(key);
    if (!entry) return false;
    if (entry.expiresAt <= this.now()) {
      this.store.delete(key);
      this.expiredPruned += 1;
      return false;
    }
    return true;
  }

  delete(key: string): boolean {
    return this.store.delete(key);
  }

  pruneExpired(): number {
    const current = this.now();
    let removed = 0;
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt <= current) {
        this.store.delete(key);
        removed += 1;
      }
    }
    this.expiredPruned += removed;
    return removed;
  }

  clear(): void {
    this.store.clear();
  }

  get size(): number {
    return this.store.size;
  }

  stats(): CacheStats {
    return {
      size: this.store.size,
      maxEntries: this.maxEntries,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      expiredPruned: this.expiredPruned,
    };
  }
}

/**
 * Coalesces concurrent identical async calls into a single upstream request.
 * Automatically removes the entry as soon as the promise settles so failures
 * are never cached and memory stays bounded to active requests only.
 */
export class InFlightDeduplicator<T> {
  private readonly pending = new Map<string, Promise<T>>();

  async run(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key);
    if (existing) {
      return existing;
    }
    const promise = fn().finally(() => {
      if (this.pending.get(key) === promise) {
        this.pending.delete(key);
      }
    });
    this.pending.set(key, promise);
    return promise;
  }

  get size(): number {
    return this.pending.size;
  }

  has(key: string): boolean {
    return this.pending.has(key);
  }
}
