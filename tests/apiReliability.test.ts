import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyGeminiError,
  createRequestDeadline,
  executeChatStreamWithDeadline,
  executeGeminiJsonWithDeadline,
  extractRetryAfterMs,
  isPermanentErrorCode,
  isPrimaryCooldownErrorCode,
  resolveTimeoutConfig,
  shouldAttemptChatFallback,
  type StreamEventLike,
} from '../server/geminiExecution.ts';
import { runtimeState } from '../server/runtimeState.ts';
import { createRequestTrace, formatSafeTraceLog, getPerfSummary, resetPerfSummaryForTests } from '../server/telemetry.ts';
import { ApiRequestError, consumeOrbitChatSseStream } from '../src/services/aiClient.ts';

function makeReadableStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

function makeEventStream(events: StreamEventLike[]): AsyncIterable<StreamEventLike> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const ev of events) {
        yield ev;
      }
    },
  };
}

test('classifyGeminiError distinguishes transient 429, hard quota exhaustion, 500/502/503/504, network resets, and auth errors without leaking secret names', () => {
  const rpm429 = classifyGeminiError(
    Object.assign(new Error('RESOURCE_EXHAUSTED: rate limit per minute. Retry in 12s'), { status: 429 }),
    'en'
  );
  assert.equal(rpm429.code, 'RATE_LIMIT');
  assert.equal(rpm429.status, 429);
  assert.equal(rpm429.retryable, true);
  assert.equal(rpm429.retryAfterMs, 12000);

  const hardQuota = classifyGeminiError(
    Object.assign(new Error('429 Quota exceeded for billing plan: daily limit: 0'), { status: 429 }),
    'ar'
  );
  assert.equal(hardQuota.code, 'QUOTA_EXHAUSTED');
  assert.equal(hardQuota.retryable, false);
  assert.match(hardQuota.message, /تم استنفاد/);

  const e503 = classifyGeminiError(
    Object.assign(new Error('503 gemini-helium is currently experiencing high demand'), { status: 503 }),
    'en'
  );
  assert.equal(e503.code, 'SERVICE_UNAVAILABLE');
  assert.equal(e503.status, 503);
  assert.equal(e503.retryable, true);

  const e502 = classifyGeminiError(Object.assign(new Error('Bad Gateway'), { status: 502 }), 'en');
  assert.equal(e502.code, 'BAD_GATEWAY');
  assert.equal(e502.status, 502);

  const e504 = classifyGeminiError(Object.assign(new Error('Gateway Timeout'), { status: 504 }), 'en');
  assert.equal(e504.code, 'GATEWAY_TIMEOUT');
  assert.equal(e504.status, 504);

  const e500 = classifyGeminiError(Object.assign(new Error('Internal failure'), { status: 500 }), 'en');
  assert.equal(e500.code, 'PROVIDER_INTERNAL_ERROR');
  assert.equal(e500.status, 500);

  const ePipe = classifyGeminiError(new Error('write EPIPE UND_ERR_SOCKET'), 'en');
  assert.equal(ePipe.code, 'NETWORK_ERROR');

  const e404 = classifyGeminiError(Object.assign(new Error('NOT_FOUND'), { status: 404 }), 'en', 'gemini-3.5-flash-lite');
  assert.equal(e404.code, 'MODEL_NOT_FOUND');
  assert.match(e404.message, /gemini-3\.5-flash-lite/);
  assert.doesNotMatch(e404.message, /gemini-helium/);

  const missingKey = classifyGeminiError(new Error('MISSING_API_KEY'), 'en');
  assert.equal(missingKey.code, 'MISSING_API_KEY');
  assert.doesNotMatch(missingKey.message, /GEMINI_API_KEY|Settings > Secrets/);

  const authErr = classifyGeminiError(Object.assign(new Error('API_KEY_INVALID'), { status: 401 }), 'ar');
  assert.equal(authErr.code, 'AUTH_ERROR');
  assert.doesNotMatch(authErr.message, /GEMINI_API_KEY|Settings > Secrets/);

  const abortErr = classifyGeminiError(Object.assign(new Error('CLIENT_ABORTED'), { name: 'AbortError' }), 'en');
  assert.equal(abortErr.code, 'CLIENT_ABORTED');
  assert.equal(abortErr.shouldFallback, false);
  assert.equal(abortErr.retryable, false);
});

