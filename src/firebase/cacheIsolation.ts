import type { Firestore } from 'firebase/firestore';

export const AUTH_SYNC_CHANNEL_NAME = 'orbit_auth_sync';
export const LAST_CLOUD_UID_KEY = 'orbit_last_cloud_uid_v1';
export const PENDING_CACHE_WIPE_KEY = 'orbit_pending_cache_wipe_v1';

export type CacheMode = 'persistent-multi-tab' | 'memory-fallback';

export type TeardownReason = 'sign_out' | 'account_switch' | 'account_deletion';

export interface AuthSyncBroadcastMessage {
  type: 'ORBIT_AUTH_TEARDOWN';
  reason: TeardownReason;
  issuedAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getSafeLocalStorage(provided?: StorageLike | null): StorageLike | null {
  if (provided !== undefined) return provided;
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getLastCloudUid(storage?: StorageLike | null): string | null {
  const store = getSafeLocalStorage(storage);
  if (!store) return null;
  try {
    const val = store.getItem(LAST_CLOUD_UID_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setLastCloudUid(uid: string | null, storage?: StorageLike | null): void {
  const store = getSafeLocalStorage(storage);
  if (!store) return;
  try {
    if (uid && uid.trim()) {
      store.setItem(LAST_CLOUD_UID_KEY, uid.trim());
    } else {
      store.removeItem(LAST_CLOUD_UID_KEY);
    }
  } catch {
    // Ignore restricted storage errors
  }
}

export function isPendingCacheWipeSet(storage?: StorageLike | null): boolean {
  const store = getSafeLocalStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(PENDING_CACHE_WIPE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setPendingCacheWipe(pending: boolean, storage?: StorageLike | null): void {
  const store = getSafeLocalStorage(storage);
  if (!store) return;
  try {
    if (pending) {
      store.setItem(PENDING_CACHE_WIPE_KEY, 'true');
    } else {
      store.removeItem(PENDING_CACHE_WIPE_KEY);
    }
  } catch {
    // Ignore restricted storage errors
  }
}

/**
 * Decides whether Firestore may safely initialize persistent multi-tab IndexedDB cache
 * or must fall back to memoryLocalCache() to prevent cross-user cache leakage.
 */
export function selectFirestoreCacheMode(options: {
  hasIndexedDb: boolean;
  pendingCacheWipe: boolean;
  lastCloudUid: string | null;
  activeUid: string | null;
}): { mode: CacheMode; reason: string } {
  if (!options.hasIndexedDb) {
    return { mode: 'memory-fallback', reason: 'indexeddb_unavailable' };
  }
  if (options.pendingCacheWipe) {
    return { mode: 'memory-fallback', reason: 'pending_cache_wipe' };
  }
  if (
    options.lastCloudUid &&
    options.activeUid &&
    options.lastCloudUid !== options.activeUid
  ) {
    return { mode: 'memory-fallback', reason: 'uid_mismatch' };
  }
  if (options.lastCloudUid && !options.activeUid) {
    return { mode: 'memory-fallback', reason: 'signed_out_with_prior_uid' };
  }
  return { mode: 'persistent-multi-tab', reason: 'safe_match' };
}

export function broadcastAuthTeardown(reason: TeardownReason): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
    const payload: AuthSyncBroadcastMessage = {
      type: 'ORBIT_AUTH_TEARDOWN',
      reason,
      issuedAt: Date.now(),
    };
    channel.postMessage(payload);
    channel.close();
  } catch {
    // BroadcastChannel unsupported or blocked
  }
}

export function subscribeToAuthTeardown(
  onTeardown: (msg: AuthSyncBroadcastMessage) => void
): () => void {
  if (typeof BroadcastChannel === 'undefined') {
    return () => {};
  }
  try {
    const channel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
    const listener = (event: MessageEvent<unknown>) => {
      const data = event.data as Partial<AuthSyncBroadcastMessage> | null;
      if (data && data.type === 'ORBIT_AUTH_TEARDOWN' && typeof data.reason === 'string') {
        onTeardown(data as AuthSyncBroadcastMessage);
      }
    };
    channel.addEventListener('message', listener);
    return () => {
      channel.removeEventListener('message', listener);
      channel.close();
    };
  } catch {
    return () => {};
  }
}

export interface CacheTeardownResult {
  cleared: boolean;
  requiresMemoryFallback: boolean;
  errorCode?: string;
}

/**
 * Safely shuts down an active Firestore client and attempts to wipe its IndexedDB cache.
 * If another frozen/open tab blocks clearing (failed-precondition), sets a persistent
 * wipe flag so subsequent boots strictly fall back to memoryLocalCache().
 */
export async function teardownFirestoreCacheSafely(
  db: Firestore,
  reason: TeardownReason,
  storage?: StorageLike | null,
  options?: { skipBroadcast?: boolean }
): Promise<CacheTeardownResult> {
  if (!options?.skipBroadcast) {
    broadcastAuthTeardown(reason);
  }
  setLastCloudUid(null, storage);
  setPendingCacheWipe(true, storage);

  const { clearIndexedDbPersistence, disableNetwork, terminate } = await import(
    'firebase/firestore'
  );

  try {
    await disableNetwork(db);
  } catch {
    // Network may already be disabled or instance terminating
  }

  try {
    await terminate(db);
  } catch {
    // Continue to cache wipe attempt even if already terminated
  }

  try {
    await clearIndexedDbPersistence(db);
    setPendingCacheWipe(false, storage);
    return { cleared: true, requiresMemoryFallback: false };
  } catch (error: unknown) {
    const code =
      error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : 'clear_failed';
    // Keep PENDING_CACHE_WIPE_KEY = 'true' so the next boot uses memoryLocalCache()
    return {
      cleared: false,
      requiresMemoryFallback: true,
      errorCode: code,
    };
  }
}
