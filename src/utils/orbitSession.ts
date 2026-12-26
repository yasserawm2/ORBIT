export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type OrbitSessionMode = 'legacy' | 'isolated';
export type OrbitSessionSource = 'param' | 'tab' | 'visitor' | 'legacy' | 'new';

export interface OrbitSession {
  mode: OrbitSessionMode;
  sessionId: string;
  isNewSession: boolean;
  source: OrbitSessionSource;
}

export interface OrbitSessionKeys {
  lang: string;
  threads: string;
  activeThread: string;
  activeSection: string;
  idbOverflow: string;
  briefs: string;
  files: string;
  tasks: string;
  notes: string;
  activeBrief: string;
  onboarding: string;
  theme: string;
  appearance: string;
  idbThreadsKey: string;
}

export const VISITOR_SESSION_KEY = 'orbit_visitor_session_v1';
export const TAB_SESSION_OVERRIDE_KEY = 'orbit_tab_session_v1';
export const LEGACY_THREADS_KEY = 'orbit_threads_v1';

export const LEGACY_STORAGE_KEYS: OrbitSessionKeys = {
  lang: 'orbit_lang_v1',
  threads: 'orbit_conversations_v2',
  activeThread: 'orbit_active_thread_v2',
  activeSection: 'orbit_active_section_v2',
  idbOverflow: 'orbit_idb_overflow_v2',
  briefs: 'orbit_briefs_v1',
  files: 'orbit_files_v1',
  tasks: 'orbit_tasks_v1',
  notes: 'orbit_notes_v1',
  activeBrief: 'orbit_active_brief_v1',
  onboarding: 'orbit_onboarding_dismissed_v1',
  theme: 'orbit_theme_v1',
  appearance: 'orbit_appearance_v1',
  idbThreadsKey: 'conversations',
};

const LEGACY_PRESENCE_KEYS = [
  LEGACY_THREADS_KEY,
  LEGACY_STORAGE_KEYS.threads,
  LEGACY_STORAGE_KEYS.briefs,
  LEGACY_STORAGE_KEYS.files,
  LEGACY_STORAGE_KEYS.tasks,
  LEGACY_STORAGE_KEYS.notes,
];

const SESSION_ID_REGEX = /^sess-[a-zA-Z0-9-]{8,64}$/;
const FRESH_QUERY_PARAMS = ['fresh', 'new_session'];

