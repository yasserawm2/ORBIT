export type ChatExecutionMode = 'general' | 'research' | 'analyze' | 'plan';

export interface GeminiTimeoutConfig {
  chatTimeoutMs: number;
  chatDeepTimeoutMs: number;
  researchTimeoutMs: number;
  deepResearchTimeoutMs: number;
  jsonTimeoutMs: number;
  maxContinuationHops: number;
  chatMaxRetries: number;
  minFallbackBudgetMs: number;
  primaryModelTimeoutRatio: number;
}

export interface RequestDeadline {
  readonly totalTimeoutMs: number;
  readonly startedAtMs: number;
  readonly deadlineMs: number;
  elapsedMs(): number;
  remainingMs(): number;
  isExpired(): boolean;
  hopTimeoutMs(capMs?: number): number;
  canAttemptFallback(minBudgetMs: number): boolean;
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed)) return fallback;
  const rounded = Math.round(parsed);
  if (rounded < min) return min;
  if (rounded > max) return max;
  return rounded;
}

export function resolveTimeoutConfig(
  env: Record<string, string | undefined> = process.env
): GeminiTimeoutConfig {
  return {
    // Bounds the ENTIRE logical streaming chat call (initial reasoning + deltas + automatic continuation hops).
    chatTimeoutMs: parseBoundedInt(env.GEMINI_CHAT_TIMEOUT_MS, 60000, 5000, 300000),
    // Deeper chat modes (analyze / plan / research) use medium thinking and longer outputs.
    chatDeepTimeoutMs: parseBoundedInt(env.GEMINI_CHAT_DEEP_TIMEOUT_MS, 90000, 10000, 300000),
    // Overall budgets for structured JSON endpoints.
    researchTimeoutMs: parseBoundedInt(env.GEMINI_RESEARCH_TIMEOUT_MS, 60000, 10000, 300000),
    deepResearchTimeoutMs: parseBoundedInt(env.GEMINI_DEEP_RESEARCH_TIMEOUT_MS, 90000, 15000, 300000),
    jsonTimeoutMs: parseBoundedInt(env.GEMINI_JSON_TIMEOUT_MS, 45000, 5000, 180000),
    maxContinuationHops: parseBoundedInt(env.GEMINI_MAX_CONTINUATION_HOPS, 3, 1, 6),
    // Default 0 hidden SDK retries on streaming chat to prevent duplicate upstream work.
    chatMaxRetries: parseBoundedInt(env.GEMINI_CHAT_MAX_RETRIES, 0, 0, 1),
    minFallbackBudgetMs: parseBoundedInt(env.GEMINI_FALLBACK_MIN_BUDGET_MS, 10000, 2000, 60000),
    // Reserve part of the shared deadline so the fallback model still has usable budget if primary stalls pre-text.
    primaryModelTimeoutRatio: 0.7,
  };
}

export function getChatDeadlineMs(mode: ChatExecutionMode, config: GeminiTimeoutConfig): number {
  return mode === 'general' ? config.chatTimeoutMs : config.chatDeepTimeoutMs;
}

export function createRequestDeadline(
  totalTimeoutMs: number,
  now: () => number = Date.now
): RequestDeadline {
  const safeTotal = Math.max(1, Math.round(totalTimeoutMs));
  const startedAtMs = now();
  const deadlineMs = startedAtMs + safeTotal;

  return {
    totalTimeoutMs: safeTotal,
    startedAtMs,
    deadlineMs,
    elapsedMs() {
      return Math.max(0, now() - startedAtMs);
    },
    remainingMs() {
      return deadlineMs - now();
    },
    isExpired() {
      return deadlineMs - now() <= 0;
    },
    hopTimeoutMs(capMs?: number) {
      const left = Math.max(1, Math.ceil(deadlineMs - now()));
      if (typeof capMs === 'number' && Number.isFinite(capMs) && capMs > 0) {
        return Math.max(1, Math.min(left, Math.ceil(capMs)));
      }
      return left;
    },
    canAttemptFallback(minBudgetMs: number) {
      return deadlineMs - now() >= minBudgetMs;
    },
  };
}

export function buildChatSdkOptions(
  timeoutMs: number,
  signal: AbortSignal,
  maxRetries: number
) {
  const safeTimeoutMs = Math.max(1, Math.ceil(timeoutMs));
  return {
    retries: {
      strategy: 'attempt-count-backoff' as const,
      backoff: {
        initialInterval: 500,
        maxInterval: 1500,
        exponent: 2,
        maxElapsedTime: 3000,
      },
      retryConnectionErrors: false,
      maxRetries: Math.max(0, Math.min(1, Math.round(maxRetries))),
    },
    retry_codes: ['500', '502', '503', '504'],
    timeout_ms: safeTimeoutMs,
    fetch_options: { signal },
  };
}

