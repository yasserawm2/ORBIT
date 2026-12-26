import type { Language } from '../types/orbit';
import type { MigrationCollectionKey } from './migration';
import {
  resolveNoteConflictWithCopy,
  type CloudSyncStatus,
  type RuntimeConfigResponse,
  type TimestampedNote,
} from './sync';

/**
 * Approved Firestore collections allowed to synchronize.
 * File Analysis is STRICTLY EXCLUDED and rejected at runtime.
 */
export const SYNCED_COLLECTIONS: readonly MigrationCollectionKey[] = [
  'conversations',
  'messages',
  'researchBriefs',
  'researchSources',
  'tasks',
  'notes',
] as const;

export const MAX_SYNC_BATCH_LIMIT: Record<MigrationCollectionKey, number> = {
  conversations: 100,
  messages: 100,
  researchBriefs: 50,
  researchSources: 100,
  tasks: 100,
  notes: 100,
};

export interface SyncEnvelope {
  collection: MigrationCollectionKey;
  docId: string;
  parentId?: string;
  ownerId: string;
  clientUpdatedAt: number;
  deletedAt?: number | null;
  payload: Record<string, unknown>;
}

export interface SyncGateInputs {
  firebaseConfigured: boolean;
  runtimeConfig: RuntimeConfigResponse;
  userOptIn: boolean;
  activeUid: string | null;
  online: boolean;
  accountDeletionState: 'active' | 'deleting' | 'deleted' | 'unknown';
}

export function evaluateSyncGate(inputs: SyncGateInputs): {
  allowed: boolean;
  status: CloudSyncStatus;
  reason: string;
} {
  if (!inputs.firebaseConfigured) {
    return { allowed: false, status: 'config_missing', reason: 'firebase_unconfigured' };
  }
  if (!inputs.activeUid || !inputs.userOptIn || !inputs.runtimeConfig.cloudSyncEnabled) {
    return { allowed: false, status: 'local_only', reason: 'sync_disabled' };
  }
  if (inputs.accountDeletionState !== 'active') {
    return {
      allowed: false,
      status: 'permission_denied',
      reason: `deletion_state_${inputs.accountDeletionState}`,
    };
  }
  if (!inputs.online) {
    return { allowed: false, status: 'offline', reason: 'device_offline' };
  }
  return { allowed: true, status: 'cloud_connected', reason: 'ready' };
}

export function isAllowedSyncCollection(collection: string): collection is MigrationCollectionKey {
  return (SYNCED_COLLECTIONS as readonly string[]).includes(collection);
}

export interface SyncTransport {
  getDeletionState(uid: string): Promise<'active' | 'deleting' | 'deleted'>;
  pushUpsert(doc: SyncEnvelope): Promise<void>;
  pullSince(params: {
    uid: string;
    collection: MigrationCollectionKey;
    parentId?: string;
    sinceClientUpdatedAt: number;
    limit: number;
  }): Promise<SyncEnvelope[]>;
  subscribeCollection?(params: {
    uid: string;
    collection: MigrationCollectionKey;
    limit: number;
    onDocs: (docs: SyncEnvelope[]) => void;
    onError: (err: unknown) => void;
  }): () => void;
}

export interface SyncEngineState {
  status: CloudSyncStatus;
  activeUid: string | null;
  pendingCount: number;
  lastSyncedAt: number | null;
  lastError: string | null;
}

export interface SyncEngineOptions {
  transport: SyncTransport;
  language?: Language;
  createConflictId?: () => string;
  onStateChange?: (state: SyncEngineState) => void;
  onRemoteNote?: (resolved: {
    strategy: 'remote_applied' | 'local_kept' | 'conflict_copy_created';
    activeNote: TimestampedNote;
    conflictCopy?: TimestampedNote;
  }) => void;
  onRemoteDoc?: (doc: SyncEnvelope) => void;
}

function envelopeKey(doc: Pick<SyncEnvelope, 'collection' | 'docId'>): string {
  return `${doc.collection}:${doc.docId}`;
}

/**
 * Safe, bounded, optional bidirectional cloud sync coordinator.
 *
 * Security invariants:
 * - Strictly disabled whenever runtimeConfig.cloudSyncEnabled is false, userOptIn is false,
 *   Firebase is unconfigured, or account deletionState !== 'active'.
 * - Hard-rejects any collection outside the 6 approved collections (File Analysis never enters).
 * - Coalesces duplicate outbound writes offline and flushes safely on reconnect.
 * - Deduplicates inbound docs by (collection, docId, clientUpdatedAt).
 * - Protects unsaved local note edits using localized "(Local Copy)" / "(نسخة محلية)" copies.
 * - Immediately detaches all listeners and clears volatile queues on sign-out/teardown/account switch.
 */
export class OrbitSyncEngine {
  private readonly transport: SyncTransport;
  private readonly language: Language;
  private readonly createConflictId: () => string;
  private readonly onStateChange?: SyncEngineOptions['onStateChange'];
  private readonly onRemoteNote?: SyncEngineOptions['onRemoteNote'];
  private readonly onRemoteDoc?: SyncEngineOptions['onRemoteDoc'];

