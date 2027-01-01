import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { browserLocalPersistence, getAuth, setPersistence, type Auth } from 'firebase/auth';
import {
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import {
  getLastCloudUid,
  isPendingCacheWipeSet,
  selectFirestoreCacheMode,
  type CacheMode,
} from './cacheIsolation';
import {
  ORBIT_FIRESTORE_DATABASE_ID,
  validateFirebaseConfig,
  type OrbitFirebaseConfig,
} from './config';

export interface OrbitFirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  cacheMode: CacheMode;
  cacheReason: string;
  ownerUid: string | null;
}

let cachedServices: OrbitFirebaseServices | null = null;

function hasIndexedDbSupport(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

/**
 * Lazy singleton initializer for ORBIT's modular Firebase client SDK.
 * Never called during Guest Mode boot; initializes Email/Password Auth and
 * Firestore (default) with persistent multi-tab cache and memoryLocalCache() fallback.
 */
export function initOrbitFirebase(options?: {
  activeUid?: string | null;
  configOverrides?: Partial<OrbitFirebaseConfig>;
}): OrbitFirebaseServices {
  if (cachedServices) {
    if (
      options?.activeUid &&
      cachedServices.ownerUid &&
      cachedServices.ownerUid !== options.activeUid
    ) {
      throw new Error(
        'Cannot reuse initialized Firestore cache for a different user account. Tear down cache first.'
      );
    }
    return cachedServices;
  }

  const validation = validateFirebaseConfig(options?.configOverrides);
  if (!validation.configured) {
    if (validation.invalidFields.includes('apiKey')) {
      throw new Error(
        'Firebase apiKey format is invalid (expected raw Web API key string, not a config snippet).'
      );
    }
    throw new Error(
      `Firebase is not fully configured. Missing fields: ${validation.missingFields.join(', ')}.`
    );
  }

  const existingApps = getApps();
  const app = existingApps.length > 0 ? existingApps[0] : initializeApp(validation.config);

  const auth = getAuth(app);
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Ignore storage persistence restrictions in sandboxed/private contexts
  });

  const decision = selectFirestoreCacheMode({
    hasIndexedDb: hasIndexedDbSupport(),
    pendingCacheWipe: isPendingCacheWipeSet(),
    lastCloudUid: getLastCloudUid(),
    activeUid: options?.activeUid ?? auth.currentUser?.uid ?? null,
  });

  let db: Firestore;
  let actualMode: CacheMode = decision.mode;
  let actualReason = decision.reason;

  if (decision.mode === 'persistent-multi-tab') {
    try {
      db = initializeFirestore(
        app,
        {
          localCache: persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
        },
        ORBIT_FIRESTORE_DATABASE_ID
      );
    } catch {
      actualMode = 'memory-fallback';
      actualReason = 'persistent_init_failed';
      db = initializeFirestore(
        app,
        { localCache: memoryLocalCache() },
        ORBIT_FIRESTORE_DATABASE_ID
      );
    }
  } else {
    db = initializeFirestore(
      app,
      { localCache: memoryLocalCache() },
      ORBIT_FIRESTORE_DATABASE_ID
    );
  }

  const resolvedUid = options?.activeUid ?? auth.currentUser?.uid ?? null;
  cachedServices = {
    app,
    auth,
    db,
    cacheMode: actualMode,
    cacheReason: actualReason,
    ownerUid: resolvedUid,
  };

  return cachedServices;
}

export function getInitializedOrbitFirebase(): OrbitFirebaseServices | null {
  return cachedServices;
}

export function resetCachedFirebaseServicesRef(): void {
  cachedServices = null;
}
