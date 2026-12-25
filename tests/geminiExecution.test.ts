import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChatSdkOptions,
  createRequestDeadline,
  executeChatStreamWithDeadline,
  getChatDeadlineMs,
  inspectGeminiError,
  resolveTimeoutConfig,
  shouldAttemptChatFallback,
  type StreamEventLike,
} from '../server/geminiExecution.ts';

function makeStream(
  events: StreamEventLike[],
  options?: {
    delayMs?: number;
    throwAfter?: Error;
    signal?: AbortSignal;
  }
): AsyncIterable<StreamEventLike> {
  return {
    async *[Symbol.asyncIterator]() {
      for (const ev of events) {
        if (options?.signal?.aborted) {
          throw options.signal.reason ?? Object.assign(new Error('Aborted'), { name: 'AbortError' });
        }
        if (options?.delayMs) {
          await new Promise<void>((resolve, reject) => {
            const t = setTimeout(resolve, options.delayMs);
            options.signal?.addEventListener(
              'abort',
              () => {
                clearTimeout(t);
                reject(options.signal?.reason ?? Object.assign(new Error('Aborted'), { name: 'AbortError' }));
              },
              { once: true }
            );
          });
        }
        yield ev;
      }
      if (options?.throwAfter) {
        throw options.throwAfter;
      }
    },
  };
}

function classifyCode(err: unknown): string {
  const diag = inspectGeminiError(err);
  if (diag.isContinuationTimeout) return 'CONTINUATION_TIMEOUT';
  if (diag.isContinuationInterrupted) return 'CONTINUATION_INTERRUPTED';
  if (diag.isTimeout) return 'TIMEOUT';
  if (diag.isAbort) return 'CLIENT_ABORTED';
  if (diag.status === 429 || /rate.?limit/i.test(diag.message)) return 'RATE_LIMIT';
  if (diag.status === 404 || /not found/i.test(diag.message)) return 'MODEL_NOT_FOUND';
  if (/network|fetch failed/i.test(diag.message)) return 'NETWORK_ERROR';
  return 'UPSTREAM_ERROR';
}

test('resolveTimeoutConfig applies safe production defaults and bounds invalid values', () => {
  const defaults = resolveTimeoutConfig({});
  assert.equal(defaults.chatTimeoutMs, 60000);
  assert.equal(defaults.chatDeepTimeoutMs, 90000);
  assert.equal(defaults.researchTimeoutMs, 60000);
  assert.equal(defaults.deepResearchTimeoutMs, 90000);
  assert.equal(defaults.jsonTimeoutMs, 45000);
  assert.equal(defaults.maxContinuationHops, 3);
  assert.equal(defaults.chatMaxRetries, 0);
  assert.equal(defaults.minFallbackBudgetMs, 10000);
  assert.equal(defaults.primaryModelTimeoutRatio, 0.7);

  assert.equal(getChatDeadlineMs('general', defaults), 60000);
  assert.equal(getChatDeadlineMs('analyze', defaults), 90000);
  assert.equal(getChatDeadlineMs('plan', defaults), 90000);
  assert.equal(getChatDeadlineMs('research', defaults), 90000);

  const clamped = resolveTimeoutConfig({
    GEMINI_CHAT_TIMEOUT_MS: '500', // below min 5000
    GEMINI_CHAT_DEEP_TIMEOUT_MS: '999999', // above max 300000
    GEMINI_RESEARCH_TIMEOUT_MS: 'not-a-number',
    GEMINI_MAX_CONTINUATION_HOPS: '20', // above max 6
    GEMINI_CHAT_MAX_RETRIES: '5', // above max 1
    GEMINI_FALLBACK_MIN_BUDGET_MS: '100', // below min 2000
  });
  assert.equal(clamped.chatTimeoutMs, 5000);
  assert.equal(clamped.chatDeepTimeoutMs, 300000);
  assert.equal(clamped.researchTimeoutMs, 60000);
  assert.equal(clamped.maxContinuationHops, 6);
  assert.equal(clamped.chatMaxRetries, 1);
  assert.equal(clamped.minFallbackBudgetMs, 2000);
});

test('createRequestDeadline tracks shared wall-clock budget across continuation hops', () => {
  let fakeNow = 1000;
  const deadline = createRequestDeadline(60000, () => fakeNow);

  assert.equal(deadline.elapsedMs(), 0);
  assert.equal(deadline.remainingMs(), 60000);
  assert.equal(deadline.isExpired(), false);
  assert.equal(deadline.hopTimeoutMs(42000), 42000);
  assert.equal(deadline.canAttemptFallback(10000), true);

  fakeNow += 25000;
  assert.equal(deadline.elapsedMs(), 25000);
  assert.equal(deadline.remainingMs(), 35000);
  assert.equal(deadline.hopTimeoutMs(42000), 35000);
  assert.equal(deadline.canAttemptFallback(10000), true);

  fakeNow += 30000;
  assert.equal(deadline.remainingMs(), 5000);
  assert.equal(deadline.hopTimeoutMs(), 5000);
  assert.equal(deadline.canAttemptFallback(10000), false);

  fakeNow += 6000;
  assert.equal(deadline.isExpired(), true);
  assert.equal(deadline.hopTimeoutMs(), 1);
});

