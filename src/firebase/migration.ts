import type { ChatThread, ResearchBrief, SmartTask, WorkspaceNote } from '../types/orbit';

/**
 * Approved 6-collection migration schema.
 * File Analysis is intentionally EXCLUDED and remains 100% local-only.
 */
export type MigrationCollectionKey =
  | 'conversations'
  | 'messages'
  | 'researchBriefs'
  | 'researchSources'
  | 'tasks'
  | 'notes';

export type MigrationStatus =
  | 'in_progress'
  | 'completed_client_verified'
  | 'failed'
  | 'rolled_back';

export interface MigrationCounts {
  conversations: number;
  messages: number;
  researchBriefs: number;
  researchSources: number;
  tasks: number;
  notes: number;
}

export interface MigrationChecksums {
  conversations: string;
  messages: string;
  researchBriefs: string;
  researchSources: string;
  tasks: string;
  notes: string;
}

export interface EligibleLocalWorkspace {
  sessionMode: 'legacy' | 'isolated';
  deviceSessionId: string;
  threads: ChatThread[];
  briefs: ResearchBrief[];
  tasks: SmartTask[];
  notes: WorkspaceNote[];
}

export interface StagedMigrationDoc {
  collection: MigrationCollectionKey;
  docId: string;
  parentId?: string;
  originLocalId: string;
  payload: Record<string, unknown>;
}

export interface MigrationManifest {
  migrationKey: string;
  sessionMode: 'legacy' | 'isolated';
  deviceSessionId: string;
  expectedCounts: MigrationCounts;
  collectionChecksums: MigrationChecksums;
  manifestChecksum: string;
  documents: StagedMigrationDoc[];
  oversizedWarnings: string[];
  totalOperations: number;
}

export interface MigrationProgress {
  phase: 'preparing' | 'uploading' | 'verifying' | 'rolling_back' | 'done' | 'failed';
  completedOps: number;
  totalOps: number;
  percent: number;
  message: string;
}

export interface MigrationReceiptRecord {
  ownerId: string;
  sessionMode: 'legacy' | 'isolated';
  deviceSessionId: string;
  status: MigrationStatus;
  expectedCounts: MigrationCounts;
  verifiedCounts?: MigrationCounts | null;
  collectionChecksums: MigrationChecksums;
  manifestChecksum: string;
  schemaVersion: 1;
  errorCode?: string | null;
}

export interface MigrationRepository {
  getReceipt(migrationKey: string): Promise<MigrationReceiptRecord | null>;
  createReceipt(migrationKey: string, receipt: MigrationReceiptRecord): Promise<void>;
  updateReceipt(migrationKey: string, patch: Partial<MigrationReceiptRecord>): Promise<void>;
  commitBatch(docs: StagedMigrationDoc[], migrationKey: string, ownerId: string): Promise<void>;
  verifyCounts(
    migrationKey: string,
    parentThreadIds: string[],
    parentBriefIds: string[]
  ): Promise<MigrationCounts>;
  verifyChecksums(
    migrationKey: string,
    parentThreadIds: string[],
    parentBriefIds: string[]
  ): Promise<MigrationChecksums>;
  deleteByMigrationKey(
    migrationKey: string,
    parentThreadIds: string[],
    parentBriefIds: string[]
  ): Promise<void>;
}

const BRIEF_OVERFLOW_THRESHOLD_BYTES = 250_000;
const MAX_BATCH_OPS = 200;

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

export async function sha256Hex(input: string): Promise<string> {
  const subtle =
    typeof globalThis !== 'undefined' && globalThis.crypto?.subtle
      ? globalThis.crypto.subtle
      : undefined;
  if (subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Safe pure-JS fallback only if Web Crypto is unavailable (never expected in modern HTTPS/Node 22)
  throw new Error('Web Crypto SHA-256 is required for migration integrity checks.');
}

function sanitizeIdPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'item';
}

