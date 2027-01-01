import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_AUTH_PROVIDERS,
  ORBIT_FIREBASE_APP_ID,
  ORBIT_FIREBASE_AUTH_DOMAIN,
  ORBIT_FIREBASE_METADATA,
  ORBIT_FIREBASE_PROJECT_ID,
  ORBIT_FIRESTORE_DATABASE_ID,
  ORBIT_FIRESTORE_EDITION,
  ORBIT_FIRESTORE_REGION,
  isFirebaseConfigured,
  validateFirebaseConfig,
} from '../src/firebase/config.ts';
import {
  LAST_CLOUD_UID_KEY,
  PENDING_CACHE_WIPE_KEY,
  getLastCloudUid,
  isPendingCacheWipeSet,
  selectFirestoreCacheMode,
  setLastCloudUid,
  setPendingCacheWipe,
  type StorageLike,
} from '../src/firebase/cacheIsolation.ts';
import {
  OperationType,
  buildFirestoreErrorInfo,
  classifyFirestoreError,
  handleFirestoreError,
} from '../src/firebase/errors.ts';

function createMemoryStorage(): StorageLike {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

describe('Firebase configuration metadata and validation', () => {
  it('locks confirmed orbit-a9652 Standard nam5 Email/Password and Google OAuth settings', () => {
    assert.equal(ORBIT_FIREBASE_PROJECT_ID, 'orbit-a9652');
    assert.equal(ORBIT_FIREBASE_AUTH_DOMAIN, 'orbit-a9652.firebaseapp.com');
    assert.equal(ORBIT_FIREBASE_APP_ID, '1:454730526301:web:edbd0c5b1a44ab6eb1e7b4');
    assert.equal(ORBIT_FIRESTORE_DATABASE_ID, '(default)');
    assert.equal(ORBIT_FIRESTORE_EDITION, 'standard');
    assert.equal(ORBIT_FIRESTORE_REGION, 'nam5');
    assert.deepEqual(ALLOWED_AUTH_PROVIDERS, ['password', 'google.com']);
    assert.equal(ORBIT_FIREBASE_METADATA.fileAnalysisCloudSync, false);
  });

  it('reports unconfigured when apiKey is missing or placeholder, and configured when provided', () => {
    const missing = validateFirebaseConfig({ apiKey: '' });
    assert.equal(missing.configured, false);
    assert.deepEqual(missing.missingFields, ['apiKey']);

    const placeholder = validateFirebaseConfig({ apiKey: 'YOUR_FIREBASE_WEB_API_KEY' });
    assert.equal(placeholder.configured, false);
    assert.equal(isFirebaseConfigured({ apiKey: 'YOUR_FIREBASE_WEB_API_KEY' }), false);

    const pastedSnippet = validateFirebaseConfig({
      apiKey: 'const firebaseConfig = { apiKey: "AIzaFakeSnippet1234567890123456789012", projectId: "orbit-a9652" };',
    });
    assert.equal(pastedSnippet.configured, false);
    assert.deepEqual(pastedSnippet.invalidFields, ['apiKey']);
    assert.equal(pastedSnippet.configIssue, 'invalid_api_key_format');

    const ready = validateFirebaseConfig({
      apiKey: 'AIzaTestPublicClientKeyValue123456',
      messagingSenderId: '454730526301',
    });
    assert.equal(ready.configured, true);
    assert.deepEqual(ready.missingFields, []);
    assert.deepEqual(ready.invalidFields, []);
    assert.equal(ready.config.projectId, 'orbit-a9652');
    assert.equal(ready.config.messagingSenderId, '454730526301');
  });
});

describe('Firestore cache isolation decision logic', () => {
  it('stores and clears UID and pending wipe flags safely', () => {
    const store = createMemoryStorage();
    assert.equal(getLastCloudUid(store), null);
    assert.equal(isPendingCacheWipeSet(store), false);

    setLastCloudUid('uid-123', store);
    setPendingCacheWipe(true, store);
    assert.equal(store.getItem(LAST_CLOUD_UID_KEY), 'uid-123');
    assert.equal(store.getItem(PENDING_CACHE_WIPE_KEY), 'true');
    assert.equal(getLastCloudUid(store), 'uid-123');
    assert.equal(isPendingCacheWipeSet(store), true);

    setLastCloudUid(null, store);
    setPendingCacheWipe(false, store);
    assert.equal(getLastCloudUid(store), null);
    assert.equal(isPendingCacheWipeSet(store), false);
  });

  it('falls back to memoryLocalCache on missing IDB, pending wipe, UID mismatch, or signed-out prior UID', () => {
    assert.deepEqual(
      selectFirestoreCacheMode({
        hasIndexedDb: false,
        pendingCacheWipe: false,
        lastCloudUid: null,
        activeUid: 'u1',
      }),
      { mode: 'memory-fallback', reason: 'indexeddb_unavailable' }
    );

    assert.deepEqual(
      selectFirestoreCacheMode({
        hasIndexedDb: true,
        pendingCacheWipe: true,
        lastCloudUid: 'u1',
        activeUid: 'u1',
      }),
      { mode: 'memory-fallback', reason: 'pending_cache_wipe' }
    );

    assert.deepEqual(
      selectFirestoreCacheMode({
        hasIndexedDb: true,
        pendingCacheWipe: false,
        lastCloudUid: 'user-a',
        activeUid: 'user-b',
      }),
      { mode: 'memory-fallback', reason: 'uid_mismatch' }
    );

    assert.deepEqual(
      selectFirestoreCacheMode({
        hasIndexedDb: true,
        pendingCacheWipe: false,
        lastCloudUid: 'user-a',
        activeUid: null,
      }),
      { mode: 'memory-fallback', reason: 'signed_out_with_prior_uid' }
    );

    assert.deepEqual(
      selectFirestoreCacheMode({
        hasIndexedDb: true,
        pendingCacheWipe: false,
        lastCloudUid: 'user-a',
        activeUid: 'user-a',
      }),
      { mode: 'persistent-multi-tab', reason: 'safe_match' }
    );
  });
});

describe('Firestore error classification and structured reporting', () => {
  it('distinguishes daily Spark quota exhaustion from temporary ramp-up rate limits', () => {
    assert.equal(
      classifyFirestoreError({ code: 'resource-exhausted', message: 'Quota exceeded for daily limit.' }),
      'daily_quota_exhausted'
    );
    assert.equal(
      classifyFirestoreError({ code: 'resource-exhausted', message: 'Write rate limit exceeded.' }),
      'rate_limit_temporary'
    );
    assert.equal(
      classifyFirestoreError(new Error('Missing or insufficient permissions.')),
      'permission_denied'
    );
    assert.equal(
      classifyFirestoreError(new Error('Failed to get document because the client is offline.')),
      'offline'
    );
    assert.equal(
      classifyFirestoreError({ code: 'failed-precondition', message: 'Multiple tabs open.' }),
      'failed_precondition'
    );
  });

  it('builds and throws structured FirestoreErrorInfo JSON payload', () => {
    const info = buildFirestoreErrorInfo(
      new Error('Missing or insufficient permissions.'),
      OperationType.LIST,
      'users/u1/tasks',
      null
    );
    assert.equal(info.operationType, OperationType.LIST);
    assert.equal(info.path, 'users/u1/tasks');
    assert.equal(info.authInfo.userId, null);

    const origConsoleError = console.error;
    console.error = () => {};
    try {
      assert.throws(
        () => handleFirestoreError(new Error('denied'), OperationType.WRITE, 'users/u1/notes', null),
        (err: unknown) => {
          assert.ok(err instanceof Error);
          const parsed = JSON.parse(err.message) as { operationType: string; path: string };
          assert.equal(parsed.operationType, 'write');
          assert.equal(parsed.path, 'users/u1/notes');
          return true;
        }
      );
    } finally {
      console.error = origConsoleError;
    }
  });
});

describe('firebase-blueprint.json invariants', () => {
  it('excludes File Analysis completely and includes Option B deletion lock & nested researchSources', () => {
    const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
    const raw = fs.readFileSync(blueprintPath, 'utf8');
    const blueprint = JSON.parse(raw) as {
      entities: Record<string, { properties: Record<string, { enum?: string[] }> }>;
      firestore: Record<string, unknown>;
    };

    // File Analysis must stay 100% local-only
    assert.equal('FileSummary' in blueprint.entities, false);
    assert.equal('fileSyncEnabled' in blueprint.entities.UserProfile.properties, false);
    assert.equal(
      Object.keys(blueprint.firestore).some((p) => p.toLowerCase().includes('file')),
      false
    );

    // Option B locked tombstone states
    assert.deepEqual(blueprint.entities.UserProfile.properties.deletionState.enum, [
      'active',
      'deleting',
      'deleted',
    ]);

    // 6-collection migration receipts with non-server-attested status name
    assert.deepEqual(blueprint.entities.MigrationReceipt.properties.status.enum, [
      'in_progress',
      'completed_client_verified',
      'failed',
      'rolled_back',
    ]);
    assert.ok('/users/{userId}/researchBriefs/{briefId}/sources/{sourceId}' in blueprint.firestore);
    assert.ok('/users/{userId}/conversations/{threadId}/messages/{messageId}' in blueprint.firestore);
    assert.ok('/users/{userId}/migrations/{migrationKey}' in blueprint.firestore);
  });
});
