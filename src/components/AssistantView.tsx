import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckSquare,
  Copy,
  History,
  Loader2,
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
    if (!showThreadsSheet && !showAttachMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowThreadsSheet(false);
        setShowAttachMenu(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showThreadsSheet, showAttachMenu]);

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
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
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
    <div className="flex flex-col h-[calc(100dvh-56px-62px-max(0px,env(safe-area-inset-top,0px))-max(0.5rem,env(safe-area-inset-bottom,0px)))] lg:h-screen w-full max-w-4xl mx-auto">
      {/* Top Workspace Toolbar */}
      <div className="shrink-0 px-4 sm:px-6 lg:px-8 pt-4 pb-3 border-b border-[#94A3B8]/12 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-semibold text-[#F4F7FC] truncate">
            {activeThread ? activeThread.title : t.assistant.title}
          </h1>
          <p className="text-xs text-[#8696B4] truncate">
            {t.assistant.modes[mode]} · {t.assistant.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeThread && (
            <button
              type="button"
              onClick={() => onTogglePinThread(activeThread.id)}
              className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                activeThread.pinned
                  ? 'bg-[#1D2B4D] text-[#A78BFA]'
                  : 'text-[#8696B4] hover:bg-[#121B33] hover:text-[#E2E8F0]'
              }`}
              aria-label={activeThread.pinned ? t.assistant.unpinThread : t.assistant.pinThread}
              title={activeThread.pinned ? t.assistant.unpinThread : t.assistant.pinThread}
            >
              <Pin className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowThreadsSheet(true)}
            className="lg:hidden min-h-[40px] px-3 rounded-xl text-xs font-medium text-[#C6D1E6] hover:bg-[#121B33] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <History className="w-4 h-4" />
            <span>{t.assistant.threads}</span>
          </button>
          <button
            type="button"
            onClick={onNewChat}
            className="min-h-[40px] px-3 rounded-xl border border-[#94A3B8]/18 bg-[#0D1426] hover:bg-[#16223E] text-xs font-medium text-[#E2E8F0] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span className="hidden sm:inline">{t.assistant.newChat}</span>
          </button>
        </div>
      </div>

      {/* Mode Switcher Segmented Control */}
      <div className="shrink-0 px-4 sm:px-6 lg:px-8 pt-3 space-y-2.5">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1426] border border-[#94A3B8]/12 max-w-full overflow-x-auto">
          {modes.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`min-h-[34px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                mode === m
                  ? 'bg-[#1D2B4D] text-[#F4F7FC]'
                  : 'text-[#8696B4] hover:text-[#CBD5E1]'
              }`}
            >
              {t.assistant.modes[m]}
            </button>
          ))}
        </div>

        {demoNotice && (
          <div
            role="status"
            className="rounded-xl bg-[#1A1C33] border border-[#A78BFA]/30 px-3.5 py-2.5 text-xs sm:text-[13px] text-[#E2DCF8] flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-[#A78BFA] shrink-0 mt-0.5" />
              <span className="leading-relaxed">{demoNotice}</span>
            </div>
            {onDismissDemoNotice && (
              <button
                type="button"
                onClick={onDismissDemoNotice}
                className="p-0.5 text-[#A6A0C4] hover:text-white shrink-0 cursor-pointer"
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
            className="rounded-xl bg-[#261D12] border border-[#FBBF24]/30 px-3.5 py-2.5 text-xs sm:text-[13px] text-[#FEF3C7] flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-[#FBBF24] shrink-0 mt-0.5" />
              <span className="leading-relaxed">{t.assistant.storageWarning}</span>
            </div>
            {onDismissStorageWarning && (
              <button
                type="button"
                onClick={onDismissStorageWarning}
                className="p-0.5 text-[#FDE68A] hover:text-white shrink-0 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Message Stream */}
      <div className="flex-1 overflow-y-auto orbit-scrollbar px-4 sm:px-6 lg:px-8 py-6">
        {!activeThread || activeThread.messages.length === 0 ? (
          <div className="h-full flex flex-col justify-center items-start max-w-2xl mx-auto py-8">
            <OrbitLogo size={32} showWordmark={false} />
            <h2 className="mt-5 font-display text-2xl sm:text-3xl font-semibold text-[#F4F7FC]">
              {t.assistant.emptyTitle}
            </h2>
            <p className="mt-2.5 text-sm sm:text-[15px] leading-relaxed text-[#9BAAC4] max-w-lg">
              {t.assistant.emptySub}
            </p>
            <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full">
              {t.assistant.starters.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => onSendMessage(starter, mode, attachedFile)}
                  className="text-start p-4 rounded-xl orbit-surface hover:bg-[#121B33] hover:border-[#6366F1]/40 text-sm text-[#DCE4F4] leading-snug transition-colors cursor-pointer min-h-[56px]"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6 pb-4">
            {activeThread.messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLastAssistant = !isUser && idx === activeThread.messages.length - 1;
              return (
                <div
                  key={msg.id}
                  className={`animate-fade-up ${isUser ? 'flex justify-end' : 'flex justify-start'}`}
                >
                  {isUser ? (
                    <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl bg-[#182545] border border-[#6366F1]/25 px-4 py-3 text-[15px] leading-[1.6] text-[#F4F7FC]">
                      {msg.attachedFileName && (
                        <div className="text-xs text-[#93C5FD] mb-1.5 flex items-center gap-1.5">
                          <Paperclip className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{msg.attachedFileName}</span>
                        </div>
                      )}
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    </div>
                  ) : (
                    <div className="w-full max-w-3xl">
                      <div className="flex items-center gap-2 mb-2 text-xs text-[#8696B4]">
                        <OrbitLogo size={16} showWordmark={false} />
                        <span className="font-medium text-[#DCE4F4]">{t.assistant.orbitLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t.assistant.modes[msg.mode]}</span>
                        {msg.source === 'demo' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#C4B5FD]">
                              {language === 'ar' ? 'وضع تجريبي' : 'Demo Mode'}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="ps-6 sm:ps-7">
                        {msg.isError ? (
                          <div className="rounded-xl bg-[#2A141D] border border-[#F87171]/35 px-4 py-3 text-sm text-[#FECACA] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5">
                              <AlertCircle className="w-4 h-4 text-[#FCA5A5] shrink-0 mt-0.5" />
                              <span className="leading-relaxed">{msg.content}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRegenerate(msg.id)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#3B1D28] hover:bg-[#4A2433] text-xs font-medium text-[#FEE2E2] inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto cursor-pointer shrink-0"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>{t.assistant.regenerate}</span>
                            </button>
                          </div>
                        ) : msg.content ? (
                          <FormattedText text={msg.content} />
                        ) : (
                          <div className="inline-flex items-center gap-2 text-sm text-[#9BAAC4] py-1">
                            <Loader2 className="w-4 h-4 animate-spin text-[#818CF8]" />
                            <span>{t.assistant.thinking}</span>
                          </div>
                        )}

                        {!msg.isStreaming && !msg.isError && msg.content && (
                          <div className="mt-3 flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg)}
                              className="min-h-[34px] px-2.5 rounded-lg text-xs text-[#8696B4] hover:text-[#F4F7FC] hover:bg-[#121B33] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-[#60A5FA]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedId === msg.id ? t.assistant.copied : t.assistant.copy}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleSave(msg)}
                              className="min-h-[34px] px-2.5 rounded-lg text-xs text-[#8696B4] hover:text-[#F4F7FC] hover:bg-[#121B33] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              {savedIds.has(msg.id) ? (
                                <Check className="w-3.5 h-3.5 text-[#A78BFA]" />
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
                              className="min-h-[34px] px-2.5 rounded-lg text-xs text-[#8696B4] hover:text-[#F4F7FC] hover:bg-[#121B33] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              {taskedIds.has(msg.id) ? (
                                <Check className="w-3.5 h-3.5 text-[#60A5FA]" />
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
                                className="min-h-[34px] px-2.5 rounded-lg text-xs text-[#8696B4] hover:text-[#F4F7FC] hover:bg-[#121B33] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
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
                                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#94A3B8]/16 bg-[#0D1426] hover:bg-[#16223E] text-xs text-[#C6D1E6] hover:text-white transition-colors cursor-pointer text-start"
                              >
                                {suggestion}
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

      {/* Composer Footer */}
      <div className="shrink-0 px-4 sm:px-6 lg:px-8 pt-2 pb-4 border-t border-[#94A3B8]/10 bg-[#070B17]">
        {attachedFile && (
          <div className="mb-2 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#121B33] border border-[#6366F1]/25 text-xs text-[#DCE4F4]">
            <span className="flex items-center gap-2 min-w-0">
              <Paperclip className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
              <span className="truncate font-medium">{attachedFile.name}</span>
              <span className="text-[#8696B4] shrink-0 tabular-nums">
                · {attachedFile.wordCount} {t.files.words}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setAttachedFileId(null)}
              className="p-1 text-[#8696B4] hover:text-white cursor-pointer shrink-0"
              aria-label={t.assistant.removeFile}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="relative">
          {showAttachMenu && (
            <div className="absolute bottom-full start-0 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-[#0F172A] border border-[#94A3B8]/20 shadow-xl p-2 z-20">
              <div className="flex items-center justify-between px-2.5 py-1.5 text-xs font-medium text-[#8696B4]">
                <span>{t.assistant.chooseFile}</span>
                <button
                  type="button"
                  onClick={() => setShowAttachMenu(false)}
                  className="text-[#8696B4] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {files.length === 0 ? (
                <p className="px-2.5 py-3 text-xs text-[#8696B4]">{t.assistant.noFilesToAttach}</p>
              ) : (
                <div className="max-h-48 overflow-y-auto orbit-scrollbar space-y-1">
                  {files.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => {
                        setAttachedFileId(file.id);
                        setShowAttachMenu(false);
                      }}
                      className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-[#192646] text-xs text-[#E2E8F0] flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="truncate">{file.name}</span>
                      <span className="text-[#8696B4] font-mono tabular-nums shrink-0">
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
            className="rounded-2xl bg-[#0D1426] border border-[#94A3B8]/20 focus-within:border-[#6366F1]/65 focus-within:ring-2 focus-within:ring-[#6366F1]/20 p-1.5 flex items-end gap-1.5 transition-all"
          >
            <button
              type="button"
              onClick={() => setShowAttachMenu((v) => !v)}
              className="min-h-[44px] min-w-[44px] rounded-xl text-[#8696B4] hover:text-[#F4F7FC] hover:bg-[#16223E] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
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
              className="flex-1 min-w-0 max-h-[140px] resize-none bg-transparent py-2.5 px-1 text-[15px] leading-snug text-[#F4F7FC] placeholder:text-[#7E8FAD] focus:outline-none"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#1E293B] hover:bg-[#293548] text-[#F4F7FC] flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                aria-label={t.assistant.stop}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim()}
                className="min-h-[44px] min-w-[44px] px-3.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] hover:from-[#4338CA] hover:to-[#6D28D9] disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center gap-1.5 shrink-0 transition-all cursor-pointer"
                aria-label={t.assistant.send}
              >
                <Send className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
              </button>
            )}
          </form>
        </div>

        <p className="mt-2 text-center text-[11px] text-[#7384A2]">
          {t.assistant.demoDisclaimer}
        </p>
      </div>

      {/* Mobile Threads Bottom Sheet */}
      {showThreadsSheet && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end"
          onClick={() => setShowThreadsSheet(false)}
        >
          <div
            className="w-full max-h-[75dvh] rounded-t-3xl bg-[#0D1426] border-t border-[#94A3B8]/20 px-4 pt-4 pb-safe flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 rounded-full bg-[#334155] mx-auto mb-3" aria-hidden="true" />
            <div className="flex items-center justify-between pb-3 border-b border-[#94A3B8]/12">
              <h2 className="font-display text-base font-semibold text-[#F4F7FC]">
                {t.assistant.threads}
              </h2>
              <button
                type="button"
                onClick={() => {
                  onNewChat();
                  setShowThreadsSheet(false);
                }}
                className="min-h-[38px] px-3 rounded-xl bg-[#1A2542] text-xs font-medium text-[#F4F7FC] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.assistant.newChat}</span>
              </button>
            </div>
            <div className="py-3 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#7384A2] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                <input
                  type="text"
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                  placeholder={t.assistant.searchThreadsPlaceholder}
                  className="w-full min-h-[40px] rounded-xl bg-[#070B17] border border-[#94A3B8]/16 ps-9 pe-3 text-xs text-[#F4F7FC] placeholder:text-[#7E8FAD] focus:outline-none focus:border-[#6366F1]/60"
                />
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#070B17] border border-[#94A3B8]/12 w-full">
                <button
                  type="button"
                  onClick={() => setThreadFilter('all')}
                  className={`flex-1 min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
                    threadFilter === 'all' ? 'bg-[#1D2B4D] text-[#F4F7FC]' : 'text-[#8696B4]'
                  }`}
                >
                  {t.assistant.filterAll}
                </button>
                <button
                  type="button"
                  onClick={() => setThreadFilter('pinned')}
                  className={`flex-1 min-h-[34px] rounded-lg text-xs font-medium cursor-pointer ${
                    threadFilter === 'pinned' ? 'bg-[#1D2B4D] text-[#F4F7FC]' : 'text-[#8696B4]'
                  }`}
                >
                  {t.assistant.filterPinned}
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto orbit-scrollbar pb-2 space-y-1">
              {filteredSheetThreads.length === 0 ? (
                <p className="px-3 py-4 text-xs text-[#8696B4]">{t.assistant.noMatchThreads}</p>
              ) : (
                filteredSheetThreads.map((th) => (
                  <div
                    key={th.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl ${
                      th.id === activeThreadId ? 'bg-[#1A2542] text-white' : 'text-[#CBD5E1] hover:bg-[#121B33]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectThread(th.id);
                        setShowThreadsSheet(false);
                      }}
                      className="flex-1 text-start text-sm truncate cursor-pointer flex items-center gap-2 min-w-0"
                    >
                      {th.pinned && <Pin className="w-3 h-3 text-[#A78BFA] shrink-0" />}
                      <span className="truncate">{th.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteThread(th.id)}
                      className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#8696B4] hover:text-[#F87171] cursor-pointer shrink-0"
                      aria-label={t.assistant.deleteThread}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
