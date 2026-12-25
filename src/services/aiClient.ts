import {
  AnalyzedFile,
  AssistantMode,
  Language,
  ResearchBrief,
  ResearchDepth,
  ResearchScope,
  SmartTask,
} from '../types/orbit';

export interface StreamChatParams {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  mode: AssistantMode;
  language: Language;
  attachedFile?: AnalyzedFile | null;
  workspaceFiles?: AnalyzedFile[];
  signal?: AbortSignal;
  onMeta?: (meta: { source: 'gemini' | 'demo'; reason?: string; message?: string }) => void;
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

export async function streamOrbitChat({
  messages,
  mode,
  language,
  attachedFile,
  workspaceFiles,
  signal,
  onMeta,
  onDelta,
}: StreamChatParams): Promise<{ source: 'gemini' | 'demo'; notice?: string }> {
  const latestUserPrompt =
    [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  const response = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

  if (!response.ok) {
    let errorMessage =
      language === 'ar'
        ? 'تعذّر الاتصال بخادم Gemini. يرجى المحاولة مجدداً.'
        : 'Unable to reach the Gemini server. Please try again.';
    try {
      const data = (await response.json()) as { message?: string };
      if (data?.message) errorMessage = data.message;
    } catch {
      // keep fallback message
    }
    throw new Error(errorMessage);
  }

  const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
  if (!contentType.includes('text/event-stream')) {
    throw new Error(
      language === 'ar'
        ? 'انتهت صلاحية جلسة المتصفح أو تم حظر ملف تعريف ارتباط الأمان. يرجى إعادة تحميل الصفحة والمحاولة مجدداً.'
        : 'Your browser session expired or blocked a required security cookie. Please reload the page and try again.'
    );
  }

  if (!response.body) {
    throw new Error(
      language === 'ar'
        ? 'استجابة البث غير متوفرة من الخادم.'
        : 'Streaming response body is unavailable.'
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let resolvedSource: 'gemini' | 'demo' = 'gemini';
  let resolvedNotice: string | undefined;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split('\n\n');
    buffer = chunks.pop() ?? '';

    for (const chunk of chunks) {
      const lines = chunk.split('\n');
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        let payload: {
          type?: string;
          source?: 'gemini' | 'demo';
          reason?: string;
          text?: string;
          message?: string;
        };
        try {
          payload = JSON.parse(jsonStr);
        } catch {
          continue;
        }

        if (payload.type === 'meta' && payload.source) {
          resolvedSource = payload.source;
          if (payload.source === 'demo' && payload.message) {
            resolvedNotice = payload.message;
          }
          onMeta?.({
            source: payload.source,
            reason: payload.reason,
            message: payload.message,
          });
        } else if (payload.type === 'delta' && payload.text) {
          onDelta(payload.text);
        } else if (payload.type === 'done' && payload.source) {
          resolvedSource = payload.source;
        } else if (payload.type === 'error') {
          throw new Error(
            payload.message ||
              (language === 'ar'
                ? 'حدث خطأ أثناء توليد الرد.'
                : 'An error occurred while generating the reply.')
          );
        }
      }
    }
  }

  return { source: resolvedSource, notice: resolvedNotice };
}

export async function requestResearchBrief(params: {
  query: string;
  scope: ResearchScope;
  depth: ResearchDepth;
  language: Language;
}): Promise<{ brief: ResearchBrief; source: 'gemini' | 'demo'; notice?: string }> {
  const response = await fetch('/api/ai/research', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const data = (await response.json().catch(() => ({}))) as {
    brief?: ResearchBrief;
    source?: 'gemini' | 'demo';
    notice?: string;
    message?: string;
  };

  if (!response.ok || !data.brief) {
    throw new Error(
      data?.message ||
        (params.language === 'ar'
          ? 'تعذّر إنشاء ملخص البحث عبر Gemini.'
          : 'Unable to generate research brief via Gemini.')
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
    throw new Error(
      params.language === 'ar'
        ? 'أعاد الخادم استجابة غير مكتملة للبحث. يرجى إعادة المحاولة.'
        : 'The server returned an incomplete research response. Please retry.'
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
  language: Language
): Promise<{ slots: string[]; source: 'gemini' | 'demo'; notice?: string }> {
  const response = await fetch('/api/ai/focus-plan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

  const data = (await response.json().catch(() => ({}))) as {
    slots?: string[];
    source?: 'gemini' | 'demo';
    notice?: string;
    message?: string;
  };

  if (!response.ok || !Array.isArray(data.slots)) {
    throw new Error(
      data?.message ||
        (language === 'ar'
          ? 'تعذّر إنشاء خطة التركيز عبر Gemini.'
          : 'Unable to build focus plan via Gemini.')
    );
  }

  return {
    slots: data.slots,
    source: data.source === 'demo' ? 'demo' : 'gemini',
    notice: data.notice,
  };
}
