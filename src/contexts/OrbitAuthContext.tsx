import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  clearPendingGoogleLink,
  completeGoogleRedirectSignIn,
  getPendingGoogleLinkEmail,
  subscribePendingGoogleLink,
} from '../firebase/auth';
import { isFirebaseConfigured } from '../firebase/config';
import {
  setLastCloudUid,
  subscribeToAuthTeardown,
  teardownFirestoreCacheSafely,
} from '../firebase/cacheIsolation';
import {
  DEFAULT_DISABLED_RUNTIME_CONFIG,
  fetchRuntimeConfig,
  type CloudSyncStatus,
  type RuntimeConfigResponse,
} from '../firebase/sync';
import { setOrbitAuthTokenProvider } from '../services/aiClient';

export interface OrbitAuthContextValue {
  authReady: boolean;
  firebaseConfigured: boolean;
  user: User | null;
  authStateVersion: number;
  pendingLinkEmail: string | null;
  clearPendingLink: () => void;
  refreshUserState: () => void;
  runtimeConfig: RuntimeConfigResponse;
  cloudSyncEnabledByUser: boolean;
  setCloudSyncEnabledByUser: (enabled: boolean) => void;
  syncStatus: CloudSyncStatus;
  refreshRuntimeConfig: () => Promise<RuntimeConfigResponse>;
}

const OrbitAuthContext = createContext<OrbitAuthContextValue>({
  authReady: true,
  firebaseConfigured: false,
  user: null,
  authStateVersion: 0,
  pendingLinkEmail: null,
  clearPendingLink: () => {},
  refreshUserState: () => {},
  runtimeConfig: DEFAULT_DISABLED_RUNTIME_CONFIG,
  cloudSyncEnabledByUser: false,
  setCloudSyncEnabledByUser: () => {},
  syncStatus: 'local_only',
  refreshRuntimeConfig: async () => DEFAULT_DISABLED_RUNTIME_CONFIG,
});

export function OrbitAuthProvider({ children }: { children: React.ReactNode }) {
  const firebaseConfigured = isFirebaseConfigured();
  const [authReady, setAuthReady] = useState(!firebaseConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [authStateVersion, setAuthStateVersion] = useState(0);
  const [pendingLinkEmail, setPendingLinkEmail] = useState<string | null>(() =>
    getPendingGoogleLinkEmail()
  );
  const [runtimeConfig, setRuntimeConfig] = useState<RuntimeConfigResponse>(
    DEFAULT_DISABLED_RUNTIME_CONFIG
  );
  // Cloud sync is strictly opt-in and OFF by default until rules are verified and deployed.
  const [cloudSyncEnabledByUser, setCloudSyncEnabledByUser] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const refreshRuntimeConfig = useCallback(async () => {
    const next = await fetchRuntimeConfig(runtimeConfig);
    setRuntimeConfig(next);
    return next;
  }, [runtimeConfig]);

  const refreshUserState = useCallback(() => {
    setAuthStateVersion((v) => v + 1);
  }, []);

  const clearPendingLink = useCallback(() => {
    clearPendingGoogleLink();
  }, []);

  useEffect(() => {
    return subscribePendingGoogleLink((email) => {
      setPendingLinkEmail(email);
    });
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let lastChecked = 0;

    const load = () => {
      const now = Date.now();
      if (now - lastChecked < 30_000) return;
      lastChecked = now;
      void fetchRuntimeConfig().then((cfg) => {
        if (active) setRuntimeConfig(cfg);
      });
    };

    load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // Only attach onAuthStateChanged if Firebase Web config is genuinely present.
  // Guest Mode never initializes Firebase when config is absent.
  useEffect(() => {
    if (!firebaseConfigured) {
      setAuthReady(true);
      setUser(null);
      return;
    }

    let unsub: (() => void) | undefined;
    let unsubBroadcast: (() => void) | undefined;
    let cancelled = false;
    void Promise.all([
      import('firebase/auth'),
      import('../firebase/client'),
    ])
      .then(([{ onAuthStateChanged }, { initOrbitFirebase, resetCachedFirebaseServicesRef, getInitializedOrbitFirebase }]) => {
        if (cancelled) return;
        const { auth } = initOrbitFirebase();
        void completeGoogleRedirectSignIn().catch(() => {});
        unsub = onAuthStateChanged(
          auth,
          (nextUser) => {
            if (nextUser) {
              setLastCloudUid(nextUser.uid);
            }
            setUser(nextUser);
            setAuthStateVersion((v) => v + 1);
            setAuthReady(true);
          },
          () => {
            setUser(null);
            setAuthReady(true);
          }
        );

        // Multi-tab isolation: when another tab signs out, switches accounts, or deletes
        // an account, immediately tear down this tab's Firestore handle and clear user state.
        unsubBroadcast = subscribeToAuthTeardown((msg) => {
          setCloudSyncEnabledByUser(false);
          clearPendingGoogleLink();
          setUser(null);
          const active = getInitializedOrbitFirebase();
          if (active) {
            void teardownFirestoreCacheSafely(active.db, msg.reason, undefined, {
              skipBroadcast: true,
            }).finally(() => {
              resetCachedFirebaseServicesRef();
            });
          }
        });
      })
      .catch((err: unknown) => {
        const rawCode =
          err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
            ? (err as { code: string }).code.toLowerCase()
            : '';
        const safeCode = /^auth\/[a-z0-9._-]+$/.test(rawCode) ? rawCode : 'init_failed';
        if (typeof console !== 'undefined' && typeof console.warn === 'function') {
          console.warn('[ORBIT Auth] Initialization skipped:', safeCode);
        }
        if (!cancelled) {
          setUser(null);
          setAuthReady(true);
        }
      });

    return () => {
      cancelled = true;
      unsub?.();
      unsubBroadcast?.();
    };
  }, [firebaseConfigured]);

  useEffect(() => {
    if (!user) {
      setOrbitAuthTokenProvider(null);
      return;
    }
    setOrbitAuthTokenProvider(() => user.getIdToken());
    return () => {
      setOrbitAuthTokenProvider(null);
    };
  }, [user]);

  let syncStatus: CloudSyncStatus = 'local_only';
  if (!firebaseConfigured) {
    syncStatus = 'config_missing';
  } else if (!isOnline) {
    syncStatus = user && cloudSyncEnabledByUser ? 'offline' : 'local_only';
  } else if (user && runtimeConfig.cloudSyncEnabled && cloudSyncEnabledByUser) {
    syncStatus = 'cloud_connected';
  } else {
    syncStatus = 'local_only';
  }

  return (
    <OrbitAuthContext.Provider
      value={{
        authReady,
        firebaseConfigured,
        user,
        authStateVersion,
        pendingLinkEmail,
        clearPendingLink,
        refreshUserState,
        runtimeConfig,
        cloudSyncEnabledByUser,
        setCloudSyncEnabledByUser,
        syncStatus,
        refreshRuntimeConfig,
      }}
    >
      {children}
    </OrbitAuthContext.Provider>
  );
}

export function useOrbitAuth(): OrbitAuthContextValue {
  return useContext(OrbitAuthContext);
}
