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
  primaryModelCapMs: number;
  primaryDeepModelCapMs: number;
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
    // Cap pre-token wait on the primary model when a backup candidate exists so upstream stalls
    // fall back in ~12-18s instead of stalling for 42-63s before the backup model starts.
    primaryModelCapMs: parseBoundedInt(env.GEMINI_PRIMARY_MODEL_CAP_MS, 12000, 3000, 90000),
    primaryDeepModelCapMs: parseBoundedInt(env.GEMINI_PRIMARY_DEEP_MODEL_CAP_MS, 18000, 5000, 120000),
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

export type ClassifiedErrorCode =
  | 'RATE_LIMIT'
  | 'QUOTA_EXHAUSTED'
  | 'MISSING_API_KEY'
  | 'AUTH_ERROR'
  | 'MODEL_NOT_FOUND'
  | 'SERVICE_UNAVAILABLE'
  | 'BAD_GATEWAY'
  | 'GATEWAY_TIMEOUT'
  | 'PROVIDER_INTERNAL_ERROR'
  | 'CONTINUATION_TIMEOUT'
  | 'CONTINUATION_INTERRUPTED'
  | 'CLIENT_ABORTED'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'EMPTY_RESPONSE'
  | 'INVALID_RESPONSE'
  | 'UPSTREAM_ERROR';

export interface ClassifiedGeminiError {
  status: number;
  code: ClassifiedErrorCode;
  retryable: boolean;
  shouldFallback: boolean;
  retryAfterMs: number | null;
  message: string;
}

export function extractRetryAfterMs(err: unknown): number | null {
  if (typeof err !== 'object' || err === null) return null;
  const obj = err as Record<string, unknown>;
  const headers = obj.headers as
    | { get?: (name: string) => string | null | undefined; [k: string]: unknown }
    | undefined;
  let rawHeader: string | null = null;
  if (headers) {
    if (typeof headers.get === 'function') {
      rawHeader = headers.get('retry-after') ?? headers.get('Retry-After') ?? null;
    } else if (typeof headers['retry-after'] === 'string') {
      rawHeader = headers['retry-after'];
    } else if (typeof headers['Retry-After'] === 'string') {
      rawHeader = headers['Retry-After'];
    }
  }
  if (rawHeader) {
    const trimmed = rawHeader.trim();
    const asSeconds = Number(trimmed);
    if (Number.isFinite(asSeconds) && asSeconds > 0) {
      return Math.min(Math.round(asSeconds * 1000), 120_000);
    }
    const asDate = Date.parse(trimmed);
    if (Number.isFinite(asDate) && asDate > Date.now()) {
      return Math.min(Math.round(asDate - Date.now()), 120_000);
    }
  }

  const msg = err instanceof Error ? err.message : '';
  const match = msg.match(/retry\s*(?:in|after)\s*(\d+(?:\.\d+)?)\s*(ms|s|sec|seconds?)?/i);
  if (match) {
    const value = Number(match[1]);
    if (Number.isFinite(value) && value > 0) {
      const unit = (match[2] ?? 's').toLowerCase();
      const ms = unit === 'ms' ? value : value * 1000;
      return Math.min(Math.round(ms), 120_000);
    }
  }
  return null;
}

