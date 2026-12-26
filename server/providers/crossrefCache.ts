import { BoundedTtlCache, InFlightDeduplicator } from '../cache.ts';
import { SERVER_CONFIG } from '../config.ts';
import type { CrossrefWorkMetadata, DoiVerificationStatus } from '../sourceValidation.ts';

export interface CrossrefCacheRecord {
  status: DoiVerificationStatus;
  meta?: CrossrefWorkMetadata;
}

export interface DoiRecoveryCacheRecord {
  meta?: CrossrefWorkMetadata;
}

/**
 * Bounded caches + in-flight request deduplicators for Crossref DOI verification
 * and missing-DOI recovery. Prevents unbounded memory growth and eliminates
 * duplicate concurrent Crossref HTTP calls for the same DOI or title.
 */
export const crossrefCache = new BoundedTtlCache<CrossrefCacheRecord>({
  maxEntries: SERVER_CONFIG.caches.crossrefMaxEntries,
  defaultTtlMs: SERVER_CONFIG.caches.crossrefHitTtlMs,
});

export const doiRecoveryCache = new BoundedTtlCache<DoiRecoveryCacheRecord>({
  maxEntries: SERVER_CONFIG.caches.doiRecoveryMaxEntries,
  defaultTtlMs: SERVER_CONFIG.caches.doiRecoveryTtlMs,
});

export const crossrefVerifyDedup = new InFlightDeduplicator<CrossrefCacheRecord>();
export const doiRecoveryDedup = new InFlightDeduplicator<DoiRecoveryCacheRecord | null>();

export const sourceRetrievalDedup = new InFlightDeduplicator<unknown>();
export const sourceRetrievalCache = new BoundedTtlCache<unknown>({
  maxEntries: SERVER_CONFIG.caches.sourceRetrievalMaxEntries,
  defaultTtlMs: SERVER_CONFIG.caches.sourceRetrievalTtlMs,
});