export function createSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sess-${crypto.randomUUID()}`;
  }
  const randomPart = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `sess-${randomPart}`;
}

export function isValidSessionId(value: string | null | undefined): value is string {
  return typeof value === 'string' && SESSION_ID_REGEX.test(value.trim());
}

export function hasLegacyOrbitData(storage: StorageLike | null): boolean {
  if (!storage) return false;
  try {
    return LEGACY_PRESENCE_KEYS.some((key) => storage.getItem(key) !== null);
  } catch {
    return false;
  }
}

export function hasFreshSessionQueryParam(search: string): boolean {
  if (!search) return false;
  try {
    const params = new URLSearchParams(search);
    if (params.get('session')?.toLowerCase() === 'new') return true;
    return FRESH_QUERY_PARAMS.some((name) => {
      const val = params.get(name)?.toLowerCase();
      return val === '1' || val === 'true' || val === 'yes';
    });
  } catch {
    return false;
  }
}

export function stripFreshSessionParams(urlHref: string): string | null {
  try {
    const url = new URL(urlHref);
    let changed = false;
    if (url.searchParams.get('session')?.toLowerCase() === 'new') {
      url.searchParams.delete('session');
      changed = true;
    }
    for (const name of FRESH_QUERY_PARAMS) {
      if (url.searchParams.has(name)) {
        url.searchParams.delete(name);
        changed = true;
      }
    }
    return changed ? `${url.pathname}${url.search}${url.hash}` : null;
  } catch {
    return null;
  }
}

export interface ResolveSessionOptions {
  localStore: StorageLike | null;
  sessionStore: StorageLike | null;
  search?: string;
  idFactory?: () => string;
}

export function resolveOrbitSession(options: ResolveSessionOptions): OrbitSession {
  const { localStore, sessionStore, search = '', idFactory = createSessionId } = options;

  // 1. Explicit fresh-session link (?session=new or ?fresh=1 or ?new_session=1).
  // Pinned in tab sessionStorage so refreshing stays isolated while leaving any
  // existing owner/visitor localStorage data completely untouched.
  if (hasFreshSessionQueryParam(search)) {
    const sessionId = idFactory();
    try {
      sessionStore?.setItem(TAB_SESSION_OVERRIDE_KEY, sessionId);
    } catch {
      // Ignore restricted storage errors
    }
    return {
      mode: 'isolated',
      sessionId,
      isNewSession: true,
      source: 'param',
    };
  }

  // 2. Existing tab-scoped isolated session (e.g. after reloading a ?fresh=1 tab).
  try {
    const tabSessionId = sessionStore?.getItem(TAB_SESSION_OVERRIDE_KEY);
    if (isValidSessionId(tabSessionId)) {
      return {
        mode: 'isolated',
        sessionId: tabSessionId.trim(),
        isNewSession: false,
        source: 'tab',
      };
    }
  } catch {
    // Ignore restricted storage errors
  }

  // 3. Existing returning isolated visitor session in this browser profile.
  try {
    const visitorSessionId = localStore?.getItem(VISITOR_SESSION_KEY);
    if (isValidSessionId(visitorSessionId)) {
      return {
        mode: 'isolated',
        sessionId: visitorSessionId.trim(),
        isNewSession: false,
        source: 'visitor',
      };
    }
  } catch {
    // Ignore restricted storage errors
  }

  // 4. Returning owner/user with existing legacy ORBIT data in this browser.
  // Never delete, rename, or modify any existing legacy keys.
  if (hasLegacyOrbitData(localStore)) {
    return {
      mode: 'legacy',
      sessionId: 'legacy',
      isNewSession: false,
      source: 'legacy',
    };
  }

  // 5. Brand-new visitor opening ORBIT for the first time.
  // Allocate a unique isolated session namespace and start completely clean.
  const sessionId = idFactory();
  try {
    localStore?.setItem(VISITOR_SESSION_KEY, sessionId);
  } catch {
    // If localStorage is blocked, fall back to tab-scoped sessionStorage
    try {
      sessionStore?.setItem(TAB_SESSION_OVERRIDE_KEY, sessionId);
    } catch {
      // Ignore secondary storage errors
    }
  }

  return {
    mode: 'isolated',
    sessionId,
    isNewSession: true,
    source: 'new',
  };
}

export function getSessionKeys(session: OrbitSession): OrbitSessionKeys {
  if (session.mode === 'legacy') {
    return LEGACY_STORAGE_KEYS;
  }
  const prefix = `orbit_session::${session.sessionId}::`;
  return {
    lang: `${prefix}lang`,
    threads: `${prefix}conversations`,
    activeThread: `${prefix}active_thread`,
    activeSection: `${prefix}active_section`,
    idbOverflow: `${prefix}idb_overflow`,
    briefs: `${prefix}briefs`,
    files: `${prefix}files`,
    tasks: `${prefix}tasks`,
    notes: `${prefix}notes`,
    activeBrief: `${prefix}active_brief`,
    onboarding: `${prefix}onboarding_dismissed`,
    theme: `${prefix}theme`,
    appearance: `${prefix}appearance`,
    idbThreadsKey: `conversations::${session.sessionId}`,
  };
}

let cachedSession: OrbitSession | null = null;
let cachedKeys: OrbitSessionKeys | null = null;

function getBrowserLocalStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function getBrowserSessionStorage(): StorageLike | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

export function getActiveOrbitSession(): OrbitSession {
  if (cachedSession) return cachedSession;

  const search = typeof window !== 'undefined' ? window.location.search : '';
  const session = resolveOrbitSession({
    localStore: getBrowserLocalStorage(),
    sessionStore: getBrowserSessionStorage(),
    search,
  });

  if (session.source === 'param' && typeof window !== 'undefined') {
    const cleaned = stripFreshSessionParams(window.location.href);
    if (cleaned) {
      try {
        window.history.replaceState(window.history.state, '', cleaned);
      } catch {
        // Ignore history API restrictions
      }
    }
  }

  cachedSession = session;
  cachedKeys = getSessionKeys(session);
  return session;
}

export function getActiveOrbitKeys(): OrbitSessionKeys {
  if (cachedKeys) return cachedKeys;
  const session = getActiveOrbitSession();
  cachedKeys = getSessionKeys(session);
  return cachedKeys;
}

export function isFreshIsolatedSession(): boolean {
  return getActiveOrbitSession().mode === 'isolated';
}

export function clearSessionStorageEntries(
  session: OrbitSession,
  storage: StorageLike | null = getBrowserLocalStorage()
): void {
  if (!storage) return;
  const keys = getSessionKeys(session);
  const removable = [
    keys.threads,
    keys.activeThread,
    keys.activeSection,
    keys.idbOverflow,
    keys.briefs,
    keys.files,
    keys.tasks,
    keys.notes,
    keys.activeBrief,
    keys.onboarding,
  ];
  for (const key of removable) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage access errors
    }
  }
}
