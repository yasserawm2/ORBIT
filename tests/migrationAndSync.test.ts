import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMigrationManifest,
  executeMigration,
  rollbackMigration,
  type EligibleLocalWorkspace,
  type MigrationChecksums,
  type MigrationCounts,
  type MigrationReceiptRecord,
  type MigrationRepository,
  type StagedMigrationDoc,
} from '../src/firebase/migration.ts';
import {
  buildWorkspaceExportPayload,
  getExpiredTombstoneCutoffMs,
  resolveNoteConflictWithCopy,
  runOptionBAccountDeletion,
  TOMBSTONE_RETENTION_MS,
  verifyWorkspaceExportPayload,
  type AccountDeletionAdapter,
  type TimestampedNote,
} from '../src/firebase/sync.ts';
import {
  mapFirebaseAuthError,
  validateEmailFormat,
  validatePasswordStrength,
} from '../src/firebase/auth.ts';
import { getRuntimePublicConfig } from '../server/routes/runtimeConfig.ts';

function makeSyntheticWorkspace(sourceCount = 28): EligibleLocalWorkspace {
  const sources = Array.from({ length: sourceCount }, (_, i) => ({
    id: `src_${i + 1}`,
    title: `Synthetic Paper ${i + 1}`,
    publisher: 'ORBIT Synthetic Press',
    year: '2025',
    relevance: 'Direct synthetic test relevance',
    url: `https://example.org/paper/${i + 1}`,
  }));

  return {
    sessionMode: 'legacy',
    deviceSessionId: 'dev_test_001',
    threads: [
      {
        id: 'th_1',
        title: 'Synthetic Thread',
        updatedAt: '2026-01-01T00:00:00.000Z',
        pinned: true,
        messages: [
          {
            id: 'm_1',
            role: 'user',
            mode: 'general',
            content: 'Hello synthetic world',
            createdAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'm_2',
            role: 'assistant',
            mode: 'general',
            content: 'Synthetic reply',
            createdAt: '2026-01-01T00:01:00.000Z',
            source: 'gemini',
          },
        ],
      },
    ],
    briefs: [
      {
        id: 'br_1',
        query: 'Synthetic research query',
        scope: 'academic',
        depth: 'brief',
        language: 'en',
        summary: 'Synthetic summary',
        findings: ['Finding A'],
        comparison: [],
        followUps: [],
        sources,
        createdAt: '2026-01-01T00:00:00.000Z',
        saved: true,
      },
    ],
    tasks: [
      {
        id: 'tk_1',
        title: 'Synthetic task',
        priority: 'medium',
        category: 'focus',
        dueDate: '2026-02-01',
        completed: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    notes: [
      {
        id: 'nt_1',
        title: 'Synthetic note',
        content: 'Note body content',
        category: 'general',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  };
}

function makeInMemoryRepo(overrides?: Partial<MigrationRepository>): {
  repo: MigrationRepository;
  receipts: Map<string, MigrationReceiptRecord>;
  docs: Map<string, { migrationKey: string; doc: StagedMigrationDoc }>;
  batchAttempts: number;
} {
  const receipts = new Map<string, MigrationReceiptRecord>();
  const docs = new Map<string, { migrationKey: string; doc: StagedMigrationDoc }>();
  const state = { batchAttempts: 0 };

  const countFromDocs = (migrationKey: string): MigrationCounts => {
    const counts: MigrationCounts = {
      conversations: 0,
      messages: 0,
      researchBriefs: 0,
      researchSources: 0,
      tasks: 0,
      notes: 0,
    };
    for (const entry of docs.values()) {
      if (entry.migrationKey === migrationKey) {
        counts[entry.doc.collection] += 1;
      }
    }
    return counts;
  };

  const repo: MigrationRepository = {
    async getReceipt(key) {
      return receipts.get(key) ?? null;
    },
    async createReceipt(key, receipt) {
      receipts.set(key, { ...receipt });
    },
    async updateReceipt(key, patch) {
      const existing = receipts.get(key);
      assert.ok(existing, `receipt ${key} must exist`);
      receipts.set(key, { ...existing, ...patch });
    },
    async commitBatch(batch, migrationKey) {
      state.batchAttempts += 1;
      for (const doc of batch) {
        docs.set(`${doc.collection}:${doc.docId}`, { migrationKey, doc });
      }
    },
    async verifyCounts(migrationKey) {
      return countFromDocs(migrationKey);
    },
    async verifyChecksums() {
      throw new Error('Must be supplied by test manifest checksums');
    },
    async deleteByMigrationKey(migrationKey) {
      for (const [k, v] of docs.entries()) {
        if (v.migrationKey === migrationKey) {
          docs.delete(k);
        }
      }
    },
    ...overrides,
  };

  return {
    repo,
    receipts,
    docs,
    get batchAttempts() {
      return state.batchAttempts;
    },
  };
}

test('buildMigrationManifest counts all 6 collections including overflow researchSources deterministically', async () => {
  const ws = makeSyntheticWorkspace(28);
  const m1 = await buildMigrationManifest(ws);
  const m2 = await buildMigrationManifest(ws);

  assert.equal(m1.expectedCounts.conversations, 1);
  assert.equal(m1.expectedCounts.messages, 2);
  assert.equal(m1.expectedCounts.researchBriefs, 1);
  assert.equal(m1.expectedCounts.researchSources, 28);
  assert.equal(m1.expectedCounts.tasks, 1);
  assert.equal(m1.expectedCounts.notes, 1);
  assert.equal(m1.totalOperations, 34);
  assert.equal(m1.migrationKey, m2.migrationKey);
  assert.equal(m1.manifestChecksum, m2.manifestChecksum);
  assert.deepEqual(m1.collectionChecksums, m2.collectionChecksums);

  const briefDoc = m1.documents.find((d) => d.collection === 'researchBriefs');
  assert.ok(briefDoc);
  assert.equal(briefDoc.payload.sourcesOverflow, true);
  assert.deepEqual(briefDoc.payload.sources, []);
  assert.ok(m1.documents.every((d) => d.docId.startsWith('mig_')));
  assert.equal(m1.documents.some((d) => (d.collection as string) === 'fileSummaries'), false);
});

test('executeMigration completes, retries transient failure, and prevents duplicates', async () => {
  const manifest = await buildMigrationManifest(makeSyntheticWorkspace(5));
  let transientFailures = 1;
  const mem = makeInMemoryRepo({
    async commitBatch(batch, migrationKey) {
      if (transientFailures > 0) {
        transientFailures -= 1;
        throw new Error('transient network error');
      }
      for (const doc of batch) {
        mem.docs.set(`${doc.collection}:${doc.docId}`, { migrationKey, doc });
      }
    },
    async verifyChecksums(): Promise<MigrationChecksums> {
      return manifest.collectionChecksums;
    },
  });

  const first = await executeMigration({ manifest, ownerId: 'uid_test', repo: mem.repo, maxRetries: 2 });
  assert.equal(first.status, 'completed_client_verified');
  assert.equal(mem.receipts.get(manifest.migrationKey)?.status, 'completed_client_verified');

  const second = await executeMigration({ manifest, ownerId: 'uid_test', repo: mem.repo });
  assert.equal(second.status, 'already_verified');
});

test('executeMigration fails cleanly on COUNT_MISMATCH and CHECKSUM_MISMATCH', async () => {
  const manifest = await buildMigrationManifest(makeSyntheticWorkspace(2));

  const countMismatchRepo = makeInMemoryRepo({
    async verifyCounts(): Promise<MigrationCounts> {
      return { ...manifest.expectedCounts, notes: 99 };
    },
    async verifyChecksums(): Promise<MigrationChecksums> {
      return manifest.collectionChecksums;
    },
  });
  const countRes = await executeMigration({ manifest, ownerId: 'uid_test', repo: countMismatchRepo.repo });
  assert.equal(countRes.status, 'failed');
  assert.equal(countRes.errorCode, 'COUNT_MISMATCH');
  assert.equal(countMismatchRepo.receipts.get(manifest.migrationKey)?.status, 'failed');

  const checksumMismatchRepo = makeInMemoryRepo({
    async verifyChecksums(): Promise<MigrationChecksums> {
      return { ...manifest.collectionChecksums, notes: '0'.repeat(64) };
    },
  });
  const checksumRes = await executeMigration({
    manifest,
    ownerId: 'uid_test',
    repo: checksumMismatchRepo.repo,
  });
  assert.equal(checksumRes.status, 'failed');
  assert.equal(checksumRes.errorCode, 'CHECKSUM_MISMATCH');
  assert.equal(checksumMismatchRepo.receipts.get(manifest.migrationKey)?.status, 'failed');
});

test('rollbackMigration removes only migrationKey-tagged docs including nested subcollections', async () => {
  const manifest = await buildMigrationManifest(makeSyntheticWorkspace(27));
  const mem = makeInMemoryRepo({
    async verifyChecksums(): Promise<MigrationChecksums> {
      return manifest.collectionChecksums;
    },
  });

  await executeMigration({ manifest, ownerId: 'uid_test', repo: mem.repo });
  mem.docs.set('notes:native_note_1', {
    migrationKey: 'native_user_write',
    doc: {
      collection: 'notes',
      docId: 'native_note_1',
      originLocalId: 'native_1',
      payload: { title: 'Keep me' },
    },
  });

  await rollbackMigration({ manifest, repo: mem.repo });
  assert.equal(mem.docs.size, 1);
  assert.ok(mem.docs.has('notes:native_note_1'));
  assert.equal(mem.receipts.get(manifest.migrationKey)?.status, 'rolled_back');
});

test('resolveNoteConflictWithCopy protects unsaved local edits in EN and AR', () => {
  const base = 100;
  const localDraft: TimestampedNote = {
    id: 'n1',
    title: 'Project Plan',
    content: 'Local unsaved change',
    category: 'general',
    updatedAt: '2026-01-01T00:02:00.000Z',
    clientUpdatedAt: 200,
  };
  const remoteChanged: TimestampedNote = {
    id: 'n1',
    title: 'Project Plan',
    content: 'Remote device change',
    category: 'general',
    updatedAt: '2026-01-01T00:03:00.000Z',
    clientUpdatedAt: 300,
  };

  const enConflict = resolveNoteConflictWithCopy({
    localDraft,
    baseClientUpdatedAt: base,
    remoteNote: remoteChanged,
    language: 'en',
    createId: () => 'n_copy_en',
  });
  assert.equal(enConflict.strategy, 'conflict_copy_created');
  assert.equal(enConflict.activeNote.content, 'Remote device change');
  assert.ok(enConflict.conflictCopy?.title.endsWith('(Local Copy)'));

  const arConflict = resolveNoteConflictWithCopy({
    localDraft,
    baseClientUpdatedAt: base,
    remoteNote: remoteChanged,
    language: 'ar',
    createId: () => 'n_copy_ar',
  });
  assert.equal(arConflict.strategy, 'conflict_copy_created');
  assert.ok(arConflict.conflictCopy?.title.endsWith('(نسخة محلية)'));

  const cleanLocal = resolveNoteConflictWithCopy({
    localDraft: { ...localDraft, clientUpdatedAt: 100 },
    baseClientUpdatedAt: base,
    remoteNote: remoteChanged,
    language: 'en',
    createId: () => 'unused',
  });
  assert.equal(cleanLocal.strategy, 'remote_applied');

  const unchangedRemote = resolveNoteConflictWithCopy({
    localDraft,
    baseClientUpdatedAt: base,
    remoteNote: { ...remoteChanged, clientUpdatedAt: 100 },
    language: 'en',
    createId: () => 'unused',
  });
  assert.equal(unchangedRemote.strategy, 'local_kept');
});

test('workspace export payload computes valid SHA-256, excludes File Analysis, and detects tampering', async () => {
  const ws = makeSyntheticWorkspace(2);
  const exported = await buildWorkspaceExportPayload({
    source: 'local',
    conversations: ws.threads,
    researchBriefs: ws.briefs,
    tasks: ws.tasks,
    notes: ws.notes,
  });

  assert.equal(exported.includesFileAnalysis, false);
  assert.equal(exported.counts.messages, 2);

  const ok = await verifyWorkspaceExportPayload(exported);
  assert.equal(ok.valid, true);

  const tampered = structuredClone(exported);
  tampered.data.notes[0].content = 'TAMPERED';
  const bad = await verifyWorkspaceExportPayload(tampered);
  assert.equal(bad.valid, false);
  assert.equal(bad.reason, 'checksum_mismatch');
});

test('runOptionBAccountDeletion executes locked sequence and halts if remaining docs > 0', async () => {
  const steps: string[] = [];
  const makeAdapter = (remaining: number): AccountDeletionAdapter => ({
    async setDeletingLock() { steps.push('lock'); },
    async deleteAllMessagesAndConversations() { steps.push('conv'); return 2; },
    async deleteAllSourcesAndBriefs() { steps.push('briefs'); return 3; },
    async deleteAllTasks() { steps.push('tasks'); return 1; },
    async deleteAllNotes() { steps.push('notes'); return 1; },
    async deleteAllMigrations() { steps.push('migrations'); return 1; },
    async countRemainingSubcollectionDocs() { steps.push('verify'); return remaining; },
    async writeZeroPiiDeletedTombstone() { steps.push('tombstone'); },
    async deleteAuthUser() { steps.push('auth_delete'); },
    async clearLocalFirestoreCache() { steps.push('clear_cache'); },
  });

  const ok = await runOptionBAccountDeletion(makeAdapter(0));
  assert.deepEqual(ok, { ok: true, tombstoneWritten: true });
  assert.deepEqual(steps, [
    'lock',
    'conv',
    'briefs',
    'tasks',
    'notes',
    'migrations',
    'verify',
    'tombstone',
    'auth_delete',
    'clear_cache',
  ]);

  steps.length = 0;
  const halted = await runOptionBAccountDeletion(makeAdapter(4));
  assert.deepEqual(halted, { ok: false, step: 'verify_zero_docs', remaining: 4 });
  assert.equal(steps.includes('tombstone'), false);
  assert.equal(steps.includes('auth_delete'), false);
});

test('getExpiredTombstoneCutoffMs enforces 30-day retention window', () => {
  const now = 1_800_000_000_000;
  assert.equal(getExpiredTombstoneCutoffMs(now), now - TOMBSTONE_RETENTION_MS);
  assert.equal(TOMBSTONE_RETENTION_MS, 30 * 24 * 60 * 60 * 1000);
});

test('auth validators and non-enumerating EN/AR error mapper behave securely', () => {
  assert.equal(validateEmailFormat('user@example.com', 'en').valid, true);
  assert.equal(validateEmailFormat('bad-email', 'en').valid, false);
  assert.equal(validateEmailFormat('', 'ar').valid, false);
  assert.equal(validatePasswordStrength('1234567', 'en').valid, false);
  assert.equal(validatePasswordStrength('StrongPass123!', 'en').valid, true);

  const wrongPwEn = mapFirebaseAuthError({ code: 'auth/wrong-password' }, 'en');
  const notFoundEn = mapFirebaseAuthError({ code: 'auth/user-not-found' }, 'en');
  assert.equal(wrongPwEn, notFoundEn);

  const wrongPwAr = mapFirebaseAuthError({ code: 'auth/wrong-password' }, 'ar');
  const notFoundAr = mapFirebaseAuthError({ code: 'auth/user-not-found' }, 'ar');
  assert.equal(wrongPwAr, notFoundAr);
  assert.match(mapFirebaseAuthError({ code: 'auth/too-many-requests' }, 'en'), /wait/i);
});

test('getRuntimePublicConfig defaults cloudSyncEnabled to false and authEnabled to true', () => {
  const defaults = getRuntimePublicConfig({});
  assert.equal(defaults.cloudSyncEnabled, false);
  assert.equal(defaults.authEnabled, true);
  assert.equal(defaults.revision, '1');

  const enabled = getRuntimePublicConfig({
    CLOUD_SYNC_ENABLED: 'true',
    AUTH_ENABLED: 'false',
    CLOUD_SYNC_MESSAGE_EN: 'Maintenance window',
    CLOUD_SYNC_MESSAGE_AR: 'صيانة مؤقتة',
    RUNTIME_CONFIG_REVISION: '4',
  });
  assert.equal(enabled.cloudSyncEnabled, true);
  assert.equal(enabled.authEnabled, false);
  assert.equal(enabled.messageEn, 'Maintenance window');
  assert.equal(enabled.messageAr, 'صيانة مؤقتة');
  assert.equal(enabled.revision, '4');
});
