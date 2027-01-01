import { ChatMessage, ChatThread } from '../types/orbit';
import {
  getActiveOrbitKeys,
  getActiveOrbitSession,
  LEGACY_THREADS_KEY,
} from './orbitSession';

const IDB_NAME = 'orbit_persistent_db';
const IDB_VERSION = 1;
const IDB_STORE = 'kv';

export function createUniqueId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function sanitizeMessages(rawMessages: unknown): ChatMessage[] {
  if (!Array.isArray(rawMessages)) return [];
  const seen = new Set<string>();
  const cleaned: ChatMessage[] = [];

  for (const item of rawMessages) {
    if (typeof item !== 'object' || item === null) continue;
    const msg = item as Partial<ChatMessage>;
    if (msg.role !== 'user' && msg.role !== 'assistant') continue;
    if (typeof msg.content !== 'string') continue;

    let id = typeof msg.id === 'string' && msg.id.trim() ? msg.id : createUniqueId('msg');
    if (seen.has(id)) {
      id = createUniqueId('msg');
    }
    seen.add(id);

    cleaned.push({
      id,
      role: msg.role,
      mode:
        msg.mode === 'research' || msg.mode === 'analyze' || msg.mode === 'plan'
          ? msg.mode
          : 'general',
      content: msg.content,
      createdAt:
        typeof msg.createdAt === 'string' && msg.createdAt
          ? msg.createdAt
          : new Date().toISOString(),
      attachedFileName:
        typeof msg.attachedFileName === 'string' ? msg.attachedFileName : undefined,
      suggestions: Array.isArray(msg.suggestions)
        ? msg.suggestions.filter((s): s is string => typeof s === 'string')
        : undefined,
      savedToNotes: typeof msg.savedToNotes === 'boolean' ? msg.savedToNotes : undefined,
      // Never leave a message stuck in streaming state after reload or browser restart
      isStreaming: false,
      isError: typeof msg.isError === 'boolean' ? msg.isError : undefined,
      source: msg.source === 'gemini' || msg.source === 'demo' ? msg.source : undefined,
      fallbackNotice:
        typeof msg.fallbackNotice === 'string' && msg.fallbackNotice.trim()
          ? msg.fallbackNotice
          : undefined,
    });
  }

  return cleaned;
}

export function sanitizeThreads(raw: unknown): ChatThread[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: ChatThread[] = [];

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const th = item as Partial<ChatThread>;
    let id = typeof th.id === 'string' && th.id.trim() ? th.id : createUniqueId('thread');
    if (seen.has(id)) {
      id = createUniqueId('thread');
    }
    seen.add(id);

    cleaned.push({
      id,
      title: typeof th.title === 'string' && th.title.trim() ? th.title.trim() : 'New Chat',
      updatedAt:
        typeof th.updatedAt === 'string' && th.updatedAt
          ? th.updatedAt
          : new Date().toISOString(),
      pinned: Boolean(th.pinned),
      messages: sanitizeMessages(th.messages),
    });
  }

  return cleaned;
}

export function sortThreadsForDisplay(threads: ChatThread[]): ChatThread[] {
  return [...threads].sort((a, b) => {
    const timeDiff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;
    return 0;
  });
}

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

function openOrbitDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (cachedDbPromise) return cachedDbPromise;

  cachedDbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        db.onclose = () => {
          cachedDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = () => {
        cachedDbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        cachedDbPromise = null;
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });
  return cachedDbPromise;
}

export function writeThreadsToIndexedDb(threads: ChatThread[]): void {
  const { idbThreadsKey } = getActiveOrbitKeys();
  void openOrbitDb().then((db) => {
    if (!db) return;
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(threads, idbThreadsKey);
      tx.onerror = () => {
        // Keep cached connection healthy unless DB closed itself
      };
    } catch {
      cachedDbPromise = null;
    }
  });
}

export function readThreadsFromIndexedDb(): Promise<ChatThread[] | null> {
  const { idbThreadsKey } = getActiveOrbitKeys();
  return openOrbitDb().then((db) => {
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(idbThreadsKey);
        req.onsuccess = () => {
          const result = req.result;
          if (Array.isArray(result)) {
            resolve(sanitizeThreads(result));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => {
          resolve(null);
        };
      } catch {
        cachedDbPromise = null;
        resolve(null);
      }
    });
  });
}

