import { randomUUID } from 'crypto';
import { scrubSecret } from './security.ts';

export type TraceOutcome = 'live' | 'fallback_demo' | 'error' | 'aborted' | 'cooldown';

export interface StageTimings {
  validateMs?: number;
  contextMs?: number;
  providerInitMs?: number;
  upstreamConnectMs?: number;
  ttftMs?: number;
  totalMs?: number;
}

export interface RequestTraceSnapshot {
  requestId: string;
  route: string;
  startedAt: string;
  selectedModel: string | null;
  providerStatus: number | null;
  retryCount: number;
  fallbackAttempts: number;
  failureCode: string | null;
  outcome: TraceOutcome;
  stages: StageTimings;
}

export interface RequestTrace {
  readonly requestId: string;
  readonly route: string;
  readonly startedAtMs: number;
  markStage(stage: keyof StageTimings, durationMs?: number): void;
  startTimer(): () => number;
  setModel(model: string | null): void;
  setProviderStatus(status: number | null): void;
  incrementRetry(count?: number): void;
  incrementFallback(): void;
  setFailureCode(code: string | null): void;
  snapshot(outcome: TraceOutcome): RequestTraceSnapshot;
  finish(outcome: TraceOutcome): RequestTraceSnapshot;
}

const MAX_RECENT_TRACES = 60;
const recentTraces: RequestTraceSnapshot[] = [];

function roundMs(value: number): number {
  return Math.max(0, Math.round(value));
}

function recordTraceSnapshot(snap: RequestTraceSnapshot): void {
  recentTraces.push(snap);
  if (recentTraces.length > MAX_RECENT_TRACES) {
    recentTraces.splice(0, recentTraces.length - MAX_RECENT_TRACES);
  }
}

export function formatSafeTraceLog(snap: RequestTraceSnapshot): string {
  const safeFailure = snap.failureCode ? scrubSecret(snap.failureCode).slice(0, 64) : 'none';
  const safeModel = snap.selectedModel ? scrubSecret(snap.selectedModel).slice(0, 64) : 'none';
  const parts = [
    `requestId=${snap.requestId}`,
    `route=${snap.route}`,
    `outcome=${snap.outcome}`,
    `model=${safeModel}`,
    `status=${snap.providerStatus ?? 'none'}`,
    `failure=${safeFailure}`,
    `retries=${snap.retryCount}`,
    `fallbacks=${snap.fallbackAttempts}`,
    `validateMs=${snap.stages.validateMs ?? 'na'}`,
    `contextMs=${snap.stages.contextMs ?? 'na'}`,
    `providerInitMs=${snap.stages.providerInitMs ?? 'na'}`,
    `upstreamConnectMs=${snap.stages.upstreamConnectMs ?? 'na'}`,
    `ttftMs=${snap.stages.ttftMs ?? 'na'}`,
    `totalMs=${snap.stages.totalMs ?? 'na'}`,
  ];
  return `[ORBIT Perf] ${parts.join(' ')}`;
}

export function createRequestId(prefix = 'req'): string {
  return `${prefix}-${randomUUID().slice(0, 12)}`;
}

/**
 * Lightweight per-request diagnostic tracker.
 * Strictly records non-sensitive timing, status, model, retry/fallback counts,
 * and failure classification — never prompts, file contents, API keys, or tokens.
 */
