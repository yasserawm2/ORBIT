import type { ChatThread, Language, ResearchBrief, SmartTask, WorkspaceNote } from '../types/orbit';
import { sha256Hex, stableStringify } from './migration';

export type CloudSyncStatus =
  | 'local_only'
  | 'cloud_connected'
  | 'syncing'
  | 'offline'
  | 'sync_error'
  | 'config_missing'
  | 'permission_denied'
  | 'quota_exceeded';

export interface RuntimeConfigResponse {
  cloudSyncEnabled: boolean;
  authEnabled: boolean;
  messageEn: string;
  messageAr: string;
  revision: string;
}

export const DEFAULT_DISABLED_RUNTIME_CONFIG: RuntimeConfigResponse = {
  cloudSyncEnabled: false,
  authEnabled: true,
  messageEn: '',
  messageAr: '',
  revision: 'default',
};

/**
 * Fetches the operational runtime kill switch from the Express backend.
 * Defaults safely to disabled on first failure so cloud sync never runs unintentionally.
 */
export async function fetchRuntimeConfig(
  previous: RuntimeConfigResponse = DEFAULT_DISABLED_RUNTIME_CONFIG
): Promise<RuntimeConfigResponse> {
  try {
    const resp = await fetch('/api/config/runtime', {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) return previous;
    const data = (await resp.json()) as Partial<RuntimeConfigResponse>;
    return {
      cloudSyncEnabled: Boolean(data.cloudSyncEnabled),
      authEnabled: data.authEnabled !== false,
      messageEn: typeof data.messageEn === 'string' ? data.messageEn : '',
      messageAr: typeof data.messageAr === 'string' ? data.messageAr : '',
      revision: typeof data.revision === 'string' ? data.revision : '1',
    };
  } catch {
    return previous;
  }
}

export interface TimestampedNote extends WorkspaceNote {
  clientUpdatedAt: number;
}

export interface NoteConflictResolution {
  strategy: 'remote_applied' | 'local_kept' | 'conflict_copy_created';
  activeNote: TimestampedNote;
  conflictCopy?: TimestampedNote;
}

/**
 * Never silently overwrites unsaved local note edits.
 * Creates a localized "(Local Copy)" / "(نسخة محلية)" note if local and remote diverged.
 */
export function resolveNoteConflictWithCopy(params: {
  localDraft: TimestampedNote;
  baseClientUpdatedAt: number;
  remoteNote: TimestampedNote;
  language: Language;
  createId: () => string;
}): NoteConflictResolution {
  const { localDraft, baseClientUpdatedAt, remoteNote, language, createId } = params;
  const localDirty = localDraft.clientUpdatedAt > baseClientUpdatedAt;
  const remoteChanged = remoteNote.clientUpdatedAt > baseClientUpdatedAt;

  if (!localDirty) {
    return { strategy: 'remote_applied', activeNote: remoteNote };
  }
  if (!remoteChanged) {
    return { strategy: 'local_kept', activeNote: localDraft };
  }
  if (localDraft.title === remoteNote.title && localDraft.content === remoteNote.content) {
    return { strategy: 'remote_applied', activeNote: remoteNote };
  }

  const suffix = language === 'ar' ? '(نسخة محلية)' : '(Local Copy)';
  const conflictCopy: TimestampedNote = {
    ...localDraft,
    id: createId(),
    title: `${(localDraft.title || (language === 'ar' ? 'ملاحظة' : 'Note')).trim()} ${suffix}`.slice(
      0,
      200
    ),
    updatedAt: new Date().toISOString(),
  };

  return {
    strategy: 'conflict_copy_created',
    activeNote: remoteNote,
    conflictCopy,
  };
}

/**
 * Standard-edition free-tier-safe 30-day opportunistic tombstone cutoff.
 * Managed Firestore TTL deletes require Blaze billing, so expired soft-deletes
 * are cleaned in bounded client batches when a signed-in user is online.
 */
export const TOMBSTONE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export function getExpiredTombstoneCutoffMs(nowMs = Date.now()): number {
  return nowMs - TOMBSTONE_RETENTION_MS;
}

export interface OrbitWorkspaceExport {
  format: 'orbit-workspace-export';
  schemaVersion: 1;
  exportedAt: string;
  source: 'local' | 'cloud';
  includesFileAnalysis: false;
  counts: {
    conversations: number;
    messages: number;
    researchBriefs: number;
    tasks: number;
    notes: number;
  };
  checksumSha256: string;
  data: {
    conversations: ChatThread[];
    researchBriefs: ResearchBrief[];
    tasks: SmartTask[];
    notes: WorkspaceNote[];
  };
}

export async function buildWorkspaceExportPayload(params: {
  source: 'local' | 'cloud';
  conversations: ChatThread[];
  researchBriefs: ResearchBrief[];
  tasks: SmartTask[];
  notes: WorkspaceNote[];
}): Promise<OrbitWorkspaceExport> {
  const data = {
    conversations: params.conversations,
    researchBriefs: params.researchBriefs,
    tasks: params.tasks,
    notes: params.notes,
  };
  const checksumSha256 = await sha256Hex(stableStringify(data));
  const messagesCount = params.conversations.reduce((acc, th) => acc + th.messages.length, 0);
  return {
    format: 'orbit-workspace-export',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    source: params.source,
    includesFileAnalysis: false,
    counts: {
      conversations: params.conversations.length,
      messages: messagesCount,
      researchBriefs: params.researchBriefs.length,
      tasks: params.tasks.length,
      notes: params.notes.length,
    },
    checksumSha256,
    data,
  };
}

export async function verifyWorkspaceExportPayload(
  raw: unknown
): Promise<{ valid: boolean; reason?: string; payload?: OrbitWorkspaceExport }> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, reason: 'invalid_json_object' };
  }
  const obj = raw as Partial<OrbitWorkspaceExport>;
  if (obj.format !== 'orbit-workspace-export' || obj.schemaVersion !== 1 || !obj.data) {
    return { valid: false, reason: 'unsupported_format' };
  }
  if (obj.includesFileAnalysis !== false) {
    return { valid: false, reason: 'unexpected_file_analysis_flag' };
  }
  if (typeof obj.checksumSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(obj.checksumSha256)) {
    return { valid: false, reason: 'invalid_checksum_format' };
  }
  const actual = await sha256Hex(stableStringify(obj.data));
  if (actual !== obj.checksumSha256) {
    return { valid: false, reason: 'checksum_mismatch' };
  }
  return { valid: true, payload: obj as OrbitWorkspaceExport };
}