async function makeDeterministicDocId(prefix: string, localId: string): Promise<string> {
  const hash = await sha256Hex(`${prefix}:${localId}`);
  return `mig_${sanitizeIdPart(prefix)}_${hash.slice(0, 24)}`;
}

/**
 * Pure read-only manifest builder.
 * Never modifies or deletes localStorage/IndexedDB data and never touches File Analysis.
 */
export async function buildMigrationManifest(
  workspace: EligibleLocalWorkspace
): Promise<MigrationManifest> {
  const documents: StagedMigrationDoc[] = [];
  const oversizedWarnings: string[] = [];

  const convDocs: StagedMigrationDoc[] = [];
  const msgDocs: StagedMigrationDoc[] = [];
  const briefDocs: StagedMigrationDoc[] = [];
  const sourceDocs: StagedMigrationDoc[] = [];
  const taskDocs: StagedMigrationDoc[] = [];
  const noteDocs: StagedMigrationDoc[] = [];

  for (const th of workspace.threads) {
    const threadDocId = await makeDeterministicDocId('th', th.id);
    const lastMsg = th.messages[th.messages.length - 1];
    convDocs.push({
      collection: 'conversations',
      docId: threadDocId,
      originLocalId: th.id,
      payload: {
        title: (th.title || 'New Chat').trim().slice(0, 160),
        pinned: Boolean(th.pinned),
        messageCount: th.messages.length,
        lastMessagePreview: (lastMsg?.content || '').slice(0, 240),
        lastMessageRole: lastMsg ? lastMsg.role : 'none',
      },
    });

    for (let i = 0; i < th.messages.length; i += 1) {
      const m = th.messages[i];
      if (m.content.length > 64_000) {
        oversizedWarnings.push(`Message in "${th.title}" truncated to 64,000 chars.`);
      }
      const msgDocId = await makeDeterministicDocId(`msg:${th.id}`, m.id);
      msgDocs.push({
        collection: 'messages',
        docId: msgDocId,
        parentId: threadDocId,
        originLocalId: m.id,
        payload: {
          threadId: threadDocId,
          role: m.role,
          mode: m.mode || 'general',
          content: m.content.slice(0, 64_000),
          attachedFileName: m.attachedFileName ? m.attachedFileName.slice(0, 180) : null,
          suggestions: Array.isArray(m.suggestions) ? m.suggestions.slice(0, 6) : [],
          savedToNotes: Boolean(m.savedToNotes),
          isError: Boolean(m.isError),
          source: m.source === 'gemini' || m.source === 'demo' ? m.source : null,
          fallbackNotice: m.fallbackNotice ? m.fallbackNotice.slice(0, 400) : null,
          orderIndex: i,
        },
      });
    }
  }

  for (const br of workspace.briefs) {
    const briefDocId = await makeDeterministicDocId('br', br.id);
    const serializedBytes = new TextEncoder().encode(JSON.stringify(br)).byteLength;
    const inlineSources = Array.isArray(br.sources) ? br.sources.slice(0, 25) : [];
    const overflow = serializedBytes > BRIEF_OVERFLOW_THRESHOLD_BYTES || (br.sources?.length ?? 0) > 25;

    briefDocs.push({
      collection: 'researchBriefs',
      docId: briefDocId,
      originLocalId: br.id,
      payload: {
        query: (br.query || 'Research').slice(0, 500),
        scope: br.scope,
        depth: br.depth,
        language: br.language,
        summary: (br.summary || '').slice(0, 6000),
        findings: Array.isArray(br.findings) ? br.findings.slice(0, 30) : [],
        analysis: br.analysis ? br.analysis.slice(0, 20_000) : null,
        comparison: Array.isArray(br.comparison) ? br.comparison.slice(0, 20) : [],
        followUps: Array.isArray(br.followUps) ? br.followUps.slice(0, 12) : [],
        sources: overflow ? [] : inlineSources,
        sourcesOverflow: overflow,
        dateRangeLabel: br.dateRangeLabel ? br.dateRangeLabel.slice(0, 120) : null,
        insufficientSourcesNotice: br.insufficientSourcesNotice
          ? br.insufficientSourcesNotice.slice(0, 1000)
          : null,
        sourceDiagnostics: br.sourceDiagnostics ?? null,
        saved: Boolean(br.saved),
        source: br.source === 'gemini' || br.source === 'demo' ? br.source : null,
      },
    });

    if (overflow && Array.isArray(br.sources)) {
      if (br.sources.length > 200) {
        oversizedWarnings.push(
          `Research brief "${br.query.slice(0, 60)}" has ${br.sources.length} sources; overflow cap is 200.`
        );
      }
      for (let i = 0; i < Math.min(br.sources.length, 200); i += 1) {
        const src = br.sources[i];
        const srcDocId = await makeDeterministicDocId(`src:${br.id}`, src.id || String(i));
        sourceDocs.push({
          collection: 'researchSources',
          docId: srcDocId,
          parentId: briefDocId,
          originLocalId: src.id || `${br.id}:${i}`,
          payload: {
            briefId: briefDocId,
            sourceIndex: i,
            title: (src.title || 'Source').slice(0, 500),
            publisher: (src.publisher || '').slice(0, 240),
            year: (src.year || '').slice(0, 16),
            relevance: (src.relevance || '').slice(0, 1000),
            url: src.url ? src.url.slice(0, 1000) : null,
            originalUrl: src.originalUrl ? src.originalUrl.slice(0, 1000) : null,
            doiUrl: src.doiUrl ? src.doiUrl.slice(0, 300) : null,
            doi: src.doi ? src.doi.slice(0, 160) : null,
            authors: Array.isArray(src.authors) ? src.authors.slice(0, 30) : [],
            sourceType: src.sourceType ?? null,
            evidenceTier: src.evidenceTier ?? null,
            doiVerification: src.doiVerification ?? null,
          },
        });
      }
    }
  }

  for (const task of workspace.tasks) {
    const taskDocId = await makeDeterministicDocId('tk', task.id);
    taskDocs.push({
      collection: 'tasks',
      docId: taskDocId,
      originLocalId: task.id,
      payload: {
        title: (task.title || 'Task').slice(0, 240),
        notes: task.notes ? task.notes.slice(0, 4000) : null,
        priority: task.priority,
        category: task.category,
        dueDate: (task.dueDate || '').slice(0, 32),
        completed: Boolean(task.completed),
        source: task.source ? task.source.slice(0, 120) : null,
      },
    });
  }

  for (const note of workspace.notes) {
    const noteDocId = await makeDeterministicDocId('nt', note.id);
    noteDocs.push({
      collection: 'notes',
      docId: noteDocId,
      originLocalId: note.id,
      payload: {
        title: (note.title || '').slice(0, 200),
        content: (note.content || '').slice(0, 32_000),
        category: note.category,
      },
    });
  }

  const computeCollectionChecksum = async (items: StagedMigrationDoc[]): Promise<string> => {
    const sorted = [...items]
      .sort((a, b) => a.docId.localeCompare(b.docId))
      .map((item) => [item.docId, item.payload]);
    return sha256Hex(stableStringify(sorted));
  };

  const collectionChecksums: MigrationChecksums = {
    conversations: await computeCollectionChecksum(convDocs),
    messages: await computeCollectionChecksum(msgDocs),
    researchBriefs: await computeCollectionChecksum(briefDocs),
    researchSources: await computeCollectionChecksum(sourceDocs),
    tasks: await computeCollectionChecksum(taskDocs),
    notes: await computeCollectionChecksum(noteDocs),
  };

  const manifestChecksum = await sha256Hex(stableStringify(collectionChecksums));
  const migrationKeyHash = await sha256Hex(
    `${workspace.sessionMode}:${workspace.deviceSessionId}:${manifestChecksum}`
  );
  const migrationKey = `mig_${migrationKeyHash.slice(0, 32)}`;

  const expectedCounts: MigrationCounts = {
    conversations: convDocs.length,
    messages: msgDocs.length,
    researchBriefs: briefDocs.length,
    researchSources: sourceDocs.length,
    tasks: taskDocs.length,
    notes: noteDocs.length,
  };

  documents.push(...convDocs, ...briefDocs, ...msgDocs, ...sourceDocs, ...taskDocs, ...noteDocs);

  return {
    migrationKey,
    sessionMode: workspace.sessionMode,
    deviceSessionId: workspace.deviceSessionId,
    expectedCounts,
    collectionChecksums,
    manifestChecksum,
    documents,
    oversizedWarnings,
    totalOperations: documents.length,
  };
}