test('extractRetryAfterMs parses numeric headers, HTTP dates, and message hints', () => {
  assert.equal(extractRetryAfterMs({ headers: new Headers({ 'Retry-After': '15' }) }), 15000);
  assert.equal(extractRetryAfterMs({ headers: { 'retry-after': '8' } }), 8000);
  assert.equal(extractRetryAfterMs(new Error('Please retry after 2500ms')), 2500);
  assert.equal(extractRetryAfterMs(new Error('Retry in 7s')), 7000);
  assert.equal(extractRetryAfterMs(new Error('generic error')), null);
});

test('shouldAttemptChatFallback falls back on 5xx and EMPTY_RESPONSE, refuses permanent errors and post-text failures', () => {
  const base = {
    candidateModel: 'gemini-helium',
    primaryModel: 'gemini-helium',
    emittedText: false,
    remainingMs: 25000,
    minFallbackBudgetMs: 10000,
    hasAnotherCandidate: true,
  };
  for (const code of ['SERVICE_UNAVAILABLE', 'BAD_GATEWAY', 'GATEWAY_TIMEOUT', 'PROVIDER_INTERNAL_ERROR', 'EMPTY_RESPONSE', 'RATE_LIMIT', 'TIMEOUT']) {
    assert.equal(shouldAttemptChatFallback({ ...base, errorCode: code }), true, `expected fallback for ${code}`);
    assert.equal(shouldAttemptChatFallback({ ...base, emittedText: true, errorCode: code }), false, `expected no post-text fallback for ${code}`);
  }
  for (const code of ['QUOTA_EXHAUSTED', 'AUTH_ERROR', 'MISSING_API_KEY', 'CLIENT_ABORTED']) {
    assert.equal(isPermanentErrorCode(code), true);
    assert.equal(shouldAttemptChatFallback({ ...base, errorCode: code }), false, `expected no fallback for permanent ${code}`);
  }
  assert.equal(isPrimaryCooldownErrorCode('SERVICE_UNAVAILABLE'), true);
  assert.equal(isPrimaryCooldownErrorCode('QUOTA_EXHAUSTED'), false);
});

test('executeChatStreamWithDeadline falls back immediately on 503 and tracks primaryCapMs and fallbackAttempts', async () => {
  const config = resolveTimeoutConfig({});
  assert.equal(config.primaryModelCapMs, 12000);
  assert.equal(config.primaryDeepModelCapMs, 18000);

  const deadline = createRequestDeadline(config.chatTimeoutMs);
  const controller = new AbortController();
  const seenTimeouts: Array<{ model: string; timeoutMs: number }> = [];
  const cooldowns: string[] = [];
  const deltas: string[] = [];

  const result = await executeChatStreamWithDeadline({
    candidates: ['gemini-helium', 'gemini-3.5-flash-lite'],
    primaryModel: 'gemini-helium',
    deadline,
    config,
    primaryCapMs: config.primaryModelCapMs,
    clientAbortSignal: controller.signal,
    isClientAborted: () => false,
    classifyErrorCode: (err) => classifyGeminiError(err, 'en').code,
    onPrimaryCooldown: (code) => cooldowns.push(code),
    createStream: async ({ model, timeoutMs }) => {
      seenTimeouts.push({ model, timeoutMs });
      if (model === 'gemini-helium') {
        throw Object.assign(new Error('503 high demand'), { status: 503 });
      }
      return makeEventStream([
        { event_type: 'step.delta', delta: { type: 'text', text: 'Fallback live OK' } },
        { event_type: 'interaction.completed', interaction: { status: 'completed' } },
      ]);
    },
    onTextDelta: (text) => deltas.push(text),
  });

  assert.equal(result.usedModel, 'gemini-3.5-flash-lite');
  assert.equal(result.attempts, 2);
  assert.equal(result.fallbackAttempts, 1);
  assert.equal(deltas.join(''), 'Fallback live OK');
  assert.deepEqual(cooldowns, ['SERVICE_UNAVAILABLE']);
  assert.ok(seenTimeouts[0].timeoutMs <= 12000, `expected primary timeout <= 12000ms, got ${seenTimeouts[0].timeoutMs}`);
});