test('buildChatSdkOptions disables hidden retries and connection retries by default', () => {
  const controller = new AbortController();
  const opts = buildChatSdkOptions(42000, controller.signal, 0);
  assert.equal(opts.timeout_ms, 42000);
  assert.equal(opts.fetch_options.signal, controller.signal);
  assert.equal(opts.retries.maxRetries, 0);
  assert.equal(opts.retries.retryConnectionErrors, false);
  assert.deepEqual(opts.retry_codes, ['500', '502', '503', '504']);
});

test('inspectGeminiError accurately classifies continuation timeouts, interruptions, timeouts, and aborts', () => {
  const contTimeout = Object.assign(
    new Error('interactions.create() timed out after 20000 ms before automatic continuation finished.'),
    { name: 'ContinuationTimeoutError', continuationToken: 'tok_secret_123' }
  );
  const d1 = inspectGeminiError(contTimeout);
  assert.equal(d1.isContinuationTimeout, true);
  assert.equal(d1.isTimeout, true);
  assert.equal(d1.isAbort, false);
  assert.equal(d1.hasContinuationToken, true);
  assert.equal(d1.continuationToken, 'tok_secret_123');

  const contInterrupted = Object.assign(
    new Error('Automatic continuation of the stream was interrupted'),
    { name: 'ContinuationInterruptedError', continuationToken: 'tok_resume_456', interactionId: 'int_1' }
  );
  const d2 = inspectGeminiError(contInterrupted);
  assert.equal(d2.isContinuationInterrupted, true);
  assert.equal(d2.isContinuationTimeout, false);
  assert.equal(d2.continuationToken, 'tok_resume_456');
  assert.equal(d2.interactionId, 'int_1');

  const apiTimeout = Object.assign(new Error('The operation was aborted due to timeout'), {
    name: 'APIConnectionError',
    cause: Object.assign(new Error('timeout'), { name: 'TimeoutError' }),
  });
  const d3 = inspectGeminiError(apiTimeout);
  assert.equal(d3.isTimeout, true);
  assert.equal(d3.isAbort, false);
  assert.equal(d3.causeName, 'TimeoutError');

  const clientAbort = Object.assign(new Error('CLIENT_ABORTED'), { name: 'AbortError' });
  const d4 = inspectGeminiError(clientAbort);
  assert.equal(d4.isAbort, true);
  assert.equal(d4.isTimeout, false);
});

test('executeChatStreamWithDeadline handles normal streaming chat cleanly', async () => {
  const config = resolveTimeoutConfig({});
  const deadline = createRequestDeadline(config.chatTimeoutMs);
  const clientController = new AbortController();
  const chunks: string[] = [];
  let seenMaxRetries: number | undefined;

  const result = await executeChatStreamWithDeadline({
    candidates: ['gemini-helium', 'gemini-3.5-flash-lite'],
    primaryModel: 'gemini-helium',
    deadline,
    config,
    clientAbortSignal: clientController.signal,
    isClientAborted: () => clientController.signal.aborted,
    classifyErrorCode: classifyCode,
    createStream: async ({ maxRetries }) => {
      seenMaxRetries = maxRetries;
      return makeStream([
        { event_type: 'interaction.created', interaction: { id: 'i1' } },
        { event_type: 'step.delta', delta: { type: 'text', text: 'Hello ' } },
        { event_type: 'step.delta', delta: { type: 'text', text: 'world.' } },
        { event_type: 'interaction.completed', interaction: { id: 'i1', status: 'completed' } },
      ]);
    },
    onTextDelta: (text) => chunks.push(text),
  });

  assert.equal(seenMaxRetries, 0);
  assert.equal(result.emittedText, true);
  assert.equal(result.aborted, false);
  assert.equal(result.completedNaturally, true);
  assert.equal(result.usedModel, 'gemini-helium');
  assert.equal(result.hopCount, 1);
  assert.equal(chunks.join(''), 'Hello world.');
});

