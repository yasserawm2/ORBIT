import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearSessionStorageEntries,
  getSessionKeys,
  hasLegacyOrbitData,
  LEGACY_STORAGE_KEYS,
  LEGACY_THREADS_KEY,
  resolveOrbitSession,
  stripFreshSessionParams,
  TAB_SESSION_OVERRIDE_KEY,
  VISITOR_SESSION_KEY,
  type StorageLike,
} from '../src/utils/orbitSession.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump(): Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test('new visitor with empty browser storage initializes a fresh isolated session', () => {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();
  const session = resolveOrbitSession({
    localStore,
    sessionStore,
    idFactory: () => 'sess-11111111-1111-4111-8111-111111111111',
  });

  assert.equal(session.mode, 'isolated');
  assert.equal(session.isNewSession, true);
  assert.equal(session.source, 'new');
  assert.equal(session.sessionId, 'sess-11111111-1111-4111-8111-111111111111');
  assert.equal(localStore.getItem(VISITOR_SESSION_KEY), session.sessionId);

  const keys = getSessionKeys(session);
  assert.notEqual(keys.threads, LEGACY_STORAGE_KEYS.threads);
  assert.notEqual(keys.files, LEGACY_STORAGE_KEYS.files);
  assert.notEqual(keys.notes, LEGACY_STORAGE_KEYS.notes);
  assert.notEqual(keys.tasks, LEGACY_STORAGE_KEYS.tasks);
  assert.notEqual(keys.briefs, LEGACY_STORAGE_KEYS.briefs);
  assert.notEqual(keys.activeBrief, LEGACY_STORAGE_KEYS.activeBrief);
  assert.notEqual(keys.idbThreadsKey, LEGACY_STORAGE_KEYS.idbThreadsKey);
  assert.equal(hasLegacyOrbitData(localStore), false);
});