export function createRequestTrace(
  route: string,
  options?: { requestId?: string; log?: (line: string) => void }
): RequestTrace {
  const requestId = options?.requestId?.trim() || createRequestId();
  const startedAtMs = Date.now();
  const startedPerf = performance.now();
  const startedAt = new Date(startedAtMs).toISOString();
  const logFn = options?.log ?? ((line: string) => console.info(line));

  let selectedModel: string | null = null;
  let providerStatus: number | null = null;
  let retryCount = 0;
  let fallbackAttempts = 0;
  let failureCode: string | null = null;
  let finalized = false;
  const stages: StageTimings = {};

  const trace: RequestTrace = {
    requestId,
    route,
    startedAtMs,
    markStage(stage, durationMs) {
      if (stages[stage] !== undefined && stage === 'ttftMs') {
        return; // keep first-token measurement immutable
      }
      stages[stage] = roundMs(
        typeof durationMs === 'number' && Number.isFinite(durationMs)
          ? durationMs
          : performance.now() - startedPerf
      );
    },
    startTimer() {
      const t0 = performance.now();
      return () => roundMs(performance.now() - t0);
    },
    setModel(model) {
      selectedModel = model;
    },
    setProviderStatus(status) {
      providerStatus = typeof status === 'number' && Number.isFinite(status) ? status : null;
    },
    incrementRetry(count = 1) {
      retryCount += Math.max(0, Math.round(count));
    },
    incrementFallback() {
      fallbackAttempts += 1;
    },
    setFailureCode(code) {
      failureCode = code;
    },
    snapshot(outcome) {
      return {
        requestId,
        route,
        startedAt,
        selectedModel,
        providerStatus,
        retryCount,
        fallbackAttempts,
        failureCode,
        outcome,
        stages: {
          ...stages,
          totalMs: stages.totalMs ?? roundMs(performance.now() - startedPerf),
        },
      };
    },
    finish(outcome) {
      const snap = trace.snapshot(outcome);
      if (!finalized) {
        finalized = true;
        stages.totalMs = snap.stages.totalMs;
        recordTraceSnapshot(snap);
        logFn(formatSafeTraceLog(snap));
      }
      return snap;
    },
  };

  return trace;
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function getPerfSummary(): {
  sampleSize: number;
  liveCount: number;
  fallbackCount: number;
  errorCount: number;
  abortedCount: number;
  avgTtftMs: number | null;
  p95TtftMs: number | null;
  avgTotalMs: number | null;
  failureCounts: Record<string, number>;
} {
  const ttfts: number[] = [];
  const totals: number[] = [];
  const failureCounts: Record<string, number> = {};
  let liveCount = 0;
  let fallbackCount = 0;
  let errorCount = 0;
  let abortedCount = 0;

  for (const t of recentTraces) {
    if (t.outcome === 'live') liveCount += 1;
    else if (t.outcome === 'fallback_demo' || t.outcome === 'cooldown') fallbackCount += 1;
    else if (t.outcome === 'error') errorCount += 1;
    else if (t.outcome === 'aborted') abortedCount += 1;

    if (typeof t.stages.ttftMs === 'number') ttfts.push(t.stages.ttftMs);
    if (typeof t.stages.totalMs === 'number') totals.push(t.stages.totalMs);
    if (t.failureCode) {
      failureCounts[t.failureCode] = (failureCounts[t.failureCode] ?? 0) + 1;
    }
  }

  const avg = (arr: number[]) =>
    arr.length === 0 ? null : Math.round(arr.reduce((sum, n) => sum + n, 0) / arr.length);

  return {
    sampleSize: recentTraces.length,
    liveCount,
    fallbackCount,
    errorCount,
    abortedCount,
    avgTtftMs: avg(ttfts),
    p95TtftMs: percentile(ttfts, 95),
    avgTotalMs: avg(totals),
    failureCounts,
  };
}

export function resetPerfSummaryForTests(): void {
  recentTraces.length = 0;
}

export type StructuredLogLevel = 'info' | 'warn' | 'error';

const FORBIDDEN_LOG_KEYS = new Set([
  'email',
  'password',
  'token',
  'idtoken',
  'authorization',
  'cookie',
  'set-cookie',
  'prompt',
  'content',
  'messagebody',
  'apikey',
  'api_key',
  'secret',
  'uid',
  'userid',
  'user_id',
]);

function sanitizeLogValue(value: unknown, depth = 0): unknown {
  if (depth > 3) return '[truncated]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'boolean' || typeof value === 'number') {
    return typeof value === 'number' && !Number.isFinite(value) ? null : value;
  }
  if (typeof value === 'string') {
    return scrubSecret(value).slice(0, 240);
  }
  if (Array.isArray(value)) {
    return value.slice(0, 12).map((item) => sanitizeLogValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_LOG_KEYS.has(k.toLowerCase())) continue;
      out[k] = sanitizeLogValue(v, depth + 1);
    }
    return out;
  }
  return String(value);
}

/**
 * Emits a structured, single-line JSON log record strictly free of secrets, tokens,
 * emails, prompts, file contents, cookies, and raw user IDs.
 */
export function logStructuredEvent(
  level: StructuredLogLevel,
  event: string,
  fields: Record<string, unknown> = {},
  sink?: (line: string) => void
): Record<string, unknown> {
  const safeEvent = scrubSecret(event).slice(0, 80);
  const safeFields = sanitizeLogValue(fields) as Record<string, unknown>;
  const record: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    service: 'orbit',
    event: safeEvent,
    ...safeFields,
  };
  const line = JSON.stringify(record);
  if (sink) {
    sink(line);
  } else if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
  return record;
}

export interface SystemObservabilitySnapshot {
  uptimeSec: number;
  memoryMb: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
    external: number;
  };
  nodeMajor: number;
  perf: ReturnType<typeof getPerfSummary>;
}

export function getSystemObservabilitySnapshot(): SystemObservabilitySnapshot {
  const mem = process.memoryUsage();
  const toMb = (bytes: number) => Math.round((bytes / (1024 * 1024)) * 10) / 10;
  const nodeMajor = Number.parseInt(process.versions.node.split('.')[0] ?? '0', 10) || 0;
  return {
    uptimeSec: Math.max(0, Math.round(process.uptime())),
    memoryMb: {
      rss: toMb(mem.rss),
      heapUsed: toMb(mem.heapUsed),
      heapTotal: toMb(mem.heapTotal),
      external: toMb(mem.external),
    },
    nodeMajor,
    perf: getPerfSummary(),
  };
}