let scheduledPersistTimer: number | null = null;
let scheduledPersistThreads: ChatThread[] | null = null;

export function schedulePersistThreads(
  threads: ChatThread[],
  delayMs = 450,
  onResult?: (ok: boolean) => void
): void {
  scheduledPersistThreads = threads;
  if (typeof window === 'undefined') {
    const ok = persistThreadsSync(threads);
    scheduledPersistThreads = null;
    onResult?.(ok);
    return;
  }
  if (scheduledPersistTimer !== null) return;
  scheduledPersistTimer = window.setTimeout(() => {
    scheduledPersistTimer = null;
    const latest = scheduledPersistThreads;
    scheduledPersistThreads = null;
    if (latest) {
      const ok = persistThreadsSync(latest);
      onResult?.(ok);
    }
  }, delayMs);
}

export function flushScheduledThreadsPersist(fallback?: ChatThread[]): boolean {
  if (scheduledPersistTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(scheduledPersistTimer);
    scheduledPersistTimer = null;
  }
  const target = scheduledPersistThreads ?? fallback ?? null;
  scheduledPersistThreads = null;
  if (!target) return true;
  return persistThreadsSync(target);
}

export function readThreadsSync(fallback: () => ChatThread[]): {
  threads: ChatThread[];
  hadPersistedData: boolean;
} {
  const session = getActiveOrbitSession();
  const keys = getActiveOrbitKeys();

  try {
    const rawV2 = localStorage.getItem(keys.threads);
    if (rawV2 !== null) {
      const parsed = JSON.parse(rawV2);
      const valid = sanitizeThreads(parsed);
      return { threads: sortThreadsForDisplay(valid), hadPersistedData: true };
    }

    // One-time seamless migration strictly for legacy owner sessions — never for isolated visitors
    if (session.mode === 'legacy') {
      const rawLegacy = localStorage.getItem(LEGACY_THREADS_KEY);
      if (rawLegacy !== null) {
        const parsed = JSON.parse(rawLegacy);
        const valid = sanitizeThreads(parsed);
        if (valid.length > 0) {
          const sorted = sortThreadsForDisplay(valid);
          persistThreadsSync(sorted);
          return { threads: sorted, hadPersistedData: true };
        }
      }
    }
  } catch {
    // Fall through to initial state
  }

  const initial = session.mode === 'isolated' ? [] : sortThreadsForDisplay(fallback());
  persistThreadsSync(initial);
  return { threads: initial, hadPersistedData: false };
}

export function isIdbOverflowFlagSet(): boolean {
  try {
    return localStorage.getItem(getActiveOrbitKeys().idbOverflow) === 'true';
  } catch {
    return false;
  }
}

export function persistThreadsSync(threads: ChatThread[]): boolean {
  const keys = getActiveOrbitKeys();
  const serializable = threads.map((th) => ({
    ...th,
    messages: th.messages.map((m) =>
      m.isStreaming ? { ...m, isStreaming: false } : m
    ),
  }));
  try {
    localStorage.setItem(keys.threads, JSON.stringify(serializable));
    localStorage.removeItem(keys.idbOverflow);
    writeThreadsToIndexedDb(serializable);
    return true;
  } catch {
    // If localStorage hits quota, IndexedDB still persists the full dataset
    try {
      localStorage.setItem(keys.idbOverflow, 'true');
    } catch {
      // Ignore secondary storage error
    }
    writeThreadsToIndexedDb(serializable);
    return false;
  }
}

export function readActiveThreadIdSync(): string | null {
  try {
    const value = localStorage.getItem(getActiveOrbitKeys().activeThread);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export function persistActiveThreadIdSync(id: string | null): void {
  const key = getActiveOrbitKeys().activeThread;
  try {
    if (id) {
      localStorage.setItem(key, id);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors
  }
}

export function readActiveSectionSync(): string | null {
  try {
    const value = localStorage.getItem(getActiveOrbitKeys().activeSection);
    return value && value.trim() ? value : null;
  } catch {
    return null;
  }
}

export function persistActiveSectionSync(section: string): void {
  try {
    localStorage.setItem(getActiveOrbitKeys().activeSection, section);
  } catch {
    // Ignore storage errors
  }
}
