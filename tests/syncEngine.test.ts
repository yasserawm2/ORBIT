import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateSyncGate,
  OrbitSyncEngine,
  type SyncEnvelope,
  type SyncTransport,
} from '../src/firebase/syncEngine.ts';

function makeTransport(overrides?: Partial<SyncTransport>): {
  transport: SyncTransport;
  pushed: SyncEnvelope[];
  emitRemote: (collection: string, docs: SyncEnvelope[]) => void;
  unsubCount: number;
} {
  const pushed: SyncEnvelope[] = [];
  const listeners = new Map<string, (docs: SyncEnvelope[]) => void>();
  const state = { unsubCount: 0 };

  const transport: SyncTransport = {
    async getDeletionState() {
      return 'active';
    },
    async pushUpsert(doc) {
      pushed.push(doc);
    },
    async pullSince({ limit }) {
      assert.ok(limit <= 100);
      return [];
    },
    subscribeCollection({ collection, onDocs }) {
      listeners.set(collection, onDocs);
      return () => {
        state.unsubCount += 1;
        listeners.delete(collection);
      };
    },
    ...overrides,
  };

  return {
    transport,
    pushed,
    emitRemote(collection, docs) {
      listeners.get(collection)?.(docs);
    },
    get unsubCount() {
      return state.unsubCount;
    },
  };
}

const enabledRuntime = {
  cloudSyncEnabled: true,
  authEnabled: true,
  messageEn: '',
  messageAr: '',
  revision: '2',
};

const disabledRuntime = {
  ...enabledRuntime,
  cloudSyncEnabled: false,
};

test('evaluateSyncGate keeps sync disabled when unconfigured, runtime switch off, opted out, offline, or locked', () => {
  assert.equal(
    evaluateSyncGate({
      firebaseConfigured: false,
      runtimeConfig: enabledRuntime,
      userOptIn: true,
      activeUid: 'u1',
      online: true,
      accountDeletionState: 'active',
    }).status,
    'config_missing'
  );
  assert.equal(
    evaluateSyncGate({
      firebaseConfigured: true,
      runtimeConfig: disabledRuntime,
      userOptIn: true,
      activeUid: 'u1',
      online: true,
      accountDeletionState: 'active',
    }).allowed,
    false
  );
  assert.equal(
    evaluateSyncGate({
      firebaseConfigured: true,
      runtimeConfig: enabledRuntime,
      userOptIn: true,
      activeUid: 'u1',
      online: true,
      accountDeletionState: 'deleting',
    }).status,
    'permission_denied'
  );
  assert.equal(
    evaluateSyncGate({
      firebaseConfigured: true,
      runtimeConfig: enabledRuntime,
      userOptIn: true,
      activeUid: 'u1',
      online: false,
      accountDeletionState: 'active',
    }).status,
    'offline'
  );
  assert.equal(
    evaluateSyncGate({
      firebaseConfigured: true,
      runtimeConfig: enabledRuntime,
      userOptIn: true,
      activeUid: 'u1',
      online: true,
      accountDeletionState: 'active',
    }).allowed,
    true
  );
});

test('OrbitSyncEngine blocks File Analysis and cross-account writes strictly', async () => {
  const mock = makeTransport();
  const engine = new OrbitSyncEngine({ transport: mock.transport });
  await engine.configure({
    firebaseConfigured: true,
    runtimeConfig: enabledRuntime,
    userOptIn: true,
    activeUid: 'user_a',
    online: true,
    accountDeletionState: 'active',
  });

  const fileRes = await engine.enqueueWrite({
    collection: 'fileSummaries' as unknown as SyncEnvelope['collection'],
    docId: 'f1',
    ownerId: 'user_a',
    clientUpdatedAt: 100,
    payload: { name: 'secret.pdf' },
  });
  assert.equal(fileRes.queued, false);
  assert.equal(fileRes.reason, 'collection_forbidden');

  const crossRes = await engine.enqueueWrite({
    collection: 'notes',
    docId: 'n1',
    ownerId: 'user_b',
    clientUpdatedAt: 100,
    payload: { title: 'x' },
  });
  assert.equal(crossRes.queued, false);
  assert.equal(crossRes.reason, 'owner_mismatch');
  assert.equal(mock.pushed.length, 0);
  engine.stopAndClear();
});

