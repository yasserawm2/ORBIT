import {
  AnalyzedFile,
  AssistantMode,
  Language,
  ResearchBrief,
  ResearchDepth,
  ResearchScope,
  SmartTask,
} from '../types/orbit';

type OrbitAuthTokenProvider = () => Promise<string | null>;

let authTokenProvider: OrbitAuthTokenProvider | null = null;

/**
 * Registers an in-memory Firebase ID token provider so authenticated requests send
 * Authorization: Bearer <idToken> without ever persisting tokens in Web Storage.
 */
export function setOrbitAuthTokenProvider(provider: OrbitAuthTokenProvider | null): void {
  authTokenProvider = provider;
}

async function buildAiRequestHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!authTokenProvider) return headers;
  try {
    const token = await authTokenProvider();
    if (token && token.trim()) {
      headers.Authorization = `Bearer ${token.trim()}`;
    }
  } catch {
    // Let unauthenticated requests fall back cleanly only when no token could be retrieved;
    // any invalid token already attached is strictly rejected by the server with 401.
  }
  return headers;
}

export class ApiRequestError extends Error {
  readonly code: string;
  readonly status: number;
  readonly retryable: boolean;
  readonly requestId?: string;

  constructor(
    message: string,
    options?: { code?: string; status?: number; retryable?: boolean; requestId?: string }
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.code = options?.code ?? 'REQUEST_ERROR';
    this.status = options?.status ?? 500;
    this.retryable = Boolean(options?.retryable);
    this.requestId = options?.requestId;
  }
}

export interface StreamChatParams {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  mode: AssistantMode;
  language: Language;
  attachedFile?: AnalyzedFile | null;
  workspaceFiles?: AnalyzedFile[];
  signal?: AbortSignal;
  onMeta?: (meta: {
    source: 'gemini' | 'demo';
    reason?: string;
    message?: string;
    model?: string;
    requestId?: string;
  }) => void;
  onDelta: (text: string) => void;
}

const MAX_CLIENT_WORKSPACE_FILES = 6;
const MAX_CLIENT_WORKSPACE_CHARS = 24000;

function serializeWorkspaceFiles(
  files: AnalyzedFile[] | undefined,
  attachedFile: AnalyzedFile | null | undefined,
  latestUserPrompt: string
) {
  if (!Array.isArray(files) || files.length === 0) return [];
  const promptLower = latestUserPrompt.toLowerCase();
  const attachedId = attachedFile?.id;
  const attachedName = attachedFile?.name?.toLowerCase();

  const remaining = files.filter(
    (f) => f && f.id !== attachedId && (!attachedName || f.name.toLowerCase() !== attachedName)
  );

  // Prioritize files whose name or stem is mentioned in the latest prompt, preserving newest-first order otherwise
  const prioritized = [...remaining].sort((a, b) => {
    const aName = a.name.toLowerCase();
    const bName = b.name.toLowerCase();
    const aStem = aName.replace(/\.[^.]+$/, '');
    const bStem = bName.replace(/\.[^.]+$/, '');
    const aHit = promptLower.includes(aName) || (aStem.length >= 3 && promptLower.includes(aStem));
    const bHit = promptLower.includes(bName) || (bStem.length >= 3 && promptLower.includes(bStem));
    if (aHit !== bHit) return aHit ? -1 : 1;
    return 0;
  });

  const payload: Array<{
    name: string;
    extension: string;
    wordCount: number;
    isReadableText: boolean;
    content: string;
  }> = [];

  let usedChars = 0;
  for (const file of prioritized.slice(0, MAX_CLIENT_WORKSPACE_FILES)) {
    const rawContent = file.isReadableText ? file.previewText : file.summaryBullets.join('\n');
    const budget = MAX_CLIENT_WORKSPACE_CHARS - usedChars;
    if (budget <= 0) break;
    const content = rawContent.slice(0, Math.min(12000, budget));
    usedChars += content.length;
    payload.push({
      name: file.name,
      extension: file.extension,
      wordCount: file.wordCount,
      isReadableText: file.isReadableText,
      content,
    });
  }
  return payload;
}

