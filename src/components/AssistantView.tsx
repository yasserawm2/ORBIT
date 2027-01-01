import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Bookmark,
  Check,
  CheckSquare,
  Copy,
  History,
  Loader2,
  MessageSquare,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import {
  AnalyzedFile,
  AssistantMode,
  ChatMessage,
  ChatThread,
  Language,
} from '../types/orbit';
import { FormattedText } from './FormattedText';
import { OrbitDialog } from './OrbitDialog';
import { OrbitLogo } from './OrbitLogo';

interface AssistantViewProps {
  t: TranslationSchema;
  language: Language;
  threads: ChatThread[];
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  onNewChat: () => void;
  onDeleteThread: (id: string) => void;
  onTogglePinThread: (id: string) => void;
  onSendMessage: (
    prompt: string,
    mode: AssistantMode,
    attachedFile?: AnalyzedFile | null
  ) => void;
  onRegenerate: (messageId: string) => void;
  isStreaming: boolean;
  onStopStreaming: () => void;
  demoNotice?: string | null;
  onDismissDemoNotice?: () => void;
  storageWarning?: boolean;
  onDismissStorageWarning?: () => void;
  files: AnalyzedFile[];
  preselectedFileId: string | null;
  onClearPreselectedFile: () => void;
  onCopyText: (text: string) => void;
  onSaveAsNote: (title: string, content: string) => void;
  onCreateTask: (title: string, source: string) => void;
}