export interface ErrorDiagnostics {
  name: string;
  message: string;
  causeName: string | null;
  causeMessage: string | null;
  status: number | null;
  isContinuationTimeout: boolean;
  isContinuationInterrupted: boolean;
  isTimeout: boolean;
  isAbort: boolean;
  hasContinuationToken: boolean;
  continuationToken: string | null;
  interactionId: string | null;
}

export function inspectGeminiError(err: unknown): ErrorDiagnostics {
  const obj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
  const name = err instanceof Error ? err.name : typeof obj?.name === 'string' ? obj.name : typeof err;
  const message = err instanceof Error ? err.message : String(err ?? '');
  const cause = obj?.cause;
  const causeObj = typeof cause === 'object' && cause !== null ? (cause as Record<string, unknown>) : null;
  const causeName =
    cause instanceof Error
      ? cause.name
      : typeof causeObj?.name === 'string'
        ? causeObj.name
        : null;
  const causeMessage =
    cause instanceof Error
      ? cause.message
      : cause != null
        ? String(cause)
        : null;
  const status = typeof obj?.status === 'number' ? obj.status : null;
  const continuationToken =
    typeof obj?.continuationToken === 'string' && obj.continuationToken.trim()
      ? obj.continuationToken.trim()
      : null;
  const interactionId =
    typeof obj?.interactionId === 'string' && obj.interactionId.trim()
      ? obj.interactionId.trim()
      : null;

  const isContinuationTimeout =
    name === 'ContinuationTimeoutError' ||
    causeName === 'ContinuationTimeoutError' ||
    /ContinuationTimeoutError|before automatic continuation finished/i.test(
      `${message} ${causeMessage ?? ''}`
    );

  const isContinuationInterrupted =
    name === 'ContinuationInterruptedError' ||
    /ContinuationInterruptedError|Automatic continuation of the stream was interrupted/i.test(message);

  const combinedText = `${name} ${message} ${causeName ?? ''} ${causeMessage ?? ''}`;
  const isTimeout =
    isContinuationTimeout ||
    name === 'TimeoutError' ||
    causeName === 'TimeoutError' ||
    /timeout|ETIMEDOUT|aborted due to timeout|DeadlineExceeded/i.test(combinedText);

  const isAbort =
    !isTimeout && (name === 'AbortError' || causeName === 'AbortError' || /CLIENT_ABORTED/i.test(combinedText));

  return {
    name,
    message,
    causeName,
    causeMessage,
    status,
    isContinuationTimeout,
    isContinuationInterrupted,
    isTimeout,
    isAbort,
    hasContinuationToken: Boolean(continuationToken),
    continuationToken,
    interactionId,
  };
}

export function shouldAttemptChatFallback(params: {
  candidateModel: string;
  primaryModel: string;
  emittedText: boolean;
  errorCode: string;
  remainingMs: number;
  minFallbackBudgetMs: number;
  hasAnotherCandidate: boolean;
}): boolean {
  if (!params.hasAnotherCandidate) return false;
  if (params.candidateModel !== params.primaryModel) return false;
  // Never switch models after text has already streamed to avoid duplicate or incoherent output.
  if (params.emittedText) return false;
  if (params.remainingMs < params.minFallbackBudgetMs) return false;

  return (
    params.errorCode === 'RATE_LIMIT' ||
    params.errorCode === 'TIMEOUT' ||
    params.errorCode === 'CONTINUATION_TIMEOUT' ||
    params.errorCode === 'MODEL_NOT_FOUND' ||
    params.errorCode === 'NETWORK_ERROR'
  );
}

export interface StreamEventLike {
  event_type?: string;
  delta?: { type?: string; text?: string };
  interaction?: {
    id?: string;
    status?: string;
    continuation_token?: string;
  };
}

export interface ExecuteChatStreamParams {
  candidates: string[];
  primaryModel: string;
  deadline: RequestDeadline;
  config: GeminiTimeoutConfig;
  clientAbortSignal: AbortSignal;
  isClientAborted: () => boolean;
  createStream: (params: {
    model: string;
    timeoutMs: number;
    signal: AbortSignal;
    maxRetries: number;
    continuationToken?: string;
  }) => Promise<AsyncIterable<StreamEventLike>>;
  classifyErrorCode: (err: unknown) => string;
  onTextDelta: (text: string, model: string, isFirst: boolean) => void;
  onModelError?: (model: string, err: unknown, diagnostics: ErrorDiagnostics, hopCount: number) => void;
  onPrimaryCooldown?: (errorCode: string) => void;
}