function classifyHttpErrorMessage(status: number, language: Language): {
  code: string;
  retryable: boolean;
  message: string;
} {
  const isAr = language === 'ar';
  if (status === 401) {
    return {
      code: 'AUTH_INVALID',
      retryable: false,
      message: isAr
        ? 'انتهت صلاحية جلسة الدخول أو تعذّر التحقق منها. يرجى تسجيل الدخول مجدداً.'
        : 'Your sign-in session could not be verified or has expired. Please sign in again.',
    };
  }
  if (status === 403) {
    return {
      code: 'FORBIDDEN',
      retryable: false,
      message: isAr
        ? 'تم رفض هذا الطلب لأسباب أمنية.'
        : 'This request was rejected for security reasons.',
    };
  }
  if (status === 429) {
    return {
      code: 'RATE_LIMIT',
      retryable: true,
      message: isAr
        ? 'تم الوصول إلى حد الطلبات المؤقت (429). يرجى الانتظار قليلاً ثم المحاولة مجدداً.'
        : 'Temporary rate limit reached (429). Please wait briefly and try again.',
    };
  }
  if (status === 502) {
    return {
      code: 'BAD_GATEWAY',
      retryable: true,
      message: isAr
        ? 'حدث خلل مؤقت في بوابة الاتصال بالخادم (502). يرجى إعادة المحاولة.'
        : 'Temporary gateway error (502). Please retry.',
    };
  }
  if (status === 503) {
    return {
      code: 'SERVICE_UNAVAILABLE',
      retryable: true,
      message: isAr
        ? 'الخدمة غير متاحة مؤقتاً بسبب الضغط المرتفع (503). يرجى إعادة المحاولة بعد لحظات.'
        : 'The service is temporarily unavailable due to high demand (503). Please retry shortly.',
    };
  }
  if (status === 504) {
    return {
      code: 'GATEWAY_TIMEOUT',
      retryable: true,
      message: isAr
        ? 'انتهت مهلة انتظار الاستجابة من الخادم (504). يرجى إعادة المحاولة.'
        : 'The server gateway timed out (504). Please retry.',
    };
  }
  return {
    code: status >= 500 ? 'PROVIDER_INTERNAL_ERROR' : 'REQUEST_ERROR',
    retryable: status >= 500,
    message: isAr
      ? 'تعذّر الاتصال بخادم الذكاء الاصطناعي حالياً. يرجى المحاولة مجدداً.'
      : 'Unable to reach the AI server right now. Please try again.',
  };
}