export function countsEqual(a: MigrationCounts, b: MigrationCounts): boolean {
  return (
    a.conversations === b.conversations &&
    a.messages === b.messages &&
    a.researchBriefs === b.researchBriefs &&
    a.researchSources === b.researchSources &&
    a.tasks === b.tasks &&
    a.notes === b.notes
  );
}

export function checksumsEqual(a: MigrationChecksums, b: MigrationChecksums): boolean {
  return (
    a.conversations === b.conversations &&
    a.messages === b.messages &&
    a.researchBriefs === b.researchBriefs &&
    a.researchSources === b.researchSources &&
    a.tasks === b.tasks &&
    a.notes === b.notes
  );
}

export interface MigrationRunResult {
  status: 'completed_client_verified' | 'already_verified' | 'failed';
  migrationKey: string;
  verifiedCounts?: MigrationCounts;
  errorCode?: string;
  message: string;
}

/**
 * Executes an idempotent, non-destructive migration using the provided repository.
 * Never deletes or modifies localStorage or IndexedDB data.
 */
export async function executeMigration(params: {
  manifest: MigrationManifest;
  ownerId: string;
  repo: MigrationRepository;
  maxRetries?: number;
  onProgress?: (progress: MigrationProgress) => void;
}): Promise<MigrationRunResult> {
  const { manifest, ownerId, repo, maxRetries = 2, onProgress } = params;
  const { migrationKey } = manifest;

  if (!ownerId || !ownerId.trim()) {
    return {
      status: 'failed',
      migrationKey,
      errorCode: 'MISSING_OWNER',
      message: 'A signed-in account ID is required before running cloud migration.',
    };
  }

  const existingReceipt = await repo.getReceipt(migrationKey);
  if (existingReceipt?.status === 'completed_client_verified') {
    onProgress?.({
      phase: 'done',
      completedOps: manifest.totalOperations,
      totalOps: manifest.totalOperations,
      percent: 100,
      message: 'This workspace snapshot was already imported and verified.',
    });
    return {
      status: 'already_verified',
      migrationKey,
      verifiedCounts: existingReceipt.verifiedCounts ?? manifest.expectedCounts,
      message: 'Already imported (duplicate prevented).',
    };
  }

  if (!existingReceipt) {
    await repo.createReceipt(migrationKey, {
      ownerId,
      sessionMode: manifest.sessionMode,
      deviceSessionId: manifest.deviceSessionId,
      status: 'in_progress',
      expectedCounts: manifest.expectedCounts,
      verifiedCounts: null,
      collectionChecksums: manifest.collectionChecksums,
      manifestChecksum: manifest.manifestChecksum,
      schemaVersion: 1,
      errorCode: null,
    });
  } else {
    await repo.updateReceipt(migrationKey, { status: 'in_progress', errorCode: null });
  }

  let completedOps = 0;
  const totalOps = manifest.totalOperations;

  try {
    for (let i = 0; i < manifest.documents.length; i += MAX_BATCH_OPS) {
      const chunk = manifest.documents.slice(i, i + MAX_BATCH_OPS);
      let attempt = 0;
      while (true) {
        try {
          await repo.commitBatch(chunk, migrationKey, ownerId);
          break;
        } catch (err) {
          attempt += 1;
          if (attempt > maxRetries) throw err;
        }
      }
      completedOps += chunk.length;
      onProgress?.({
        phase: 'uploading',
        completedOps,
        totalOps,
        percent: totalOps === 0 ? 100 : Math.round((completedOps / totalOps) * 90),
        message: `Uploaded ${completedOps} of ${totalOps} records.`,
      });
    }

    onProgress?.({
      phase: 'verifying',
      completedOps: totalOps,
      totalOps,
      percent: 95,
      message: 'Verifying counts and SHA-256 checksums.',
    });

    const parentThreadIds = manifest.documents
      .filter((d) => d.collection === 'conversations')
      .map((d) => d.docId);
    const parentBriefIds = manifest.documents
      .filter((d) => d.collection === 'researchBriefs')
      .map((d) => d.docId);

    const verifiedCounts = await repo.verifyCounts(migrationKey, parentThreadIds, parentBriefIds);
    if (!countsEqual(manifest.expectedCounts, verifiedCounts)) {
      await repo.updateReceipt(migrationKey, {
        status: 'failed',
        verifiedCounts,
        errorCode: 'COUNT_MISMATCH',
      });
      return {
        status: 'failed',
        migrationKey,
        verifiedCounts,
        errorCode: 'COUNT_MISMATCH',
        message: 'Cloud counts did not match local manifest. Local data remains intact.',
      };
    }

    const verifiedChecksums = await repo.verifyChecksums(
      migrationKey,
      parentThreadIds,
      parentBriefIds
    );
    if (!checksumsEqual(manifest.collectionChecksums, verifiedChecksums)) {
      await repo.updateReceipt(migrationKey, {
        status: 'failed',
        verifiedCounts,
        errorCode: 'CHECKSUM_MISMATCH',
      });
      return {
        status: 'failed',
        migrationKey,
        verifiedCounts,
        errorCode: 'CHECKSUM_MISMATCH',
        message: 'Cloud SHA-256 checksums did not match local data. Local data remains intact.',
      };
    }

    await repo.updateReceipt(migrationKey, {
      status: 'completed_client_verified',
      verifiedCounts,
      errorCode: null,
    });

    onProgress?.({
      phase: 'done',
      completedOps: totalOps,
      totalOps,
      percent: 100,
      message: 'Migration completed and client-verified. Local backup kept intact.',
    });

    return {
      status: 'completed_client_verified',
      migrationKey,
      verifiedCounts,
      message: 'Migration verified across all 6 collections.',
    };
  } catch {
    await repo
      .updateReceipt(migrationKey, {
        status: 'failed',
        errorCode: 'UPLOAD_ERROR',
      })
      .catch(() => {});
    onProgress?.({
      phase: 'failed',
      completedOps,
      totalOps,
      percent: totalOps === 0 ? 0 : Math.round((completedOps / totalOps) * 90),
      message: 'Migration paused after an error. Local data remains intact; safe to retry.',
    });
    return {
      status: 'failed',
      migrationKey,
      errorCode: 'UPLOAD_ERROR',
      message: 'Migration failed mid-transfer. Local data remains untouched and retry is safe.',
    };
  }
}

/**
 * Rolls back ONLY cloud records tagged with the specified migrationKey.
 * Local browser data is NEVER modified or deleted.
 */
export async function rollbackMigration(params: {
  manifest: MigrationManifest;
  repo: MigrationRepository;
}): Promise<void> {
  const { manifest, repo } = params;
  const parentThreadIds = manifest.documents
    .filter((d) => d.collection === 'conversations')
    .map((d) => d.docId);
  const parentBriefIds = manifest.documents
    .filter((d) => d.collection === 'researchBriefs')
    .map((d) => d.docId);

  await repo.deleteByMigrationKey(manifest.migrationKey, parentThreadIds, parentBriefIds);
  await repo.updateReceipt(manifest.migrationKey, {
    status: 'rolled_back',
    errorCode: null,
  });
}