  private activeUid: string | null = null;
  private gate: SyncGateInputs | null = null;
  private status: CloudSyncStatus = 'local_only';
  private lastSyncedAt: number | null = null;
  private lastError: string | null = null;

  // Bounded offline write queue coalesced by (collection:docId) -> latest envelope
  private pendingWrites = new Map<string, SyncEnvelope>();
  // Seen inbound version timestamps for deduplication
  private seenVersions = new Map<string, number>();
  // Active Firestore listener unsubscribers
  private unsubscribers: Array<() => void> = [];
  // Tracked local note drafts for conflict-copy protection
  private localNoteDrafts = new Map<string, { draft: TimestampedNote; baseClientUpdatedAt: number }>();

  constructor(options: SyncEngineOptions) {
    this.transport = options.transport;
    this.language = options.language ?? 'en';
    this.createConflictId =
      options.createConflictId ??
      (() => `note-copy-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    this.onStateChange = options.onStateChange;
    this.onRemoteNote = options.onRemoteNote;
    this.onRemoteDoc = options.onRemoteDoc;
  }

  public getState(): SyncEngineState {
    return {
      status: this.status,
      activeUid: this.activeUid,
      pendingCount: this.pendingWrites.size,
      lastSyncedAt: this.lastSyncedAt,
      lastError: this.lastError,
    };
  }

  private emitState(nextStatus?: CloudSyncStatus, error: string | null = null): void {
    if (nextStatus) this.status = nextStatus;
    this.lastError = error;
    this.onStateChange?.(this.getState());
  }

  public registerLocalNoteDraft(draft: TimestampedNote, baseClientUpdatedAt: number): void {
    this.localNoteDrafts.set(draft.id, { draft, baseClientUpdatedAt });
  }

  /**
   * Starts or updates the sync engine strictly according to evaluated safety gates.
   * Switching UIDs tears down all listeners and clears volatile queues first.
   */
  public async configure(inputs: SyncGateInputs): Promise<SyncEngineState> {
    if (this.activeUid && this.activeUid !== inputs.activeUid) {
      this.stopAndClear();
    }

    this.gate = inputs;
    this.activeUid = inputs.activeUid;

    const decision = evaluateSyncGate(inputs);
    if (!decision.allowed) {
      this.detachListeners();
      this.emitState(decision.status, null);
      return this.getState();
    }

    // Double-check live account deletion lock before attaching listeners or flushing writes
    const uid = inputs.activeUid!;
    try {
      const deletionState = await this.transport.getDeletionState(uid);
      if (deletionState !== 'active') {
        this.detachListeners();
        this.pendingWrites.clear();
        this.emitState('permission_denied', `Account state is ${deletionState}`);
        return this.getState();
      }
    } catch {
      this.emitState('sync_error', 'Could not verify account status.');
      return this.getState();
    }

    this.emitState('syncing', null);
    this.attachListeners(uid);
    await this.flushPendingWrites();
    return this.getState();
  }

  /**
   * Enqueues a local mutation for bounded, coalesced upload.
   * Rejects File Analysis or any non-approved collection immediately.
   * Rejects cross-account ownerId mismatches immediately.
   */
  public async enqueueWrite(envelope: SyncEnvelope): Promise<{ queued: boolean; flushed: boolean; reason?: string }> {
    if (!isAllowedSyncCollection(envelope.collection)) {
      return { queued: false, flushed: false, reason: 'collection_forbidden' };
    }
    if (!this.activeUid || envelope.ownerId !== this.activeUid) {
      return { queued: false, flushed: false, reason: 'owner_mismatch' };
    }
    if (!this.gate || !this.gate.runtimeConfig.cloudSyncEnabled || !this.gate.userOptIn) {
      return { queued: false, flushed: false, reason: 'sync_disabled' };
    }
    if (this.gate.accountDeletionState !== 'active') {
      return { queued: false, flushed: false, reason: 'account_locked' };
    }

    // Coalesce duplicate writes by keeping the latest version per document
    const key = envelopeKey(envelope);
    const existing = this.pendingWrites.get(key);
    if (!existing || envelope.clientUpdatedAt >= existing.clientUpdatedAt) {
      this.pendingWrites.set(key, envelope);
    }

    if (!this.gate.online) {
      this.emitState('offline', null);
      return { queued: true, flushed: false, reason: 'offline_queued' };
    }

    const flushedCount = await this.flushPendingWrites();
    return { queued: true, flushed: flushedCount > 0 };
  }

  public async flushPendingWrites(): Promise<number> {
    if (!this.gate) return 0;
    const decision = evaluateSyncGate(this.gate);
    if (!decision.allowed) {
      this.emitState(decision.status, null);
      return 0;
    }

    if (this.pendingWrites.size === 0) {
      this.emitState('cloud_connected', null);
      return 0;
    }

    this.emitState('syncing', null);
    let flushed = 0;

    for (const [key, doc] of Array.from(this.pendingWrites.entries())) {
      if (doc.ownerId !== this.activeUid || !isAllowedSyncCollection(doc.collection)) {
        this.pendingWrites.delete(key);
        continue;
      }
      try {
        await this.transport.pushUpsert(doc);
        this.seenVersions.set(key, Math.max(this.seenVersions.get(key) ?? 0, doc.clientUpdatedAt));
        this.pendingWrites.delete(key);
        flushed += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'sync_write_failed';
        const lower = msg.toLowerCase();
        if (lower.includes('permission')) {
          this.emitState('permission_denied', 'Cloud write denied by security rules.');
          return flushed;
        }
        if (lower.includes('quota') || lower.includes('resource-exhausted')) {
          this.emitState('quota_exceeded', 'Daily Firestore quota reached. Changes kept locally.');
          return flushed;
        }
        this.emitState('sync_error', 'Sync paused after transient error. Pending writes kept safely.');
        return flushed;
      }
    }

    this.lastSyncedAt = Date.now();
    this.emitState('cloud_connected', null);
    return flushed;
  }

  public async pullCollection(
    collection: MigrationCollectionKey,
    sinceClientUpdatedAt = 0,
    parentId?: string
  ): Promise<SyncEnvelope[]> {
    if (!this.gate || !isAllowedSyncCollection(collection)) return [];
    const decision = evaluateSyncGate(this.gate);
    if (!decision.allowed || !this.activeUid) return [];

    const limit = MAX_SYNC_BATCH_LIMIT[collection];
    const docs = await this.transport.pullSince({
      uid: this.activeUid,
      collection,
      parentId,
      sinceClientUpdatedAt,
      limit,
    });
    return this.handleInboundDocs(docs);
  }

  private handleInboundDocs(docs: SyncEnvelope[]): SyncEnvelope[] {
    const accepted: SyncEnvelope[] = [];
    for (const doc of docs) {
      if (!isAllowedSyncCollection(doc.collection)) continue;
      if (!this.activeUid || doc.ownerId !== this.activeUid) continue;

      const key = envelopeKey(doc);
      const lastSeen = this.seenVersions.get(key) ?? -1;
      if (doc.clientUpdatedAt <= lastSeen) {
        continue; // Deduplicate unchanged/stale versions
      }
      this.seenVersions.set(key, doc.clientUpdatedAt);
      accepted.push(doc);

      if (doc.collection === 'notes' && this.onRemoteNote) {
        const remoteNote: TimestampedNote = {
          id: doc.docId,
          title: String(doc.payload.title ?? ''),
          content: String(doc.payload.content ?? ''),
          category: (doc.payload.category as TimestampedNote['category']) ?? 'general',
          updatedAt: String(doc.payload.updatedAt ?? new Date(doc.clientUpdatedAt).toISOString()),
          clientUpdatedAt: doc.clientUpdatedAt,
        };
        const tracked = this.localNoteDrafts.get(doc.docId);
        if (tracked) {
          const resolved = resolveNoteConflictWithCopy({
            localDraft: tracked.draft,
            baseClientUpdatedAt: tracked.baseClientUpdatedAt,
            remoteNote,
            language: this.language,
            createId: this.createConflictId,
          });
          this.onRemoteNote(resolved);
        } else {
          this.onRemoteNote({ strategy: 'remote_applied', activeNote: remoteNote });
        }
      }

      this.onRemoteDoc?.(doc);
    }
    if (accepted.length > 0) {
      this.lastSyncedAt = Date.now();
    }
    return accepted;
  }

  private attachListeners(uid: string): void {
    this.detachListeners();
    if (!this.transport.subscribeCollection) return;

    const topLevel: MigrationCollectionKey[] = ['conversations', 'researchBriefs', 'tasks', 'notes'];
    for (const collection of topLevel) {
      const unsub = this.transport.subscribeCollection({
        uid,
        collection,
        limit: MAX_SYNC_BATCH_LIMIT[collection],
        onDocs: (docs) => {
          this.handleInboundDocs(docs);
        },
        onError: (err) => {
          const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
          if (msg.includes('permission')) {
            this.detachListeners();
            this.emitState('permission_denied', 'Listener denied by security rules.');
          } else if (msg.includes('quota') || msg.includes('resource-exhausted')) {
            this.emitState('quota_exceeded', 'Daily Firestore quota reached. Switched to local mode.');
          } else {
            this.emitState('sync_error', 'Realtime sync interrupted.');
          }
        },
      });
      this.unsubscribers.push(unsub);
    }
  }

  private detachListeners(): void {
    for (const unsub of this.unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore teardown errors
      }
    }
    this.unsubscribers = [];
  }

  public stopAndClear(): void {
    this.detachListeners();
    this.pendingWrites.clear();
    this.seenVersions.clear();
    this.localNoteDrafts.clear();
    this.activeUid = null;
    this.gate = null;
    this.lastSyncedAt = null;
    this.emitState('local_only', null);
  }
}