export async function consumeOrbitChatSseStream(
  body: ReadableStream<Uint8Array>,
  language: Language,
  handlers: {
    onMeta?: StreamChatParams['onMeta'];
    onDelta: StreamChatParams['onDelta'];
  }
): Promise<{
  source: 'gemini' | 'demo';
  notice?: string;
  model?: string;
  requestId?: string;
}> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let resolvedSource: 'gemini' | 'demo' = 'gemini';
  let resolvedNotice: string | undefined;
  let resolvedModel: string | undefined;
  let resolvedRequestId: string | undefined;
  let seenDelta = false;
  let seenDone = false;
  let malformedEvents = 0;

  const processChunk = (chunk: string) => {
    const lines = chunk.split(/\r?\n/);
    for (const line of lines) {
      if (!line || line.startsWith(':')) continue; // SSE comment / keepalive
      if (!line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      let payload: {
        type?: string;
        source?: 'gemini' | 'demo';
        model?: string;
        reason?: string;
        code?: string;
        status?: number;
        retryable?: boolean;
        requestId?: string;
        text?: string;
        message?: string;
      };
      try {
        payload = JSON.parse(jsonStr);
      } catch {
        malformedEvents += 1;
        continue;
      }

      if (payload.requestId) {
        resolvedRequestId = payload.requestId;
      }

      if (payload.type === 'start') {
        continue;
      }

      if (payload.type === 'meta' && payload.source) {
        resolvedSource = payload.source;
        if (payload.model) resolvedModel = payload.model;
        if (payload.source === 'demo' && payload.message) {
          resolvedNotice = payload.message;
        }
        handlers.onMeta?.({
          source: payload.source,
          reason: payload.reason,
          message: payload.message,
          model: payload.model,
          requestId: payload.requestId,
        });
      } else if (payload.type === 'delta' && typeof payload.text === 'string' && payload.text) {
        seenDelta = true;
        handlers.onDelta(payload.text);
      } else if (payload.type === 'done') {
        seenDone = true;
        if (payload.source) resolvedSource = payload.source;
        if (payload.model) resolvedModel = payload.model;
      } else if (payload.type === 'error') {
        throw new ApiRequestError(
          payload.message ||
            (language === 'ar'
              ? 'حدث خطأ أثناء توليد الرد.'
              : 'An error occurred while generating the reply.'),
          {
            code: payload.code ?? 'STREAM_ERROR',
            status: payload.status ?? 500,
            retryable: payload.retryable ?? true,
            requestId: payload.requestId,
          }
        );
      }
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split(/\r?\n\r?\n/);
    buffer = chunks.pop() ?? '';
    for (const chunk of chunks) {
      processChunk(chunk);
    }
  }

  // Flush remaining decoded bytes and trailing event even if the stream ended without \n\n.
  buffer += decoder.decode();
  if (buffer.trim()) {
    processChunk(buffer);
  }

  if (!seenDone && !seenDelta) {
    throw new ApiRequestError(
      malformedEvents > 0
        ? language === 'ar'
          ? 'وصلت استجابة بث غير صالحة من الخادم. يرجى إعادة المحاولة.'
          : 'Received a malformed stream response from the server. Please retry.'
        : language === 'ar'
        ? 'انقطع الاتصال قبل وصول الرد من الخادم. يرجى إعادة المحاولة.'
        : 'The connection closed before a response was received. Please retry.',
      {
        code: malformedEvents > 0 ? 'MALFORMED_STREAM' : 'STREAM_INTERRUPTED',
        status: 502,
        retryable: true,
        requestId: resolvedRequestId,
      }
    );
  }

  return {
    source: resolvedSource,
    notice: resolvedNotice,
    model: resolvedModel,
    requestId: resolvedRequestId,
  };
}

export async function streamOrbitChat({
  messages,
  mode,
  language,
  attachedFile,
  workspaceFiles,
  signal,
  onMeta,
  onDelta,
}: StreamChatParams): Promise<{
  source: 'gemini' | 'demo';
  notice?: string;
  model?: string;
  requestId?: string;
}> {
  const latestUserPrompt =
    [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const headers = await buildAiRequestHeaders();
  const response = await fetch('/api/ai/chat', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    signal,
    body: JSON.stringify({
      messages,
      mode,
      language,
      attachedFile: attachedFile
        ? {
            name: attachedFile.name,
            extension: attachedFile.extension,
            wordCount: attachedFile.wordCount,
            content: attachedFile.isReadableText
              ? attachedFile.previewText
              : attachedFile.summaryBullets.join('\n'),
          }
        : null,
      workspaceFiles: serializeWorkspaceFiles(workspaceFiles, attachedFile, latestUserPrompt),
    }),
  });

  const requestId = response.headers.get('x-request-id') ?? undefined;

  if (!response.ok) {
    const fallback = classifyHttpErrorMessage(response.status, language);
    let errorMessage = fallback.message;
    let errorCode = fallback.code;
    let retryable = fallback.retryable;
    try {
      const data = (await response.json()) as {
        message?: string;
        code?: string;
        retryable?: boolean;
      };
      if (data?.message) errorMessage = data.message;
      if (data?.code) errorCode = data.code;
      if (typeof data?.retryable === 'boolean') retryable = data.retryable;
    } catch {
      // keep classified fallback message
    }
    throw new ApiRequestError(errorMessage, {
      code: errorCode,
      status: response.status,
      retryable,
      requestId,
    });
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('text/event-stream')) {
    const fallback = classifyHttpErrorMessage(response.status >= 400 ? response.status : 502, language);
    throw new ApiRequestError(
      language === 'ar'
        ? 'أعاد الخادم استجابة غير متوقعة بدلاً من بث مباشر. يرجى إعادة المحاولة أو تحديث الصفحة.'
        : 'The server returned an unexpected response instead of a live stream. Please retry or reload the page.',
      {
        code: 'INVALID_CONTENT_TYPE',
        status: response.status,
        retryable: fallback.retryable,
        requestId,
      }
    );
  }

  if (!response.body) {
    throw new ApiRequestError(
      language === 'ar'
        ? 'استجابة البث غير متوفرة من الخادم.'
        : 'Streaming response body is unavailable.',
      { code: 'EMPTY_STREAM', status: 502, retryable: true, requestId }
    );
  }

  return consumeOrbitChatSseStream(response.body, language, { onMeta, onDelta });
}

export async function requestResearchBrief(params: {
  query: string;
  scope: ResearchScope;
  depth: ResearchDepth;
  language: Language;
  signal?: AbortSignal;
}): Promise<{ brief: ResearchBrief; source: 'gemini' | 'demo'; notice?: string }> {
  const { signal, ...body } = params;
  const headers = await buildAiRequestHeaders();
  const response = await fetch('/api/ai/research', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    signal,
    body: JSON.stringify(body),
  });

  const requestId = response.headers.get('x-request-id') ?? undefined;
  const data = (await response.json().catch(() => ({}))) as {
    brief?: ResearchBrief;
    source?: 'gemini' | 'demo';
    notice?: string;
    message?: string;
    code?: string;
    retryable?: boolean;
  };

  if (!response.ok || !data.brief) {
    const fallback = classifyHttpErrorMessage(response.status, params.language);
    throw new ApiRequestError(
      data?.message ||
        (response.ok
          ? params.language === 'ar'
            ? 'أعاد الخادم استجابة غير مكتملة للبحث. يرجى إعادة المحاولة.'
            : 'The server returned an incomplete research response. Please retry.'
          : fallback.message),
      {
        code: data?.code ?? fallback.code,
        status: response.status,
        retryable: typeof data?.retryable === 'boolean' ? data.retryable : fallback.retryable,
        requestId,
      }
    );
  }

  const normalizedSummary = String(data.brief.summary ?? '').trim().toLowerCase();
  const normalizedQuery = params.query.trim().toLowerCase();
  const hasFindings = Array.isArray(data.brief.findings) && data.brief.findings.length > 0;
  if (
    !normalizedSummary ||
    normalizedSummary === normalizedQuery ||
    normalizedSummary.length < 25 ||
    !hasFindings
  ) {
    throw new ApiRequestError(
      params.language === 'ar'
        ? 'أعاد الخادم استجابة غير مكتملة للبحث. يرجى إعادة المحاولة.'
        : 'The server returned an incomplete research response. Please retry.',
      { code: 'INVALID_RESPONSE', status: 502, retryable: true, requestId }
    );
  }

  return {
    brief: data.brief,
    source: data.source === 'demo' ? 'demo' : 'gemini',
    notice: data.notice,
  };
}