export function classifyGeminiError(
  err: unknown,
  language: 'en' | 'ar',
  modelName?: string | null
): ClassifiedGeminiError {
  const diag = inspectGeminiError(err);
  const raw = diag.message;
  const combined = `${diag.name} ${raw} ${diag.causeName ?? ''} ${diag.causeMessage ?? ''}`;
  const status = diag.status;
  const isAr = language === 'ar';
  const retryAfterMs = extractRetryAfterMs(err);

  if (diag.isAbort) {
    return {
      status: 499,
      code: 'CLIENT_ABORTED',
      retryable: false,
      shouldFallback: false,
      retryAfterMs: null,
      message: isAr ? 'تم إيقاف التوليد.' : 'Generation stopped.',
    };
  }

  if (raw === 'MISSING_API_KEY') {
    return {
      status: 500,
      code: 'MISSING_API_KEY',
      retryable: false,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'الخدمة غير مُعدّة حالياً في الخادم. يعمل الوضع التجريبي الاحتياطي مؤقتاً.'
        : 'The AI service is not configured on this server right now. Demo Mode is active temporarily.',
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|invalid api key/i.test(raw)
  ) {
    return {
      status: status === 403 ? 403 : 401,
      code: 'AUTH_ERROR',
      retryable: false,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'تعذّر التحقق من صلاحية الاتصال بالخدمة حالياً. يعمل الوضع التجريبي الاحتياطي مؤقتاً.'
        : 'Unable to authenticate with the AI service right now. Demo Mode is active temporarily.',
    };
  }

  // Distinguish permanent/hard quota exhaustion (billing/daily cap) from transient RPM/TPM 429 limits.
  if (
    raw === 'COOLDOWN_429' ||
    status === 429 ||
    /RESOURCE_EXHAUSTED|rate.?limit|quota|too many requests/i.test(raw)
  ) {
    const isHardQuota =
      /quota exceeded|daily|billing|per.?day|credit|plan|exhausted.*tier|limit:\s*0\b/i.test(raw) &&
      !/per.?minute|rpm|tpm|retry in/i.test(raw);
    if (isHardQuota) {
      return {
        status: 429,
        code: 'QUOTA_EXHAUSTED',
        retryable: false,
        shouldFallback: true,
        retryAfterMs,
        message: isAr
          ? 'تم استنفاد حصة الاستخدام المسموحة لخدمة الذكاء الاصطناعي حالياً. يعمل الوضع التجريبي الاحتياطي مؤقتاً حتى تتجدد الحصة.'
          : 'AI service quota is currently exhausted. Demo Mode is active temporarily until quota resets.',
      };
    }
    return {
      status: 429,
      code: 'RATE_LIMIT',
      retryable: true,
      shouldFallback: true,
      retryAfterMs,
      message: isAr
        ? 'تم الوصول إلى حد الطلبات المؤقت (429). يعمل الوضع التجريبي الاحتياطي الآن، وسيعود ORBIT تلقائياً خلال ثوانٍ.'
        : 'Temporary AI rate limit reached (429). Demo Mode is responding for now, and ORBIT will automatically reconnect shortly.',
    };
  }

  if (status === 404 || /NOT_FOUND|model.*not found|is not found/i.test(raw)) {
    const modelLabel = modelName?.trim() || 'selected model';
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      retryable: false,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? `النموذج المطلوب (${modelLabel}) غير متاح حالياً. يعمل الوضع التجريبي الاحتياطي مؤقتاً.`
        : `The requested model (${modelLabel}) is currently unavailable. Demo Mode is active temporarily.`,
    };
  }

  if (diag.isContinuationTimeout) {
    return {
      status: 504,
      code: 'CONTINUATION_TIMEOUT',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'استغرقت استجابة الذكاء الاصطناعي الممتدة وقتاً أطول من الحد الزمني قبل اكتمالها. تم تفعيل الوضع التجريبي الاحتياطي مؤقتاً.'
        : 'The extended AI response reached its deadline before finishing. Demo Mode is active temporarily; please retry or split the request.',
    };
  }

  if (diag.isContinuationInterrupted) {
    return {
      status: 504,
      code: 'CONTINUATION_INTERRUPTED',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'انقطع استكمال الاستجابة أثناء التوليد. يرجى إعادة المحاولة لإكمال الإجابة.'
        : 'The AI stream was interrupted before completion. Please retry to finish the response.',
    };
  }

  if (status === 503 || /SERVICE_UNAVAILABLE|high demand|overloaded|unavailable/i.test(raw)) {
    return {
      status: 503,
      code: 'SERVICE_UNAVAILABLE',
      retryable: true,
      shouldFallback: true,
      retryAfterMs,
      message: isAr
        ? 'خدمة الذكاء الاصطناعي تواجه ضغطاً مرتفعاً مؤقتاً (503). تم تفعيل الوضع التجريبي الاحتياطي وسيعود الاتصال تلقائياً.'
        : 'The AI service is temporarily experiencing high demand (503). Demo Mode is responding for now and will automatically switch back.',
    };
  }

  if (status === 502 || /BAD_GATEWAY/i.test(raw)) {
    return {
      status: 502,
      code: 'BAD_GATEWAY',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'حدث خلل مؤقت في بوابة الاتصال بخدمة الذكاء الاصطناعي (502). يعمل الوضع التجريبي الاحتياطي الآن.'
        : 'A temporary upstream gateway error occurred (502). Demo Mode is responding for now.',
    };
  }

  if (status === 504 || /GATEWAY_TIMEOUT/i.test(raw)) {
    return {
      status: 504,
      code: 'GATEWAY_TIMEOUT',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'انتهت مهلة بوابة الاتصال بخدمة الذكاء الاصطناعي (504). تم تفعيل الوضع التجريبي الاحتياطي مؤقتاً.'
        : 'The upstream AI gateway timed out (504). Demo Mode is active temporarily.',
    };
  }

  if (diag.isTimeout || /timeout|ETIMEDOUT/i.test(combined)) {
    return {
      status: 504,
      code: 'TIMEOUT',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'استغرقت الاستجابة وقتاً أطول من المعتاد. تم تفعيل الوضع التجريبي الاحتياطي مؤقتاً وسيعود ORBIT تلقائياً.'
        : 'The AI service took longer than expected to respond. Demo Mode is active temporarily and will retry on your next request.',
    };
  }

  if (
    /ECONNRESET|EPIPE|ECONNREFUSED|ENOTFOUND|UND_ERR_SOCKET|ERR_STREAM_PREMATURE_CLOSE|fetch failed|network|socket hang up/i.test(
      combined
    )
  ) {
    return {
      status: 504,
      code: 'NETWORK_ERROR',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'تعذّر الاتصال بخدمة الذكاء الاصطناعي بسبب انقطاع الشبكة مؤقتاً. يعمل الوضع التجريبي الاحتياطي الآن.'
        : 'Unable to reach the AI service due to a temporary network error. Demo Mode is active for now.',
    };
  }

  if (raw === 'EMPTY_RESPONSE') {
    return {
      status: 502,
      code: 'EMPTY_RESPONSE',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'لم تُرجع الخدمة نصاً لهذا الطلب. تم عرض رد تجريبي احتياطي مؤقتاً.'
        : 'The AI service returned an empty response. Showing a Demo Mode reply for now.',
    };
  }

  if (raw === 'INVALID_JSON' || raw === 'ECHOED_RESPONSE' || raw === 'INVALID_RESPONSE') {
    return {
      status: 502,
      code: 'INVALID_RESPONSE',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'أعادت الخدمة استجابة غير مكتملة أو غير صالحة. يرجى إعادة المحاولة.'
        : 'The AI service returned an incomplete or invalid response. Please retry.',
    };
  }

  if (status === 500 || status === 501 || (status !== null && status >= 500)) {
    return {
      status: status ?? 500,
      code: 'PROVIDER_INTERNAL_ERROR',
      retryable: true,
      shouldFallback: true,
      retryAfterMs: null,
      message: isAr
        ? 'حدث خطأ داخلي مؤقت في خدمة الذكاء الاصطناعي (500). يعمل الوضع التجريبي الاحتياطي الآن.'
        : 'The AI provider encountered a temporary internal error (500). Demo Mode is responding for now.',
    };
  }

  return {
    status: status && status >= 400 && status < 600 ? status : 500,
    code: 'UPSTREAM_ERROR',
    retryable: false,
    shouldFallback: true,
    retryAfterMs: null,
    message: isAr
      ? 'الخدمة غير متاحة مؤقتاً. تم تفعيل الوضع التجريبي الاحتياطي وسيعود ORBIT تلقائياً عند الاستقرار.'
      : 'The AI service is temporarily unavailable. Demo Mode is responding for now and will automatically reconnect.',
  };
}