export function AssistantView({
  t,
  language,
  threads,
  activeThreadId,
  onSelectThread,
  onNewChat,
  onDeleteThread,
  onTogglePinThread,
  onSendMessage,
  onRegenerate,
  isStreaming,
  onStopStreaming,
  demoNotice,
  onDismissDemoNotice,
  storageWarning,
  onDismissStorageWarning,
  files,
  preselectedFileId,
  onClearPreselectedFile,
  onCopyText,
  onSaveAsNote,
  onCreateTask,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AssistantMode>('general');
  const [attachedFileId, setAttachedFileId] = useState<string | null>(preselectedFileId);
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showThreadsSheet, setShowThreadsSheet] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [threadFilter, setThreadFilter] = useState<'all' | 'pinned'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [taskedIds, setTaskedIds] = useState<Set<string>>(new Set());
  const [pendingDeleteThreadId, setPendingDeleteThreadId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const prevStreamingRef = useRef(isStreaming);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isRtl = language === 'ar';

  useEffect(() => {
    if (preselectedFileId) {
      setAttachedFileId(preselectedFileId);
      onClearPreselectedFile();
    }
  }, [preselectedFileId, onClearPreselectedFile]);

  const activeThread = threads.find((th) => th.id === activeThreadId) ?? null;
  const attachedFile = files.find((f) => f.id === attachedFileId) ?? null;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.messages.length, isStreaming]);

  useEffect(() => {
    if (prevStreamingRef.current && !isStreaming) {
      setLiveAnnouncement(t.assistant.streamingDone);
    }
    prevStreamingRef.current = isStreaming;
  }, [isStreaming, t.assistant.streamingDone]);

  useEffect(() => {
    if (!showAttachMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAttachMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAttachMenu]);

  const filteredSheetThreads = threads.filter((th) => {
    if (threadFilter === 'pinned' && !th.pinned) return false;
    const q = threadSearch.trim().toLowerCase();
    if (q && !th.title.toLowerCase().includes(q)) return false;
    return true;
  });

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const value = input.trim();
    if (!value || isStreaming) return;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    onSendMessage(value, mode, attachedFile);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleTextareaInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 148)}px`;
  };

  const handleCopy = (msg: ChatMessage) => {
    onCopyText(msg.content);
    setCopiedId(msg.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleSave = (msg: ChatMessage) => {
    const title = activeThread?.title || t.assistant.title;
    onSaveAsNote(title, msg.content);
    setSavedIds((prev) => new Set(prev).add(msg.id));
  };

  const handleAddTask = (msg: ChatMessage) => {
    const firstCleanLine =
      msg.content
        .split('\n')
        .map((l) => l.replace(/[#*`]/g, '').replace(/^[-•\d.]+\s*/, '').trim())
        .find((l) => l.length > 12) || msg.content.slice(0, 72);
    onCreateTask(firstCleanLine.slice(0, 100), activeThread?.title || t.assistant.title);
    setTaskedIds((prev) => new Set(prev).add(msg.id));
  };

  const modes: AssistantMode[] = ['general', 'research', 'analyze', 'plan'];

  return (
    <div className="flex flex-col flex-1 min-h-0 h-[calc(100dvh-48px-56px-max(0px,env(safe-area-inset-top,0px))-max(0.5rem,env(safe-area-inset-bottom,0px)))] lg:h-screen w-full min-w-0">
      <div className="sr-only" role="status" aria-live="polite">
        {liveAnnouncement}
      </div>

      {/* Full-Width Executive Studio Header Band */}
      <header className="shrink-0 orbit-section-band">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex items-center gap-3">
              <span className="hidden sm:flex w-9 h-9 rounded-xl bg-[var(--orbit-accent-tint)] items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-lg sm:text-xl font-semibold text-[var(--orbit-text)] truncate">
                  {activeThread ? activeThread.title : t.assistant.title}
                </h1>
                <p className="text-xs text-[var(--orbit-text-muted)] truncate">
                  {t.assistant.modes[mode]} · {t.assistant.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {activeThread && (
                <>
                  <button
                    type="button"
                    onClick={() => onTogglePinThread(activeThread.id)}
                    className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center transition-colors cursor-pointer orbit-focus-ring ${
                      activeThread.pinned
                        ? 'bg-[var(--orbit-accent-tint)] text-[var(--orbit-accent-soft)]'
                        : 'text-[var(--orbit-text-muted)] hover:bg-[var(--orbit-hover)] hover:text-[var(--orbit-text)]'
                    }`}
                    aria-label={activeThread.pinned ? t.assistant.unpinThread : t.assistant.pinThread}
                    title={activeThread.pinned ? t.assistant.unpinThread : t.assistant.pinThread}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteThreadId(activeThread.id)}
                    className="hidden sm:flex min-h-[38px] min-w-[38px] rounded-xl items-center justify-center text-[var(--orbit-text-muted)] hover:bg-[var(--orbit-hover)] hover:text-[var(--orbit-danger)] transition-colors cursor-pointer orbit-focus-ring"
                    aria-label={t.assistant.deleteThread}
                    title={t.assistant.deleteThread}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setShowThreadsSheet(true)}
                className="lg:hidden min-h-[38px] px-3 rounded-xl orbit-btn-secondary text-xs font-medium flex items-center gap-1.5 whitespace-nowrap cursor-pointer orbit-focus-ring"
              >
                <History className="w-4 h-4" />
                <span>{t.assistant.threads}</span>
              </button>
              <button
                type="button"
                onClick={onNewChat}
                className="min-h-[38px] px-3 rounded-xl orbit-btn-secondary text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
              >
                <Plus className="w-4 h-4" />
                <span className="hidden sm:inline">{t.assistant.newChat}</span>
              </button>
            </div>
          </div>

          {/* Integrated Mode Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex w-full sm:inline-flex sm:w-auto items-center gap-1 p-1 rounded-xl orbit-segmented overflow-x-auto">
              {modes.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`flex-1 sm:flex-none min-h-[34px] px-3.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring ${
                    mode === m
                      ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] shadow-[var(--orbit-shadow-sm)] border border-[var(--orbit-border)]'
                      : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] border border-transparent'
                  }`}
                >
                  {t.assistant.modes[m]}
                </button>
              ))}
            </div>

            {activeThread && (
              <span className="hidden sm:inline text-xs font-mono tabular-nums text-[var(--orbit-text-muted)]">
                {activeThread.messages.length}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Notice Banners */}
      {(demoNotice || storageWarning) && (
        <div className="shrink-0 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 space-y-2">
          {demoNotice && (
            <div
              role="status"
              className="rounded-xl bg-[var(--orbit-info-bg)] border border-[var(--orbit-info-border)] px-3.5 py-2.5 text-xs sm:text-[13px] text-[var(--orbit-info-text)] flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-[var(--orbit-info-accent)] shrink-0 mt-0.5" />
                <span className="leading-relaxed">{demoNotice}</span>
              </div>
              {onDismissDemoNotice && (
                <button
                  type="button"
                  onClick={onDismissDemoNotice}
                  className="p-0.5 opacity-75 hover:opacity-100 shrink-0 cursor-pointer"
                  aria-label={t.common.close}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {storageWarning && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--orbit-warning-bg)] border border-[var(--orbit-warning-border)] px-3.5 py-2.5 text-xs sm:text-[13px] text-[var(--orbit-warning-text)] flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-[var(--orbit-warning-accent)] shrink-0 mt-0.5" />
                <span className="leading-relaxed">{t.assistant.storageWarning}</span>
              </div>
              {onDismissStorageWarning && (
                <button
                  type="button"
                  onClick={onDismissStorageWarning}
                  className="p-0.5 opacity-75 hover:opacity-100 shrink-0 cursor-pointer"
                  aria-label={t.common.close}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Spacious Message Canvas */}
      <div className="flex-1 overflow-y-auto orbit-scrollbar">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 h-full">
          {!activeThread || activeThread.messages.length === 0 ? (
            <div className="min-h-full flex flex-col justify-center max-w-3xl mx-auto py-8">
              <div className="inline-flex items-center gap-3">
                <span className="w-12 h-12 rounded-2xl orbit-accent-surface flex items-center justify-center shrink-0">
                  <OrbitLogo size={26} showWordmark={false} />
                </span>
                <div>
                  <p className="text-xs font-semibold tracking-[0.04em] text-[var(--orbit-accent-soft)]">
                    {t.assistant.modes[mode]}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--orbit-text)]">
                    {t.assistant.emptyTitle}
                  </h2>
                </div>
              </div>

              <p className="mt-4 text-[15px] leading-relaxed text-[var(--orbit-text-secondary)] max-w-2xl">
                {t.assistant.emptySub}
              </p>

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5 w-full">
                {t.assistant.starters.map((starter, idx) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => onSendMessage(starter, mode, attachedFile)}
                    className="group text-start p-5 rounded-2xl orbit-card-interactive flex flex-col justify-between gap-4 min-h-[108px] cursor-pointer orbit-focus-ring"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-xs font-mono tabular-nums font-semibold text-[var(--orbit-accent-soft)]">
                        0{idx + 1}
                      </span>
                      <ArrowUpRight
                        className={`w-4 h-4 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-accent-soft)] transition-colors shrink-0 ${
                          isRtl ? 'scale-x-[-1]' : ''
                        }`}
                      />
                    </div>
                    <span className="text-[14px] font-medium text-[var(--orbit-text)] leading-snug">
                      {starter}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-7 pb-6">
              {activeThread.messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const isLastAssistant = !isUser && idx === activeThread.messages.length - 1;
                return (
                  <div
                    key={msg.id}
                    className={`animate-fade-up ${isUser ? 'flex justify-end' : 'flex justify-start'}`}
                  >
                    {isUser ? (
                      <div className="max-w-[88%] sm:max-w-[74%] rounded-2xl orbit-accent-surface px-4.5 py-3.5 text-[15px] leading-[1.6] text-[var(--orbit-text)]">
                        {msg.attachedFileName && (
                          <div className="text-xs font-medium text-[var(--orbit-accent-soft)] mb-1.5 flex items-center gap-1.5">
                            <Paperclip className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{msg.attachedFileName}</span>
                          </div>
                        )}
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      </div>
                    ) : (
                      <div className="w-full max-w-3xl">
                        <div className="flex items-center gap-2.5 mb-2.5 text-xs text-[var(--orbit-text-muted)]">
                          <span className="w-6 h-6 rounded-lg bg-[var(--orbit-accent-tint)] flex items-center justify-center shrink-0">
                            <OrbitLogo size={14} showWordmark={false} />
                          </span>
                          <span className="font-semibold text-[var(--orbit-text)]">
                            {t.assistant.orbitLabel}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{t.assistant.modes[msg.mode]}</span>
                          {msg.source === 'demo' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[var(--orbit-accent-soft)] font-medium">
                                {language === 'ar' ? 'وضع تجريبي' : 'Demo Mode'}
                              </span>
                            </>
                          )}
                        </div>

                        <div className="ps-8 sm:ps-9">
                          {msg.isError ? (
                            <div className="rounded-xl bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] px-4 py-3 text-sm text-[var(--orbit-danger-text)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div className="flex items-start gap-2.5">
                                <AlertCircle className="w-4 h-4 text-[var(--orbit-danger)] shrink-0 mt-0.5" />
                                <span className="leading-relaxed">{msg.content}</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRegenerate(msg.id)}
                                className="min-h-[36px] px-3 rounded-lg bg-[var(--orbit-surface)] border border-[var(--orbit-danger-border)] hover:bg-[var(--orbit-hover)] text-xs font-medium text-[var(--orbit-text)] inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto cursor-pointer shrink-0"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>{t.assistant.regenerate}</span>
                              </button>
                            </div>
                          ) : msg.content ? (
                            <FormattedText
                              text={msg.content}
                              codeLabel={t.assistant.codeLabel}
                              copyLabel={t.assistant.copyCode}
                              copiedLabel={t.assistant.copiedCode}
                            />
                          ) : (
                            <div className="inline-flex items-center gap-2 text-sm text-[var(--orbit-text-muted)] py-1.5">
                              <Loader2 className="w-4 h-4 animate-spin text-[var(--orbit-accent-soft)]" />
                              <span>{t.assistant.thinking}</span>
                            </div>
                          )}

                          {!msg.isStreaming && !msg.isError && msg.content && (
                            <div className="mt-4 pt-3 border-t border-[var(--orbit-border)] flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleCopy(msg)}
                                className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                {copiedId === msg.id ? (
                                  <Check className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)]" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>{copiedId === msg.id ? t.assistant.copied : t.assistant.copy}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleSave(msg)}
                                className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                {savedIds.has(msg.id) ? (
                                  <Check className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)]" />
                                ) : (
                                  <Bookmark className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {savedIds.has(msg.id) ? t.assistant.savedNote : t.assistant.saveNote}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleAddTask(msg)}
                                className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                              >
                                {taskedIds.has(msg.id) ? (
                                  <Check className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)]" />
                                ) : (
                                  <CheckSquare className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {taskedIds.has(msg.id) ? t.assistant.addedTask : t.assistant.addTask}
                                </span>
                              </button>

                              {isLastAssistant && (
                                <button
                                  type="button"
                                  onClick={() => onRegenerate(msg.id)}
                                  className="min-h-[34px] px-2.5 rounded-lg text-xs font-medium text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>{t.assistant.regenerate}</span>
                                </button>
                              )}
                            </div>
                          )}

                          {isLastAssistant && !msg.isStreaming && msg.suggestions && msg.suggestions.length > 0 && (
                            <div className="mt-4 flex flex-wrap gap-2">
                              {msg.suggestions.map((suggestion) => (
                                <button
                                  key={suggestion}
                                  type="button"
                                  onClick={() => onSendMessage(suggestion, mode, attachedFile)}
                                  className="group min-h-[36px] px-3.5 py-1.5 rounded-xl orbit-btn-secondary text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] transition-colors cursor-pointer text-start inline-flex items-center gap-1.5"
                                >
                                  <span>{suggestion}</span>
                                  <ArrowUpRight
                                    className={`w-3.5 h-3.5 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-accent-soft)] shrink-0 ${
                                      isRtl ? 'scale-x-[-1]' : ''
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Elevated Docked Composer Footer */}
      <div className="shrink-0 border-t border-[var(--orbit-border)] bg-[var(--orbit-bg)] px-4 sm:px-6 lg:px-8 pt-3 pb-3.5">
        <div className="max-w-5xl mx-auto">
          {attachedFile && (
            <div className="mb-2.5 flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl orbit-accent-surface text-xs text-[var(--orbit-text)]">
              <span className="flex items-center gap-2 min-w-0">
                <Paperclip className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)] shrink-0" />
                <span className="truncate font-medium">{attachedFile.name}</span>
                <span className="text-[var(--orbit-text-muted)] shrink-0 font-mono tabular-nums">
                  · {attachedFile.wordCount} {t.files.words}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setAttachedFileId(null)}
                className="p-1 text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] cursor-pointer shrink-0 rounded-md orbit-focus-ring"
                aria-label={t.assistant.removeFile}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="relative">
            {showAttachMenu && (
              <div className="absolute bottom-full start-0 mb-2.5 w-80 max-w-[calc(100vw-2rem)] rounded-2xl orbit-surface-elevated p-2 z-20">
                <div className="flex items-center justify-between px-2.5 py-1.5 text-xs font-semibold text-[var(--orbit-text-muted)] border-b border-[var(--orbit-border)] mb-1">
                  <span>{t.assistant.chooseFile}</span>
                  <button
                    type="button"
                    onClick={() => setShowAttachMenu(false)}
                    className="text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] cursor-pointer rounded p-0.5 orbit-focus-ring"
                    aria-label={t.common.close}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                {files.length === 0 ? (
                  <p className="px-2.5 py-3 text-xs text-[var(--orbit-text-muted)]">
                    {t.assistant.noFilesToAttach}
                  </p>
                ) : (
                  <div className="max-h-52 overflow-y-auto orbit-scrollbar space-y-0.5">
                    {files.map((file) => (
                      <button
                        key={file.id}
                        type="button"
                        onClick={() => {
                          setAttachedFileId(file.id);
                          setShowAttachMenu(false);
                        }}
                        className="w-full text-start px-3 py-2.5 rounded-xl hover:bg-[var(--orbit-hover)] text-xs text-[var(--orbit-text)] flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate font-medium">{file.name}</span>
                        <span className="text-[var(--orbit-text-muted)] font-mono tabular-nums shrink-0">
                          {file.extension.toUpperCase()}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="rounded-2xl orbit-composer p-2 flex items-end gap-2"
            >
              <button
                type="button"
                onClick={() => setShowAttachMenu((v) => !v)}
                className="min-h-[42px] min-w-[42px] rounded-xl text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] flex items-center justify-center shrink-0 transition-colors cursor-pointer orbit-focus-ring"
                aria-label={t.assistant.attachFile}
                title={t.assistant.attachFile}
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={handleTextareaInput}
                onKeyDown={handleKeyDown}
                enterKeyHint="send"
                placeholder={t.assistant.inputPlaceholder}
                className="flex-1 min-w-0 max-h-[148px] resize-none bg-transparent py-2.5 px-1 text-[15px] leading-snug text-[var(--orbit-text)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none"
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onStopStreaming}
                  className="min-h-[42px] min-w-[42px] px-3.5 rounded-xl bg-[var(--orbit-elevated)] hover:bg-[var(--orbit-hover)] border border-[var(--orbit-border-strong)] text-[var(--orbit-text)] flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer orbit-focus-ring"
                  aria-label={t.assistant.stop}
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="min-h-[42px] min-w-[42px] px-4 rounded-xl orbit-btn-primary disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 shrink-0 cursor-pointer orbit-focus-ring"
                  aria-label={t.assistant.send}
                >
                  <Send className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                </button>
              )}
            </form>
          </div>

          <p className="mt-2 text-center text-[11px] text-[var(--orbit-text-muted)]">
            {t.assistant.demoDisclaimer}
          </p>
        </div>
      </div>

      {/* Mobile Threads Bottom Sheet */}
      <OrbitDialog
        open={showThreadsSheet}
        onClose={() => setShowThreadsSheet(false)}
        title={t.assistant.threads}
        closeLabel={t.common.close}
        variant="sheet"
      >
        <div className="space-y-3">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                onNewChat();
                setShowThreadsSheet(false);
              }}
              className="min-h-[42px] px-4 rounded-xl orbit-btn-primary text-xs font-medium flex items-center gap-1.5 cursor-pointer orbit-focus-ring"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.assistant.newChat}</span>
            </button>
          </div>
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--orbit-text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder={t.assistant.searchThreadsPlaceholder}
                className="w-full min-h-[42px] rounded-xl orbit-input ps-9 pe-3 text-base sm:text-xs"
              />
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl orbit-segmented w-full">
              <button
                type="button"
                onClick={() => setThreadFilter('all')}
                className={`flex-1 min-h-[38px] rounded-lg text-xs font-medium cursor-pointer orbit-focus-ring ${
                  threadFilter === 'all'
                    ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] border border-[var(--orbit-border)]'
                    : 'text-[var(--orbit-text-muted)]'
                }`}
              >
                {t.assistant.filterAll}
              </button>
              <button
                type="button"
                onClick={() => setThreadFilter('pinned')}
                className={`flex-1 min-h-[38px] rounded-lg text-xs font-medium cursor-pointer orbit-focus-ring ${
                  threadFilter === 'pinned'
                    ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] border border-[var(--orbit-border)]'
                    : 'text-[var(--orbit-text-muted)]'
                }`}
              >
                {t.assistant.filterPinned}
              </button>
            </div>
          </div>
          <div className="divide-y divide-[var(--orbit-border)] rounded-xl border border-[var(--orbit-border)] overflow-hidden">
            {filteredSheetThreads.length === 0 ? (
              <p className="px-3 py-4 text-xs text-[var(--orbit-text-muted)]">
                {t.assistant.noMatchThreads}
              </p>
            ) : (
              filteredSheetThreads.map((th) => (
                <div
                  key={th.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2 ${
                    th.id === activeThreadId
                      ? 'bg-[var(--orbit-accent-tint)] text-[var(--orbit-text)]'
                      : 'text-[var(--orbit-text-secondary)] hover:bg-[var(--orbit-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectThread(th.id);
                      setShowThreadsSheet(false);
                    }}
                    className="flex-1 min-h-[40px] text-start text-sm truncate cursor-pointer flex items-center gap-2 min-w-0 orbit-focus-ring rounded-lg"
                  >
                    {th.pinned && <Pin className="w-3 h-3 text-[var(--orbit-accent-soft)] shrink-0" />}
                    <span className="truncate">{th.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDeleteThreadId(th.id)}
                    className="min-h-[40px] min-w-[40px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] cursor-pointer shrink-0 orbit-focus-ring"
                    aria-label={t.assistant.deleteThread}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </OrbitDialog>

      {/* Safe Conversation Deletion Dialog */}
      <OrbitDialog
        open={Boolean(pendingDeleteThreadId)}
        onClose={() => setPendingDeleteThreadId(null)}
        title={t.assistant.deleteThreadConfirmTitle}
        description={t.assistant.deleteThreadConfirmBody}
        closeLabel={t.common.close}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingDeleteThreadId(null)}
              className="min-h-[42px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                if (pendingDeleteThreadId) onDeleteThread(pendingDeleteThreadId);
                setPendingDeleteThreadId(null);
              }}
              className="min-h-[42px] px-4 rounded-xl orbit-btn-danger text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.common.delete}
            </button>
          </>
        }
      />
    </div>
  );
}