test('executeChatStreamWithDeadline completes multi-hop requires_continuation with continuation_token', async () => {
  const config = resolveTimeoutConfig({});
  const deadline = createRequestDeadline(60000);
  const clientController = new AbortController();
  const tokensPassed: Array<string | undefined> = [];
  const chunks: string[] = [];

  const result = await executeChatStreamWithDeadline({
    candidates: ['gemini-helium'],
    primaryModel: 'gemini-helium',
    deadline,
    config,
    clientAbortSignal: clientController.signal,
    isClientAborted: () => false,
    classifyErrorCode: classifyCode,
    createStream: async ({ continuationToken }) => {
      tokensPassed.push(continuationToken);
      if (!continuationToken) {
        return makeStream([
          {
            event_type: 'interaction.completed',
            interaction: {
              id: 'i1',
              status: 'requires_continuation',
              continuation_token: 'tok_hop_1',
            },
          },
        ]);
      }
      return makeStream([
        { event_type: 'step.delta', delta: { type: 'text', text: 'Continued answer.' } },
        { event_type: 'interaction.completed', interaction: { id: 'i2', status: 'completed' } },
      ]);
    },
    onTextDelta: (text) => chunks.push(text),
  });

  assert.deepEqual(tokensPassed, [undefined, 'tok_hop_1']);
  assert.equal(result.emittedText, true);
  assert.equal(result.completedNaturally, true);
  assert.equal(chunks.join(''), 'Continued answer.');
});

test('executeChatStreamWithDeadline enforces continuation hop limit', async () => {
  const config = resolveTimeoutConfig({ GEMINI_MAX_CONTINUATION_HOPS: '2' });
  const deadline = createRequestDeadline(60000);
  const clientController = new AbortController();

  await assert.rejects(
    () =>
      executeChatStreamWithDeadline({
        candidates: ['gemini-helium'],
        primaryModel: 'gemini-helium',
        deadline,
        config,
        clientAbortSignal: clientController.signal,
        isClientAborted: () => false,
        classifyErrorCode: classifyCode,
        createStream: async () =>
          makeStream([
            { event_type: 'interaction.completed', interaction: { status: 'requires_continuation', continuation_token: 't1' } },
            { event_type: 'interaction.completed', interaction: { status: 'requires_continuation', continuation_token: 't2' } },
            { event_type: 'interaction.completed', interaction: { status: 'requires_continuation', continuation_token: 't3' } },
          ]),
        onTextDelta: () => {},
      }),
    (err: unknown) => {
      const diag = inspectGeminiError(err);
      return diag.isContinuationTimeout && /maximum hop limit/i.test(diag.message);
    }
  );
});

test('executeChatStreamWithDeadline aborts stalled attempt with ContinuationTimeoutError when deadline expires', async () => {
  const config = resolveTimeoutConfig({ GEMINI_FALLBACK_MIN_BUDGET_MS: '2000' });
  const deadline = createRequestDeadline(80);
  const clientController = new AbortController();
  let signalAborted = false;

  await assert.rejects(
    () =>
      executeChatStreamWithDeadline({
        candidates: ['gemini-helium'],
        primaryModel: 'gemini-helium',
        deadline,
        config,
        clientAbortSignal: clientController.signal,
        isClientAborted: () => false,
        classifyErrorCode: classifyCode,
        createStream: async ({ signal }) => {
          signal.addEventListener('abort', () => {
            signalAborted = true;
          });
          return makeStream(
            [{ event_type: 'step.delta', delta: { type: 'text', text: 'Too late' } }],
            { delayMs: 500, signal }
          );
        },
        onTextDelta: () => {},
      }),
    (err: unknown) => inspectGeminiError(err).isContinuationTimeout
  );

  assert.equal(signalAborted, true);
});

test('executeChatStreamWithDeadline resumes once on pre-text ContinuationInterruptedError', async () => {
  const config = resolveTimeoutConfig({ GEMINI_FALLBACK_MIN_BUDGET_MS: '2000' });
  const deadline = createRequestDeadline(15000);
  const clientController = new AbortController();
  const seenTokens: Array<string | undefined> = [];
  const chunks: string[] = [];

  const result = await executeChatStreamWithDeadline({
    candidates: ['gemini-helium'],
    primaryModel: 'gemini-helium',
    deadline,
    config,
    clientAbortSignal: clientController.signal,
    isClientAborted: () => false,
    classifyErrorCode: classifyCode,
    createStream: async ({ continuationToken, maxRetries }) => {
      seenTokens.push(continuationToken);
      if (!continuationToken) {
        return makeStream([], {
          throwAfter: Object.assign(new Error('Automatic continuation of the stream was interrupted'), {
            name: 'ContinuationInterruptedError',
            continuationToken: 'tok_resume',
          }),
        });
      }
      assert.equal(maxRetries, 0);
      return makeStream([
        { event_type: 'step.delta', delta: { type: 'text', text: 'Recovered seamlessly.' } },
      ]);
    },
    onTextDelta: (text) => chunks.push(text),
  });

  assert.deepEqual(seenTokens, [undefined, 'tok_resume']);
  assert.equal(result.emittedText, true);
  assert.equal(chunks.join(''), 'Recovered seamlessly.');
});