test('returning isolated visitor keeps their own session across reloads', () => {
  const localStore = createMemoryStorage();
  const sessionStore = createMemoryStorage();

  const first = resolveOrbitSession({
    localStore,
    sessionStore,
    idFactory: () => 'sess-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  });
  const firstKeys = getSessionKeys(first);
  localStore.setItem(firstKeys.notes, JSON.stringify([{ id: 'n1', title: 'Visitor A note' }]));

  const reloaded = resolveOrbitSession({
    localStore,
    sessionStore,
    idFactory: () => 'sess-should-not-be-used',
  });
  assert.equal(reloaded.mode, 'isolated');
  assert.equal(reloaded.isNewSession, false);
  assert.equal(reloaded.source, 'visitor');
  assert.equal(reloaded.sessionId, first.sessionId);
  assert.equal(
    localStore.getItem(getSessionKeys(reloaded).notes),
    JSON.stringify([{ id: 'n1', title: 'Visitor A note' }])
  );
});

test('two separate browser profiles remain strictly isolated from each other', () => {
  const visitorALocal = createMemoryStorage();
  const visitorASession = createMemoryStorage();
  const visitorBLocal = createMemoryStorage();
  const visitorBSession = createMemoryStorage();

  const sessionA = resolveOrbitSession({
    localStore: visitorALocal,
    sessionStore: visitorASession,
    idFactory: () => 'sess-aaaa1111-1111-4111-8111-111111111111',
  });
  const sessionB = resolveOrbitSession({
    localStore: visitorBLocal,
    sessionStore: visitorBSession,
    idFactory: () => 'sess-bbbb2222-2222-4222-8222-222222222222',
  });

  const keysA = getSessionKeys(sessionA);
  const keysB = getSessionKeys(sessionB);

  visitorALocal.setItem(keysA.threads, JSON.stringify([{ id: 'tA', title: 'Secret Chat A' }]));
  visitorALocal.setItem(keysA.files, JSON.stringify([{ id: 'fA', name: 'private-a.txt' }]));
  visitorALocal.setItem(keysA.tasks, JSON.stringify([{ id: 'taskA', title: 'Task A' }]));
  visitorALocal.setItem(keysA.notes, JSON.stringify([{ id: 'noteA', title: 'Note A' }]));

  assert.notEqual(sessionA.sessionId, sessionB.sessionId);
  assert.notEqual(keysA.threads, keysB.threads);
  assert.notEqual(keysA.idbThreadsKey, keysB.idbThreadsKey);
  assert.equal(visitorBLocal.getItem(keysB.threads), null);
  assert.equal(visitorBLocal.getItem(keysB.files), null);
  assert.equal(visitorBLocal.getItem(keysB.tasks), null);
  assert.equal(visitorBLocal.getItem(keysB.notes), null);
  assert.equal(visitorBLocal.getItem(keysA.threads), null);
});

test('owner browser with existing legacy workspace keeps all existing data untouched', () => {
  const ownerSnapshot = {
    [LEGACY_STORAGE_KEYS.threads]: JSON.stringify([{ id: 'owner-1', title: 'Owner Chat' }]),
    [LEGACY_STORAGE_KEYS.files]: JSON.stringify([{ id: 'file-1', name: 'owner-report.txt' }]),
    [LEGACY_STORAGE_KEYS.tasks]: JSON.stringify([{ id: 'task-1', title: 'Owner Task' }]),
    [LEGACY_STORAGE_KEYS.notes]: JSON.stringify([{ id: 'note-1', title: 'Owner Note' }]),
    [LEGACY_STORAGE_KEYS.briefs]: JSON.stringify([{ id: 'brief-1', query: 'Owner Research' }]),
    [LEGACY_THREADS_KEY]: JSON.stringify([{ id: 'legacy-1', title: 'Older Chat' }]),
  };
  const localStore = createMemoryStorage(ownerSnapshot);
  const sessionStore = createMemoryStorage();

  const session = resolveOrbitSession({ localStore, sessionStore });
  assert.equal(session.mode, 'legacy');
  assert.equal(session.isNewSession, false);
  assert.equal(session.source, 'legacy');
  assert.deepEqual(getSessionKeys(session), LEGACY_STORAGE_KEYS);
  assert.deepEqual(localStore.dump(), ownerSnapshot);
});

test('?fresh=1 creates a tab-isolated fresh session without modifying owner legacy data', () => {
  const ownerSnapshot = {
    [LEGACY_STORAGE_KEYS.threads]: JSON.stringify([{ id: 'owner-1', title: 'Owner Chat' }]),
    [LEGACY_STORAGE_KEYS.files]: JSON.stringify([{ id: 'file-1', name: 'owner-report.txt' }]),
  };
  const localStore = createMemoryStorage(ownerSnapshot);
  const tabSessionStore = createMemoryStorage();

  const fresh = resolveOrbitSession({
    localStore,
    sessionStore: tabSessionStore,
    search: '?fresh=1',
    idFactory: () => 'sess-cccc3333-3333-4333-8333-333333333333',
  });

  assert.equal(fresh.mode, 'isolated');
  assert.equal(fresh.isNewSession, true);
  assert.equal(fresh.source, 'param');
  assert.equal(tabSessionStore.getItem(TAB_SESSION_OVERRIDE_KEY), fresh.sessionId);

  // Legacy owner keys remain completely unchanged
  assert.equal(localStore.getItem(LEGACY_STORAGE_KEYS.threads), ownerSnapshot[LEGACY_STORAGE_KEYS.threads]);
  assert.equal(localStore.getItem(LEGACY_STORAGE_KEYS.files), ownerSnapshot[LEGACY_STORAGE_KEYS.files]);
  assert.equal(localStore.getItem(VISITOR_SESSION_KEY), null);

  // Reloading the tab stays in the isolated tab session
  const reloadedTab = resolveOrbitSession({
    localStore,
    sessionStore: tabSessionStore,
    search: '',
  });
  assert.equal(reloadedTab.mode, 'isolated');
  assert.equal(reloadedTab.source, 'tab');
  assert.equal(reloadedTab.isNewSession, false);
  assert.equal(reloadedTab.sessionId, fresh.sessionId);

  assert.equal(
    stripFreshSessionParams('https://example.com/?fresh=1&keep=yes#top'),
    '/?keep=yes#top'
  );
  assert.equal(
    stripFreshSessionParams('https://example.com/?session=new'),
    '/'
  );
});

test('clearSessionStorageEntries clears only the target isolated session keys', () => {
  const localStore = createMemoryStorage({
    [LEGACY_STORAGE_KEYS.threads]: 'owner-threads',
    [LEGACY_STORAGE_KEYS.files]: 'owner-files',
  });
  const sessionA = {
    mode: 'isolated' as const,
    sessionId: 'sess-aaaa1111-1111-4111-8111-111111111111',
    isNewSession: false,
    source: 'visitor' as const,
  };
  const sessionB = {
    mode: 'isolated' as const,
    sessionId: 'sess-bbbb2222-2222-4222-8222-222222222222',
    isNewSession: false,
    source: 'visitor' as const,
  };
  const keysA = getSessionKeys(sessionA);
  const keysB = getSessionKeys(sessionB);

  localStore.setItem(keysA.threads, 'a-threads');
  localStore.setItem(keysA.files, 'a-files');
  localStore.setItem(keysB.threads, 'b-threads');

  clearSessionStorageEntries(sessionA, localStore);

  assert.equal(localStore.getItem(keysA.threads), null);
  assert.equal(localStore.getItem(keysA.files), null);
  assert.equal(localStore.getItem(keysB.threads), 'b-threads');
  assert.equal(localStore.getItem(LEGACY_STORAGE_KEYS.threads), 'owner-threads');
  assert.equal(localStore.getItem(LEGACY_STORAGE_KEYS.files), 'owner-files');
});