test('OrbitSyncEngine coalesces offline pending writes and flushes on reconnect', async () => {
  const mock = makeTransport();
  const engine = new OrbitSyncEngine({ transport: mock.transport });

  await engine.configure({
    firebaseConfigured: true,
    runtimeConfig: enabledRuntime,
    userOptIn: true,
    activeUid: 'user_a',
    online: false,
    accountDeletionState: 'active',
  });

  await engine.enqueueWrite({
    collection: 'notes',
    docId: 'n1',
    ownerId: 'user_a',
    clientUpdatedAt: 100,
    payload: { title: 'v1' },
  });
  await engine.enqueueWrite({
    collection: 'notes',
    docId: 'n1',
    ownerId: 'user_a',
    clientUpdatedAt: 200,
    payload: { title: 'v2' },
  });

  assert.equal(engine.getState().pendingCount, 1);
  assert.equal(mock.pushed.length, 0);

  await engine.configure({
    firebaseConfigured: true,
    runtimeConfig: enabledRuntime,
    userOptIn: true,
    activeUid: 'user_a',
    online: true,
    accountDeletionState: 'active',
  });

  assert.equal(mock.pushed.length, 1);
  assert.equal(mock.pushed[0].payload.title, 'v2');
  assert.equal(engine.getState().pendingCount, 0);
  assert.equal(engine.getState().status, 'cloud_connected');
  engine.stopAndClear();
});

test('OrbitSyncEngine deduplicates inbound docs and creates Local Copy on divergent note edits', async () => {
  const mock = makeTransport();
  const resolutions: Array<{ strategy: string; copyTitle?: string }> = [];
  const engine = new OrbitSyncEngine({
    transport: mock.transport,
    language: 'ar',
    createConflictId: () => 'note_copy_1',
    onRemoteNote: (res) => {
      resolutions.push({ strategy: res.strategy, copyTitle: res.conflictCopy?.title });
    },
  });

  engine.registerLocalNoteDraft(
    {
      id: 'n1',
      title: 'خطة المشروع',
      content: 'تعديل محلي',
      category: 'general',
      updatedAt: '2026-01-01T00:02:00.000Z',
      clientUpdatedAt: 200,
    },
    100
  );

  await engine.configure({
    firebaseConfigured: true,
    runtimeConfig: enabledRuntime,
    userOptIn: true,
    activeUid: 'user_a',
    online: true,
    accountDeletionState: 'active',
  });

  const remoteDoc: SyncEnvelope = {
    collection: 'notes',
    docId: 'n1',
    ownerId: 'user_a',
    clientUpdatedAt: 300,
    payload: { title: 'خطة المشروع', content: 'تعديل بعيد', category: 'general' },
  };
  mock.emitRemote('notes', [remoteDoc, remoteDoc]); // Duplicate delivery

  assert.equal(resolutions.length, 1);
  assert.equal(resolutions[0].strategy, 'conflict_copy_created');
  assert.ok(resolutions[0].copyTitle?.endsWith('(نسخة محلية)'));
  engine.stopAndClear();
});

test('OrbitSyncEngine halts on non-active deletion lock and clears queue on account switch', async () => {
  const mock = makeTransport({
    async getDeletionState() {
      return 'deleting';
    },
  });
  const engine = new OrbitSyncEngine({ transport: mock.transport });
  const res = await engine.configure({
    firebaseConfigured: true,
    runtimeConfig: enabledRuntime,
    userOptIn: true,
    activeUid: 'user_a',
    online: true,
    accountDeletionState: 'active',
  });
  assert.equal(res.status, 'permission_denied');
  assert.equal(mock.unsubCount, 0);

  const mock2 = makeTransport();
  const engine2 = new OrbitSyncEngine({ transport: mock2.transport });
  await engine2.configure({
    firebaseConfigured: true,
    runtimeConfig: enabledRuntime,
    userOptIn: true,
    activeUid: 'user_a',
    online: false,
    accountDeletionState: 'active',
  });
  await engine2.enqueueWrite({
    collection: 'tasks',
    docId: 't1',
    ownerId: 'user_a',
    clientUpdatedAt: 100,
    payload: { title: 'private task' },
  });
  assert.equal(engine2.getState().pendingCount, 1);

  await engine2.configure({
    firebaseConfigured: true,
    runtimeConfig: enabledRuntime,
    userOptIn: true,
    activeUid: 'user_b',
    online: true,
    accountDeletionState: 'active',
  });
  assert.equal(mock2.pushed.length, 0); // user_a pending task NEVER leaked to user_b
  assert.equal(engine2.getState().pendingCount, 0);
  engine2.stopAndClear();
  assert.ok(mock2.unsubCount >= 4);
});