export async function requestDailyFocusPlan(
  tasks: SmartTask[],
  language: Language,
  options?: { signal?: AbortSignal }
): Promise<{ slots: string[]; source: 'gemini' | 'demo'; notice?: string }> {
  const headers = await buildAiRequestHeaders();
  const response = await fetch('/api/ai/focus-plan', {
    method: 'POST',
    credentials: 'same-origin',
    headers,
    signal: options?.signal,
    body: JSON.stringify({
      language,
      tasks: tasks.map((t) => ({
        title: t.title,
        priority: t.priority,
        dueDate: t.dueDate,
        completed: t.completed,
      })),
    }),
  });

  const requestId = response.headers.get('x-request-id') ?? undefined;
  const data = (await response.json().catch(() => ({}))) as {
    slots?: string[];
    source?: 'gemini' | 'demo';
    notice?: string;
    message?: string;
    code?: string;
    retryable?: boolean;
  };

  if (!response.ok || !Array.isArray(data.slots)) {
    const fallback = classifyHttpErrorMessage(response.status, language);
    throw new ApiRequestError(data?.message || fallback.message, {
      code: data?.code ?? fallback.code,
      status: response.status,
      retryable: typeof data?.retryable === 'boolean' ? data.retryable : fallback.retryable,
      requestId,
    });
  }

  return {
    slots: data.slots,
    source: data.source === 'demo' ? 'demo' : 'gemini',
    notice: data.notice,
  };
}
