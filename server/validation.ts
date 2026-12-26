import { SERVER_CONFIG, type ServerConfig } from './config.ts';
import type {
  AssistantMode,
  AttachedFileContext,
  IncomingMessage,
  Language,
  OpenTaskInput,
  ResearchDepth,
  ResearchScope,
} from './types.ts';

const VALID_ASSISTANT_MODES: readonly AssistantMode[] = ['general', 'research', 'analyze', 'plan'];
const VALID_RESEARCH_SCOPES: readonly ResearchScope[] = [
  'all',
  'market',
  'technical',
  'academic',
  'strategy',
];

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: 400; code: 'INVALID_INPUT'; message: string };

export interface ValidatedChatRequest {
  language: Language;
  mode: AssistantMode;
  messages: IncomingMessage[];
  attachedFile: AttachedFileContext | null;
  workspaceFiles: AttachedFileContext[];
  lastUserPrompt: string;
}

export interface ValidatedResearchRequest {
  language: Language;
  query: string;
  scope: ResearchScope;
  depth: ResearchDepth;
}

export interface ValidatedFocusPlanRequest {
  language: Language;
  openTasks: OpenTaskInput[];
}

function asPlainObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Record<string, unknown>;
}

function resolveLanguage(raw: unknown): Language {
  return raw === 'ar' ? 'ar' : 'en';
}

export function sanitizeMessages(raw: unknown, config: ServerConfig = SERVER_CONFIG): IncomingMessage[] {
  if (!Array.isArray(raw)) return [];
  const valid: IncomingMessage[] = [];
  for (const item of raw) {
    if (
      typeof item === 'object' &&
      item !== null &&
      ((item as { role?: unknown }).role === 'user' || (item as { role?: unknown }).role === 'assistant') &&
      typeof (item as { content?: unknown }).content === 'string'
    ) {
      const content = (item as { content: string }).content.trim();
      if (content.length > 0) {
        valid.push({
          role: (item as { role: 'user' | 'assistant' }).role,
          content: content.slice(0, config.maxMessageChars),
        });
      }
    }
  }
  return valid.slice(-config.maxHistoryMessages);
}

export function sanitizeAttachedFile(
  raw: unknown,
  config: ServerConfig = SERVER_CONFIG
): AttachedFileContext | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.name !== 'string' || typeof obj.content !== 'string') return null;
  const name = obj.name.trim().slice(0, 180);
  if (!name) return null;
  return {
    name,
    extension: typeof obj.extension === 'string' ? obj.extension.trim().slice(0, 16) : undefined,
    content: obj.content.slice(0, config.maxFileContextChars),
    wordCount:
      typeof obj.wordCount === 'number' && Number.isFinite(obj.wordCount) && obj.wordCount >= 0
        ? Math.floor(obj.wordCount)
        : undefined,
  };
}

export function sanitizeWorkspaceFiles(
  raw: unknown,
  attachedFile: AttachedFileContext | null,
  config: ServerConfig = SERVER_CONFIG
): AttachedFileContext[] {
  if (!Array.isArray(raw)) return [];
  const attachedName = attachedFile?.name?.toLowerCase();
  const seen = new Set<string>();
  if (attachedName) seen.add(attachedName);

  const result: AttachedFileContext[] = [];
  let usedChars = 0;
  for (const item of raw) {
    if (result.length >= config.maxWorkspaceFiles) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.name !== 'string' || typeof obj.content !== 'string') continue;
    const name = obj.name.trim().slice(0, 180);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    const budget = config.maxTotalWorkspaceFileChars - usedChars;
    if (budget <= 0) break;
    const content = obj.content.slice(0, Math.min(config.maxFileContextChars, budget));
    if (!content.trim()) continue;
    seen.add(key);
    usedChars += content.length;
    result.push({
      name,
      extension: typeof obj.extension === 'string' ? obj.extension.trim().slice(0, 16) : undefined,
      content,
      wordCount:
        typeof obj.wordCount === 'number' && Number.isFinite(obj.wordCount) && obj.wordCount >= 0
          ? Math.floor(obj.wordCount)
          : undefined,
    });
  }
  return result;
}

export function validateChatRequest(
  rawBody: unknown,
  config: ServerConfig = SERVER_CONFIG
): ValidationResult<ValidatedChatRequest> {
  const body = asPlainObject(rawBody);
  const language = resolveLanguage(body.language);
  const mode: AssistantMode = VALID_ASSISTANT_MODES.includes(body.mode as AssistantMode)
    ? (body.mode as AssistantMode)
    : 'general';
  const messages = sanitizeMessages(body.messages, config);

  if (messages.length === 0) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: language === 'ar' ? 'الرسالة مطلوبة.' : 'At least one message is required.',
    };
  }

  const attachedFile = sanitizeAttachedFile(body.attachedFile, config);
  const workspaceFiles = sanitizeWorkspaceFiles(body.workspaceFiles, attachedFile, config);
  const lastUserPrompt = [...messages].reverse().find((m) => m.role === 'user')?.content ?? '';

  return {
    ok: true,
    data: {
      language,
      mode,
      messages,
      attachedFile,
      workspaceFiles,
      lastUserPrompt,
    },
  };
}

export function validateResearchRequest(
  rawBody: unknown,
  config: ServerConfig = SERVER_CONFIG
): ValidationResult<ValidatedResearchRequest> {
  const body = asPlainObject(rawBody);
  const language = resolveLanguage(body.language);
  const rawQuery = typeof body.query === 'string' ? body.query.trim() : '';
  const query = rawQuery.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').slice(0, config.maxResearchQueryChars);
  const scope: ResearchScope = VALID_RESEARCH_SCOPES.includes(body.scope as ResearchScope)
    ? (body.scope as ResearchScope)
    : 'all';
  const depth: ResearchDepth = body.depth === 'deep' ? 'deep' : 'brief';

  if (!query) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_INPUT',
      message: language === 'ar' ? 'يرجى إدخال موضوع البحث.' : 'A research topic is required.',
    };
  }

  return {
    ok: true,
    data: {
      language,
      query,
      scope,
      depth,
    },
  };
}

export function validateFocusPlanRequest(
  rawBody: unknown,
  config: ServerConfig = SERVER_CONFIG
): ValidationResult<ValidatedFocusPlanRequest> {
  const body = asPlainObject(rawBody);
  const language = resolveLanguage(body.language);
  const rawTasks = Array.isArray(body.tasks) ? body.tasks : [];

  const openTasks: OpenTaskInput[] = rawTasks
    .filter(
      (item: unknown): item is Record<string, unknown> =>
        typeof item === 'object' &&
        item !== null &&
        !Array.isArray(item) &&
        !(item as { completed?: unknown }).completed
    )
    .slice(0, config.maxTasksInput)
    .map((item) => ({
      title: String(item.title ?? '')
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .trim()
        .slice(0, config.maxTaskTitleChars),
      priority: ['low', 'medium', 'high'].includes(String(item.priority ?? 'medium'))
        ? String(item.priority ?? 'medium')
        : 'medium',
      dueDate: typeof item.dueDate === 'string' ? item.dueDate.trim().slice(0, 32) : '',
    }))
    .filter((item) => item.title.length > 0);

  return {
    ok: true,
    data: {
      language,
      openTasks,
    },
  };
}