test('executeGeminiJsonWithDeadline cancels upstream fetch on timeout, skips fallback on permanent error, and recovers from 503', async () => {
  const ac = new AbortController();
  let abortedSignal = false;

  await assert.rejects(
    () =>
      executeGeminiJsonWithDeadline({
        candidates: ['gemini-helium'],
        primaryModel: 'gemini-helium',
        deadline: createRequestDeadline(50),
        minFallbackBudgetMs: 2000,
        clientAbortSignal: ac.signal,
        isClientAborted: () => false,
        classifyErrorCode: (err) => classifyGeminiError(err, 'en').code,
        invokeModel: async ({ signal }) =>
          new Promise<string>((_resolve, reject) => {
            signal.addEventListener('abort', () => {
              abortedSignal = true;
              reject(signal.reason ?? new Error('Aborted'));
            });
          }),
      }),
    (err: unknown) => classifyGeminiError(err, 'en').code === 'TIMEOUT'
  );
  assert.equal(abortedSignal, true);

  let permanentCalls = 0;
  await assert.rejects(
    () =>
      executeGeminiJsonWithDeadline({
        candidates: ['gemini-helium', 'gemini-3.5-flash-lite'],
        primaryModel: 'gemini-helium',
        deadline: createRequestDeadline(15000),
        minFallbackBudgetMs: 2000,
        clientAbortSignal: new AbortController().signal,
        isClientAborted: () => false,
        classifyErrorCode: (err) => classifyGeminiError(err, 'en').code,
        invokeModel: async () => {
          permanentCalls += 1;
          throw Object.assign(new Error('429 daily quota exceeded limit: 0'), { status: 429 });
        },
      }),
    (err: unknown) => classifyGeminiError(err, 'en').code === 'QUOTA_EXHAUSTED'
  );
  assert.equal(permanentCalls, 1);

  const recovered = await executeGeminiJsonWithDeadline({
    candidates: ['gemini-helium', 'gemini-3.5-flash-lite'],
    primaryModel: 'gemini-helium',
    deadline: createRequestDeadline(15000),
    minFallbackBudgetMs: 2000,
    clientAbortSignal: new AbortController().signal,
    isClientAborted: () => false,
    classifyErrorCode: (err) => classifyGeminiError(err, 'en').code,
    invokeModel: async ({ model }) => {
      if (model === 'gemini-helium') {
        throw Object.assign(new Error('503 overloaded'), { status: 503 });
      }
      return ['09:00 – 10:00 · Deep Focus'];
    },
  });
  assert.equal(recovered.usedModel, 'gemini-3.5-flash-lite');
  assert.equal(recovered.fallbackAttempts, 1);
  assert.deepEqual(recovered.value, ['09:00 – 10:00 · Deep Focus']);
});

test('runtimeState escalates primary cooldown on consecutive failures and resets on primary success', () => {
  runtimeState.primaryModelCooldownUntil = 0;
  runtimeState.primaryFailureStreak = 0;
  runtimeState.rateLimitCooldownUntil = 0;

  const t0 = Date.now();
  runtimeState.triggerPrimaryCooldown('SERVICE_UNAVAILABLE');
  const firstWait = runtimeState.primaryModelCooldownUntil - t0;
  runtimeState.triggerPrimaryCooldown('SERVICE_UNAVAILABLE');
  const secondWait = runtimeState.primaryModelCooldownUntil - t0;
  assert.ok(secondWait > firstWait, `expected escalated cooldown (${secondWait} > ${firstWait})`);

  runtimeState.recordSuccess('gemini-helium');
  assert.equal(runtimeState.isPrimaryCooldownActive(), false);
  assert.equal(runtimeState.primaryFailureStreak, 0);

  runtimeState.triggerRateLimitCooldown(20_000);
  assert.ok(runtimeState.getCooldownRemainingMs() >= 18_000);
  runtimeState.rateLimitCooldownUntil = 0;
});