/**
 * Option B resumable account deletion contract.
 * Enforces: active -> deleting lock -> delete nested subcollections bottom-up ->
 * verify zero remaining docs -> write zero-PII deleted tombstone -> deleteAuthUser.
 */
export interface AccountDeletionAdapter {
  setDeletingLock(): Promise<void>;
  deleteAllMessagesAndConversations(): Promise<number>;
  deleteAllSourcesAndBriefs(): Promise<number>;
  deleteAllTasks(): Promise<number>;
  deleteAllNotes(): Promise<number>;
  deleteAllMigrations(): Promise<number>;
  countRemainingSubcollectionDocs(): Promise<number>;
  writeZeroPiiDeletedTombstone(): Promise<void>;
  deleteAuthUser(): Promise<void>;
  clearLocalFirestoreCache(): Promise<void>;
}

export async function runOptionBAccountDeletion(
  adapter: AccountDeletionAdapter
): Promise<{ ok: true; tombstoneWritten: true } | { ok: false; step: string; remaining?: number }> {
  await adapter.setDeletingLock();
  await adapter.deleteAllMessagesAndConversations();
  await adapter.deleteAllSourcesAndBriefs();
  await adapter.deleteAllTasks();
  await adapter.deleteAllNotes();
  await adapter.deleteAllMigrations();

  const remaining = await adapter.countRemainingSubcollectionDocs();
  if (remaining > 0) {
    return { ok: false, step: 'verify_zero_docs', remaining };
  }

  await adapter.writeZeroPiiDeletedTombstone();
  await adapter.deleteAuthUser();
  await adapter.clearLocalFirestoreCache();
  return { ok: true, tombstoneWritten: true };
}
