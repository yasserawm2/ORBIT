import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const indexesPath = path.resolve(process.cwd(), 'firestore.indexes.json');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

const rules = fs.readFileSync(rulesPath, 'utf8');
const indexes = JSON.parse(fs.readFileSync(indexesPath, 'utf8')) as {
  indexes: Array<{ collectionGroup: string; fields: Array<{ fieldPath: string; order: string }> }>;
};
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  firestore: Record<string, unknown>;
};

describe('firestore.rules structural security invariants (static audit)', () => {
  it('uses rules_version 2 and starts with a master default-deny catch-all', () => {
    assert.match(rules, /rules_version\s*=\s*'2';/);
    assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  });

  it('covers every single collection path declared in firebase-blueprint.json', () => {
    for (const collectionPath of Object.keys(blueprint.firestore)) {
      const segments = collectionPath.split('/').filter(Boolean);
      const leaf = segments[segments.length - 2]; // e.g. users, conversations, messages, researchBriefs, sources, tasks, notes, migrations
      assert.ok(
        rules.includes(`match /${leaf}/{`),
        `Missing match block in firestore.rules for blueprint collection '${leaf}' (${collectionPath})`
      );
    }
  });

  it('strictly blocks user enumeration and File Analysis cloud collections', () => {
    assert.match(rules, /match \/users\/\{userId\}[\s\S]*?allow list:\s*if false;/);
    assert.equal(/fileSummaries/i.test(rules), false);
    assert.equal(/fileSyncEnabled/i.test(rules), false);
  });

  it('enforces Option B zero-PII deletion lock tombstone and blocks deleting /users/{userId}', () => {
    assert.match(rules, /function isAccountActive\(userId\)/);
    assert.match(rules, /existing\(\)\.deletionState == 'active'\s*&& incoming\(\)\.deletionState == 'deleting'/);
    assert.match(rules, /existing\(\)\.deletionState == 'deleting'\s*&& incoming\(\)\.deletionState == 'deleted'/);
    assert.match(rules, /isValidDeletedTombstone\(incoming\(\)\)/);
    assert.match(rules, /allow delete:\s*if false;/);
    // Every subcollection must guard create/update (including migrations update) with isAccountActive(userId)
    const activeChecks = rules.match(/isAccountActive\(userId\)/g) ?? [];
    assert.ok(activeChecks.length >= 15, `Expected >=15 isAccountActive checks (function + create/update guards incl. migrations), got ${activeChecks.length}`);
    // Every subcollection delete must guard with isAccountNotDeleted(userId) so deleted tombstones block stale deletes
    const notDeletedChecks = rules.match(/isAccountNotDeleted\(userId\)/g) ?? [];
    assert.ok(notDeletedChecks.length >= 8, `Expected >=8 isAccountNotDeleted checks (function + 7 subcollection delete guards), got ${notDeletedChecks.length}`);
    assert.match(rules, /incoming\(\)\.get\('deletionStartedAt', null\) == null/);
    assert.match(rules, /incoming\(\)\.get\('deletedAt', null\) == null/);
  });

  it('enforces bounded list queries with ownerId resource checks on every subcollection', () => {
    const ownerListChecks = rules.match(/resource\.data\.ownerId == userId/g) ?? [];
    assert.equal(ownerListChecks.length, 7, 'All 7 subcollections must enforce resource.data.ownerId == userId on list');
    assert.match(rules, /request\.query\.limit >= 1 && request\.query\.limit <= maxLimit/);
    assert.match(rules, /resource\.data\.threadId == threadId/);
    assert.match(rules, /resource\.data\.briefId == briefId/);
    assert.match(rules, /isBoundedListQuery\(100\)/);
    assert.match(rules, /isBoundedListQuery\(50\)/);
    assert.match(rules, /isBoundedListQuery\(25\)/);
    assert.equal(/match \/\{path=\*\*\}\//.test(rules), false, 'Collection-group rules must remain absent (default deny)');
  });

  it('enforces immutable ownership, append-only messages, bounded diagnostics, and path-variable hardening', () => {
    assert.match(rules, /function isValidId\(id\)/);
    assert.match(rules, /function keepsImmutableCommon\(\)/);
    assert.match(rules, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
    assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
    assert.match(rules, /sourceDiagnostics\.keys\(\)\.size\(\) <= 10/);
    // Messages update must only touch savedToNotes, deletedAt, updatedAt, clientUpdatedAt
    assert.match(rules, /'savedToNotes',\s*'deletedAt',\s*'updatedAt',\s*'clientUpdatedAt'/);
    // Research sources update must only touch soft-delete/timestamp metadata
    assert.match(rules, /incoming\(\)\.briefId == existing\(\)\.briefId/);
  });

  it('enforces 6-collection migration receipt transitions, typed counts/SHA-256 checksums, and blocks forged initial status', () => {
    assert.match(rules, /incoming\(\)\.status == 'in_progress'/);
    assert.match(rules, /countsMatch\(incoming\(\)\.expectedCounts,\s*incoming\(\)\.verifiedCounts\)/);
    assert.match(rules, /hasValidSixCounts\(d\.expectedCounts\)/);
    assert.match(rules, /hasValidSixChecksums\(d\.collectionChecksums\)/);
    assert.match(rules, /function isSha256Hex\(v\)/);
    assert.match(rules, /'conversations',\s*'messages',\s*'researchBriefs',\s*'researchSources',\s*'tasks',\s*'notes'/);
    assert.match(rules, /v\.matches\('\^\[a-f0-9\]\{64\}\$'\)/);
    assert.match(rules, /isSha256Hex\(d\.manifestChecksum\)/);
    assert.match(rules, /incoming\(\)\.status in \['failed', 'rolled_back'\]\s*&& incoming\(\)\.get\('verifiedAt', null\) == null/);
    assert.match(rules, /'completed_client_verified'/);
  });

  it('rejects any Google/role/admin self-escalation fields', () => {
    assert.equal(/\bisAdmin\b/.test(rules), false);
    assert.equal(/\brequest\.auth\.token\.role\b/.test(rules), false);
    assert.equal(/\bfileSummaries\b/.test(rules), false);
  });
});

describe('firestore.indexes.json completeness', () => {
  it('defines composite indexes for all bounded ORBIT workspace queries', () => {
    const groups = new Set(indexes.indexes.map((i) => i.collectionGroup));
    for (const required of ['conversations', 'messages', 'researchBriefs', 'sources', 'tasks', 'notes']) {
      assert.ok(groups.has(required), `Missing composite index for collectionGroup '${required}'`);
    }
    const briefSavedIdx = indexes.indexes.find(
      (i) => i.collectionGroup === 'researchBriefs' && i.fields.some((f) => f.fieldPath === 'saved')
    );
    assert.ok(briefSavedIdx, 'Missing saved researchBriefs composite index');
  });
});