test('consumeOrbitChatSseStream handles start/keepalive, flushes trailing buffer, detects truncated/malformed streams, and surfaces SSE errors', async () => {
  const metas: Array<{ source: string; model?: string }> = [];
  const deltas: string[] = [];

  const res = await consumeOrbitChatSseStream(
    makeReadableStream([
      'data: {"type":"start","requestId":"req-1"}\n\n',
      ': keepalive\n\n',
      'data: {"type":"meta","source":"gemini","model":"gemini-3.5-flash-lite","requestId":"req-1"}\n\n',
      'data: {"type":"delta","text":"Hello "}\n\n',
      // Intentionally omit trailing \n\n on final chunk to verify buffer flush
      'data: {"type":"delta","text":"ORBIT"}\n\ndata: {"type":"done","source":"gemini","model":"gemini-3.5-flash-lite"}',
    ]),
    'en',
    {
      onMeta: (m) => metas.push(m),
      onDelta: (t) => deltas.push(t),
    }
  );
  assert.equal(res.source, 'gemini');
  assert.equal(res.requestId, 'req-1');
  assert.equal(metas.length, 1);
  assert.equal(deltas.join(''), 'Hello ORBIT');

  await assert.rejects(
    () =>
      consumeOrbitChatSseStream(
        makeReadableStream(['data: {"type":"start","requestId":"req-2"}\n\n: keepalive\n\n']),
        'en',
        { onDelta: () => {} }
      ),
    (err: unknown) => err instanceof ApiRequestError && err.code === 'STREAM_INTERRUPTED'
  );

  await assert.rejects(
    () =>
      consumeOrbitChatSseStream(
        makeReadableStream(['data: {not-valid-json}\n\n']),
        'en',
        { onDelta: () => {} }
      ),
    (err: unknown) => err instanceof ApiRequestError && err.code === 'MALFORMED_STREAM'
  );

  await assert.rejects(
    () =>
      consumeOrbitChatSseStream(
        makeReadableStream([
          'data: {"type":"error","code":"SERVICE_UNAVAILABLE","status":503,"retryable":true,"requestId":"req-3","message":"Busy"}\n\n',
        ]),
        'en',
        { onDelta: () => {} }
      ),
    (err: unknown) =>
      err instanceof ApiRequestError &&
      err.code === 'SERVICE_UNAVAILABLE' &&
      err.status === 503 &&
      err.requestId === 'req-3'
  );
});

test('telemetry records safe per-stage timings and scrubs secrets without logging prompts or keys', () => {
  resetPerfSummaryForTests();
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'SUPER_SECRET_KEY_VALUE_987';
  const lines: string[] = [];
  try {
    const trace = createRequestTrace('/api/ai/chat', {
      requestId: 'req-test-1',
      log: (line) => lines.push(line),
    });
    trace.markStage('validateMs', 1.4);
    trace.markStage('providerInitMs', 0.2);
    trace.markStage('contextMs', 2.8);
    trace.markStage('upstreamConnectMs', 210);
    trace.markStage('ttftMs', 436);
    trace.markStage('ttftMs', 9999); // immutable after first mark
    trace.setModel('gemini-3.5-flash-lite');
    trace.setProviderStatus(200);
    trace.setFailureCode('BAD_SUPER_SECRET_KEY_VALUE_987');
    trace.incrementFallback();
    const snap = trace.finish('live');

    assert.equal(snap.stages.ttftMs, 436);
    assert.equal(lines.length, 1);
    assert.equal(lines[0].includes('SUPER_SECRET_KEY_VALUE_987'), false);
    assert.match(lines[0], /requestId=req-test-1/);
    assert.match(lines[0], /ttftMs=436/);
    assert.match(lines[0], /fallbacks=1/);
    assert.match(formatSafeTraceLog(snap), /\[ORBIT Perf\]/);

    const summary = getPerfSummary();
    assert.equal(summary.sampleSize, 1);
    assert.equal(summary.liveCount, 1);
    assert.equal(summary.avgTtftMs, 436);
    assert.equal(summary.p95TtftMs, 436);
  } finally {
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    resetPerfSummaryForTests();
  }
});