export interface ExecuteChatStreamResult {
  emittedText: boolean;
  aborted: boolean;
  usedModel: string | null;
  hopCount: number;
  elapsedMs: number;
  lastError: unknown;
  resumableToken: string | null;
  completedNaturally: boolean;
}

export async function executeChatStreamWithDeadline(
  params: ExecuteChatStreamParams
): Promise<ExecuteChatStreamResult> {
  const {
    candidates,
    primaryModel,
    deadline,
    config,
    clientAbortSignal,
    isClientAborted,
    createStream,
    classifyErrorCode,
    onTextDelta,
    onModelError,
    onPrimaryCooldown,
  } = params;

  let emittedText = false;
  let usedModel: string | null = null;
  let lastError: unknown = null;
  let hopCount = 0;
  let resumableToken: string | null = null;
  let completedNaturally = false;

  for (let i = 0; i < candidates.length; i++) {
    const candidateModel = candidates[i];
    const hasAnotherCandidate = i < candidates.length - 1;

    if (isClientAborted() || clientAbortSignal.aborted) {
      return {
        emittedText,
        aborted: true,
        usedModel,
        hopCount,
        elapsedMs: deadline.elapsedMs(),
        lastError,
        resumableToken,
        completedNaturally: false,
      };
    }

    if (deadline.isExpired()) {
      const timeoutErr = new Error(
        `interactions.create() timed out after ${deadline.totalTimeoutMs} ms before automatic continuation finished.`
      );
      timeoutErr.name = 'ContinuationTimeoutError';
      lastError = timeoutErr;
      break;
    }

    // Reserve a slice of the overall budget for the fallback model when primary still has a backup candidate.
    const attemptCapMs =
      candidateModel === primaryModel && hasAnotherCandidate
        ? Math.max(
            config.minFallbackBudgetMs,
            Math.floor(deadline.totalTimeoutMs * config.primaryModelTimeoutRatio)
          )
        : undefined;
    const attemptTimeoutMs = deadline.hopTimeoutMs(attemptCapMs);

    const attemptController = new AbortController();
    let timedOutThisAttempt = false;
    const onClientAbort = () => {
      if (!attemptController.signal.aborted) {
        attemptController.abort(new Error('CLIENT_ABORTED'));
      }
    };
    if (clientAbortSignal.aborted) {
      onClientAbort();
    } else {
      clientAbortSignal.addEventListener('abort', onClientAbort, { once: true });
    }

    const attemptTimer = setTimeout(() => {
      timedOutThisAttempt = true;
      if (!attemptController.signal.aborted) {
        const timeoutErr = new Error(
          `interactions.create() timed out after ${attemptTimeoutMs} ms before automatic continuation finished.`
        );
        timeoutErr.name = 'ContinuationTimeoutError';
        attemptController.abort(timeoutErr);
      }
    }, attemptTimeoutMs);

    let continuationToken: string | undefined;
    let manualResumeUsed = false;

    try {
      while (true) {
        hopCount += 1;
        let seenRequiresContinuation = false;
        let latestHopToken: string | undefined;
        const callTimeoutMs = deadline.hopTimeoutMs(
          candidateModel === primaryModel && hasAnotherCandidate ? attemptCapMs : undefined
        );

        const stream = await createStream({
          model: candidateModel,
          timeoutMs: callTimeoutMs,
          signal: attemptController.signal,
          maxRetries: config.chatMaxRetries,
          continuationToken,
        });

        for await (const event of stream) {
          if (isClientAborted() || clientAbortSignal.aborted) {
            return {
              emittedText,
              aborted: true,
              usedModel,
              hopCount,
              elapsedMs: deadline.elapsedMs(),
              lastError,
              resumableToken,
              completedNaturally: false,
            };
          }

          if (event.event_type === 'interaction.created') {
            if (event.interaction?.continuation_token) {
              latestHopToken = event.interaction.continuation_token;
            }
          } else if (event.event_type === 'interaction.completed') {
            if (event.interaction?.status === 'requires_continuation') {
              seenRequiresContinuation = true;
              hopCount += 1;
              if (event.interaction.continuation_token) {
                latestHopToken = event.interaction.continuation_token;
              }
              if (hopCount > config.maxContinuationHops + 1) {
                const limitErr = new Error(
                  `Automatic continuation exceeded maximum hop limit (${config.maxContinuationHops}).`
                );
                limitErr.name = 'ContinuationTimeoutError';
                resumableToken = latestHopToken ?? null;
                throw limitErr;
              }
            } else {
              completedNaturally = true;
            }
          } else if (
            event.event_type === 'step.delta' &&
            event.delta?.type === 'text' &&
            event.delta.text
          ) {
            const isFirst = !emittedText;
            emittedText = true;
            usedModel = candidateModel;
            onTextDelta(event.delta.text, candidateModel, isFirst);
          }
        }

        // If the stream ended cleanly with a continuation_token and no text emitted yet,
        // perform at most one controlled continuation hop using the remaining shared deadline.
        if (
          !emittedText &&
          seenRequiresContinuation &&
          latestHopToken &&
          latestHopToken !== continuationToken &&
          !manualResumeUsed &&
          hopCount <= config.maxContinuationHops &&
          !deadline.isExpired()
        ) {
          manualResumeUsed = true;
          continuationToken = latestHopToken;
          continue;
        }

        if (emittedText) {
          return {
            emittedText: true,
            aborted: false,
            usedModel: candidateModel,
            hopCount,
            elapsedMs: deadline.elapsedMs(),
            lastError: null,
            resumableToken: null,
            completedNaturally: completedNaturally || !seenRequiresContinuation,
          };
        }

        lastError = new Error('EMPTY_RESPONSE');
        break;
      }
    } catch (rawErr) {
      let modelErr = rawErr;
      if (timedOutThisAttempt && !inspectGeminiError(rawErr).isTimeout) {
        const timeoutErr = new Error(
          `interactions.create() timed out after ${attemptTimeoutMs} ms before automatic continuation finished.`
        );
        timeoutErr.name = 'ContinuationTimeoutError';
        modelErr = timeoutErr;
      }

      if (isClientAborted() || clientAbortSignal.aborted) {
        return {
          emittedText,
          aborted: true,
          usedModel,
          hopCount,
          elapsedMs: deadline.elapsedMs(),
          lastError: modelErr,
          resumableToken,
          completedNaturally: false,
        };
      }

      const diag = inspectGeminiError(modelErr);
      if (diag.continuationToken) {
        resumableToken = diag.continuationToken;
      }

      // If zero text was emitted yet and the SDK returned a resumable continuation token with
      // plenty of shared deadline remaining, resume once instead of restarting from scratch.
      if (
        !emittedText &&
        diag.isContinuationInterrupted &&
        diag.continuationToken &&
        !manualResumeUsed &&
        hopCount < config.maxContinuationHops &&
        deadline.remainingMs() >= config.minFallbackBudgetMs
      ) {
        manualResumeUsed = true;
        continuationToken = diag.continuationToken;
        try {
          hopCount += 1;
          const resumedStream = await createStream({
            model: candidateModel,
            timeoutMs: deadline.hopTimeoutMs(),
            signal: attemptController.signal,
            maxRetries: 0,
            continuationToken,
          });
          for await (const event of resumedStream) {
            if (isClientAborted() || clientAbortSignal.aborted) {
              return {
                emittedText,
                aborted: true,
                usedModel,
                hopCount,
                elapsedMs: deadline.elapsedMs(),
                lastError: modelErr,
                resumableToken,
                completedNaturally: false,
              };
            }
            if (
              event.event_type === 'step.delta' &&
              event.delta?.type === 'text' &&
              event.delta.text
            ) {
              const isFirst = !emittedText;
              emittedText = true;
              usedModel = candidateModel;
              onTextDelta(event.delta.text, candidateModel, isFirst);
            }
          }
          if (emittedText) {
            return {
              emittedText: true,
              aborted: false,
              usedModel: candidateModel,
              hopCount,
              elapsedMs: deadline.elapsedMs(),
              lastError: null,
              resumableToken: null,
              completedNaturally: true,
            };
          }
        } catch (resumeErr) {
          modelErr = resumeErr;
        }
      }

      lastError = modelErr;
      onModelError?.(candidateModel, modelErr, inspectGeminiError(modelErr), hopCount);
      const errCode = classifyErrorCode(modelErr);

      if (emittedText) {
        throw modelErr;
      }

      if (candidateModel === primaryModel && (errCode === 'RATE_LIMIT' || errCode === 'TIMEOUT' || errCode === 'CONTINUATION_TIMEOUT')) {
        onPrimaryCooldown?.(errCode);
      }

      if (
        shouldAttemptChatFallback({
          candidateModel,
          primaryModel,
          emittedText,
          errorCode: errCode,
          remainingMs: deadline.remainingMs(),
          minFallbackBudgetMs: config.minFallbackBudgetMs,
          hasAnotherCandidate,
        })
      ) {
        continue;
      }

      throw modelErr;
    } finally {
      clearTimeout(attemptTimer);
      clientAbortSignal.removeEventListener('abort', onClientAbort);
    }
  }

  return {
    emittedText,
    aborted: false,
    usedModel,
    hopCount,
    elapsedMs: deadline.elapsedMs(),
    lastError,
    resumableToken,
    completedNaturally: false,
  };
}