test('executeChatStreamWithDeadline never duplicates or falls back after partial text has streamed', async () => {
  const config = resolveTimeoutConfig({ GEMINI_FALLBACK_MIN_BUDGET_MS: '2000' });
  const deadline = createRequestDeadline(15000);
  const clientController = new AbortController();
  const chunks: string[] = [];
  const modelsTried: string[] = [];

  await assert.rejects(
    () =>
      executeChatStreamWithDeadline({
        candidates: ['gemini-helium', 'gemini-3.5-flash-lite'],
        primaryModel: 'gemini-helium',
        deadline,
        config,
        clientAbortSignal: clientController.signal,
        isClientAborted: () => false,
        classifyErrorCode: classifyCode,
        createStream: async ({ model }) => {
          modelsTried.push(model);
          return makeStream(
            [{ event_type: 'step.delta', delta: { type: 'text', text: 'Partial answer ' } }],
            {
              throwAfter: Object.assign(new Error('Automatic continuation of the stream was interrupted'), {
                name: 'ContinuationInterruptedError',
                continuationToken: 'tok_partial',
              }),
            }
          );
        },
        onTextDelta: (text) => chunks.push(text),
      }),
    (err: unknown) => inspectGeminiError(err).isContinuationInterrupted
  );

  assert.deepEqual(modelsTried, ['gemini-helium']);
  assert.equal(chunks.join(''), 'Partial answer ');
});

test('executeChatStreamWithDeadline propagates client abort without fallback or cooldown', async () => {
  const config = resolveTimeoutConfig({});
  const deadline = createRequestDeadline(15000);
  const clientController = new AbortController();
  let cooldownCalled = false;
  let signalAborted = false;

  const promise = executeChatStreamWithDeadline({
    candidates: ['gemini-helium', 'gemini-3.5-flash-lite'],
    primaryModel: 'gemini-helium',
    deadline,
    config,
    clientAbortSignal: clientController.signal,
    isClientAborted: () => clientController.signal.aborted,
    classifyErrorCode: classifyCode,
    onPrimaryCooldown: () => {
      cooldownCalled = true;
    },
    createStream: async ({ signal }) => {
      signal.addEventListener('abort', () => {
        signalAborted = true;
      });
      return makeStream([{ event_type: 'step.delta', delta: { type: 'text', text: 'Never sent' } }], {
        delayMs: 300,
        signal,
      });
    },
    onTextDelta: () => {},
  });

  setTimeout(() => clientController.abort(), 30);
  const result = await promise;

  assert.equal(result.aborted, true);
  assert.equal(result.emittedText, false);
  assert.equal(signalAborted, true);
  assert.equal(cooldownCalled, false);
});

test('executeChatStreamWithDeadline falls back pre-text when budget allows and refuses when budget is too low', async () => {
  const config = resolveTimeoutConfig({ GEMINI_FALLBACK_MIN_BUDGET_MS: '5000' });
  const deadlineWithBudget = createRequestDeadline(20000);
  const clientController = new AbortController();
  const modelsTried: string[] = [];
  const cooldownReasons: string[] = [];
  const chunks: string[] = [];

  const result = await executeChatStreamWithDeadline({
    candidates: ['gemini-helium', 'gemini-3.5-flash-lite'],
    primaryModel: 'gemini-helium',
    deadline: deadlineWithBudget,
    config,
    clientAbortSignal: clientController.signal,
    isClientAborted: () => false,
    classifyErrorCode: classifyCode,
    onPrimaryCooldown: (code) => cooldownReasons.push(code),
    createStream: async ({ model }) => {
      modelsTried.push(model);
      if (model === 'gemini-helium') {
        throw Object.assign(new Error('interactions.create() timed out before automatic continuation finished.'), {
          name: 'ContinuationTimeoutError',
        });
      }
      return makeStream([
        { event_type: 'step.delta', delta: { type: 'text', text: 'Fallback succeeded.' } },
      ]);
    },
    onTextDelta: (text) => chunks.push(text),
  });

  assert.deepEqual(modelsTried, ['gemini-helium', 'gemini-3.5-flash-lite']);
  assert.deepEqual(cooldownReasons, ['CONTINUATION_TIMEOUT']);
  assert.equal(result.usedModel, 'gemini-3.5-flash-lite');
  assert.equal(chunks.join(''), 'Fallback succeeded.');

  assert.equal(
    shouldAttemptChatFallback({
      candidateModel: 'gemini-helium',
      primaryModel: 'gemini-helium',
      emittedText: false,
      errorCode: 'CONTINUATION_TIMEOUT',
      remainingMs: 3000,
      minFallbackBudgetMs: 5000,
      hasAnotherCandidate: true,
    }),
    false
  );
});