export function isPermanentErrorCode(code: string): boolean {
  return (
    code === 'CLIENT_ABORTED' ||
    code === 'MISSING_API_KEY' ||
    code === 'AUTH_ERROR' ||
    code === 'QUOTA_EXHAUSTED'
  );
}

export function isPrimaryCooldownErrorCode(code: string): boolean {
  return (
    code === 'RATE_LIMIT' ||
    code === 'TIMEOUT' ||
    code === 'CONTINUATION_TIMEOUT' ||
    code === 'SERVICE_UNAVAILABLE' ||
    code === 'BAD_GATEWAY' ||
    code === 'GATEWAY_TIMEOUT' ||
    code === 'PROVIDER_INTERNAL_ERROR' ||
    code === 'MODEL_NOT_FOUND'
  );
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
  if (isPermanentErrorCode(params.errorCode)) return false;

  return (
    params.errorCode === 'RATE_LIMIT' ||
    params.errorCode === 'TIMEOUT' ||
    params.errorCode === 'CONTINUATION_TIMEOUT' ||
    params.errorCode === 'MODEL_NOT_FOUND' ||
    params.errorCode === 'NETWORK_ERROR' ||
    params.errorCode === 'SERVICE_UNAVAILABLE' ||
    params.errorCode === 'BAD_GATEWAY' ||
    params.errorCode === 'GATEWAY_TIMEOUT' ||
    params.errorCode === 'PROVIDER_INTERNAL_ERROR' ||
    params.errorCode === 'EMPTY_RESPONSE' ||
    params.errorCode === 'UPSTREAM_ERROR'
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
  primaryCapMs?: number;
  createStream: (params: {
    model: string;
    timeoutMs: number;
    signal: AbortSignal;
    maxRetries: number;
    continuationToken?: string;
  }) => Promise<AsyncIterable<StreamEventLike>>;
  classifyErrorCode: (err: unknown) => string;
  onTextDelta: (text: string, model: string, isFirst: boolean) => void;
  onAttempt?: (model: string, attemptIndex: number, isFallback: boolean) => void;
  onModelError?: (model: string, err: unknown, diagnostics: ErrorDiagnostics, hopCount: number) => void;
  onPrimaryCooldown?: (errorCode: string) => void;
}

export interface ExecuteChatStreamResult {
  emittedText: boolean;
  aborted: boolean;
  usedModel: string | null;
  hopCount: number;
  attempts: number;
  fallbackAttempts: number;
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
    primaryCapMs,
    createStream,
    classifyErrorCode,
    onTextDelta,
    onAttempt,
    onModelError,
    onPrimaryCooldown,
  } = params;

  let emittedText = false;
  let usedModel: string | null = null;
  let lastError: unknown = null;
  let hopCount = 0;
  let attempts = 0;
  let fallbackAttempts = 0;
  let resumableToken: string | null = null;
  let completedNaturally = false;

  for (let i = 0; i < candidates.length; i++) {
    const candidateModel = candidates[i];
    const hasAnotherCandidate = i < candidates.length - 1;
    const isFallbackAttempt = i > 0;

    if (isClientAborted() || clientAbortSignal.aborted) {
      return {
        emittedText,
        aborted: true,
        usedModel,
        hopCount,
        attempts,
        fallbackAttempts,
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

    attempts += 1;
    if (isFallbackAttempt) fallbackAttempts += 1;
    onAttempt?.(candidateModel, i, isFallbackAttempt);

    // Reserve a slice of the overall budget (and optional explicit primaryCapMs) for the fallback
    // model when primary still has a backup candidate so stalls fail over promptly.
    const ratioCapMs = Math.max(
      config.minFallbackBudgetMs,
      Math.floor(deadline.totalTimeoutMs * config.primaryModelTimeoutRatio)
    );
    const attemptCapMs =
      candidateModel === primaryModel && hasAnotherCandidate
        ? typeof primaryCapMs === 'number' && Number.isFinite(primaryCapMs) && primaryCapMs > 0
          ? Math.max(config.minFallbackBudgetMs, Math.min(ratioCapMs, Math.floor(primaryCapMs)))
          : ratioCapMs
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
              attempts,
              fallbackAttempts,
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
              // Increment hopCount on repeated requires_continuation events within the same stream,
              // avoiding double-counting when we only transition once into a manual continuation hop.
              if (seenRequiresContinuation) {
                hopCount += 1;
              }
              seenRequiresContinuation = true;
              if (event.interaction.continuation_token) {
                latestHopToken = event.interaction.continuation_token;
              }
              if (hopCount > config.maxContinuationHops) {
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
            attempts,
            fallbackAttempts,
            elapsedMs: deadline.elapsedMs(),
            lastError: null,
            resumableToken: null,
            completedNaturally: completedNaturally || !seenRequiresContinuation,
          };
        }

        lastError = new Error('EMPTY_RESPONSE');
        if (candidateModel === primaryModel) {
          onModelError?.(candidateModel, lastError, inspectGeminiError(lastError), hopCount);
          if (
            shouldAttemptChatFallback({
              candidateModel,
              primaryModel,
              emittedText: false,
              errorCode: 'EMPTY_RESPONSE',
              remainingMs: deadline.remainingMs(),
              minFallbackBudgetMs: config.minFallbackBudgetMs,
              hasAnotherCandidate,
            })
          ) {
            continue;
          }
        }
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
          attempts,
          fallbackAttempts,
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
                attempts,
                fallbackAttempts,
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
              attempts,
              fallbackAttempts,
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

      if (candidateModel === primaryModel && isPrimaryCooldownErrorCode(errCode)) {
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
    attempts,
    fallbackAttempts,
    elapsedMs: deadline.elapsedMs(),
    lastError,
    resumableToken,
    completedNaturally: false,
  };
}

/**
 * Shared AbortSignal- and deadline-aware runner for non-streaming Gemini JSON endpoints
 * (e.g. Research Studio & Smart Tasks Focus Plan). Cancels the underlying fetch on timeout
 * or client disconnect, never retries permanent errors, and tracks fallback attempts cleanly.
 */
export async function executeGeminiJsonWithDeadline<T>(params: {
  candidates: string[];
  primaryModel: string;
  deadline: RequestDeadline;
  minFallbackBudgetMs: number;
  primaryCapMs?: number;
  clientAbortSignal: AbortSignal;
  isClientAborted: () => boolean;
  classifyErrorCode: (err: unknown) => string;
  invokeModel: (ctx: {
    model: string;
    timeoutMs: number;
    signal: AbortSignal;
    attemptIndex: number;
  }) => Promise<T>;
  onAttempt?: (model: string, attemptIndex: number, isFallback: boolean) => void;
  onModelError?: (model: string, err: unknown, errorCode: string) => void;
  onPrimaryCooldown?: (errorCode: string) => void;
}): Promise<{
  value?: T;
  usedModel: string | null;
  attempts: number;
  fallbackAttempts: number;
  aborted: boolean;
}> {
  const {
    candidates,
    primaryModel,
    deadline,
    minFallbackBudgetMs,
    primaryCapMs,
    clientAbortSignal,
    isClientAborted,
    classifyErrorCode,
    invokeModel,
    onAttempt,
    onModelError,
    onPrimaryCooldown,
  } = params;

  let attempts = 0;
  let fallbackAttempts = 0;
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidateModel = candidates[i];
    const hasAnotherCandidate = i < candidates.length - 1;

    if (isClientAborted() || clientAbortSignal.aborted) {
      return { usedModel: null, attempts, fallbackAttempts, aborted: true };
    }

    if (deadline.isExpired()) {
      const timeoutErr = new Error(
        `interactions.create() timed out after ${deadline.totalTimeoutMs} ms before response completed.`
      );
      timeoutErr.name = 'TimeoutError';
      lastError = timeoutErr;
      break;
    }

    const attemptCapMs =
      candidateModel === primaryModel && hasAnotherCandidate && primaryCapMs
        ? Math.max(minFallbackBudgetMs, Math.floor(primaryCapMs))
        : undefined;
    const timeoutMs = deadline.hopTimeoutMs(attemptCapMs);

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

    const timer = setTimeout(() => {
      timedOutThisAttempt = true;
      if (!attemptController.signal.aborted) {
        const timeoutErr = new Error(`Request timed out after ${timeoutMs} ms.`);
        timeoutErr.name = 'TimeoutError';
        attemptController.abort(timeoutErr);
      }
    }, timeoutMs);

    attempts += 1;
    if (i > 0) fallbackAttempts += 1;
    onAttempt?.(candidateModel, i, i > 0);

    try {
      const value = await invokeModel({
        model: candidateModel,
        timeoutMs,
        signal: attemptController.signal,
        attemptIndex: i,
      });
      if (isClientAborted() || clientAbortSignal.aborted) {
        return { usedModel: null, attempts, fallbackAttempts, aborted: true };
      }
      return { value, usedModel: candidateModel, attempts, fallbackAttempts, aborted: false };
    } catch (rawErr) {
      let modelErr = rawErr;
      if (timedOutThisAttempt && !inspectGeminiError(rawErr).isTimeout) {
        const timeoutErr = new Error(`Request timed out after ${timeoutMs} ms.`);
        timeoutErr.name = 'TimeoutError';
        modelErr = timeoutErr;
      }

      if (isClientAborted() || clientAbortSignal.aborted) {
        return { usedModel: null, attempts, fallbackAttempts, aborted: true };
      }

      lastError = modelErr;
      const errCode = classifyErrorCode(modelErr);
      onModelError?.(candidateModel, modelErr, errCode);

      if (candidateModel === primaryModel && isPrimaryCooldownErrorCode(errCode)) {
        onPrimaryCooldown?.(errCode);
      }

      if (isPermanentErrorCode(errCode)) {
        throw modelErr;
      }

      if (hasAnotherCandidate && deadline.remainingMs() >= minFallbackBudgetMs) {
        continue;
      }

      throw modelErr;
    } finally {
      clearTimeout(timer);
      clientAbortSignal.removeEventListener('abort', onClientAbort);
    }
  }

  throw lastError ?? new Error('EMPTY_RESPONSE');
}
