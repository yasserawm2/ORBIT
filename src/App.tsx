import { useCallback, useEffect, useRef, useState } from 'react';
import { AboutView } from './components/AboutView';
import { AssistantView } from './components/AssistantView';
import { FileAnalysisView } from './components/FileAnalysisView';
import { HomeView } from './components/HomeView';
import { NavigationShell } from './components/NavigationShell';
import { ResearchView } from './components/ResearchView';
import { TasksView } from './components/TasksView';
import { WorkspaceView } from './components/WorkspaceView';
import { OrbitAuthProvider } from './contexts/OrbitAuthContext';
import { TRANSLATIONS } from './data/translations';
import { useOrbitStore } from './hooks/useOrbitStore';
import { streamOrbitChat } from './services/aiClient';
import {
  AnalyzedFile,
  AssistantMode,
  ChatMessage,
  ChatThread,
  NavSection,
  ToastNotice,
} from './types/orbit';
import {
  createUniqueId,
  persistActiveSectionSync,
  persistActiveThreadIdSync,
  readActiveSectionSync,
  readActiveThreadIdSync,
} from './utils/conversationStorage';

const VALID_SECTIONS: NavSection[] = [
  'home',
  'assistant',
  'research',
  'files',
  'tasks',
  'workspace',
  'about',
];

function getInitialSection(): NavSection {
  const saved = readActiveSectionSync();
  return saved && VALID_SECTIONS.includes(saved as NavSection)
    ? (saved as NavSection)
    : 'home';
}

function getInitialActiveThreadId(threads: ChatThread[]): string | null {
  const savedId = readActiveThreadIdSync();
  if (savedId && threads.some((th) => th.id === savedId)) {
    return savedId;
  }
  return threads[0]?.id ?? null;
}

export default function App() {
  const store = useOrbitStore();
  const t = TRANSLATIONS[store.language];

  const [activeSection, setActiveSectionState] = useState<NavSection>(getInitialSection);
  const [activeThreadId, setActiveThreadIdState] = useState<string | null>(() =>
    getInitialActiveThreadId(store.threads)
  );
  const activeThreadIdRef = useRef<string | null>(activeThreadId);

  const [focusedBriefId, setFocusedBriefId] = useState<string | null>(null);
  const [preselectedFileId, setPreselectedFileId] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const setActiveSection = useCallback((section: NavSection) => {
    persistActiveSectionSync(section);
    setActiveSectionState(section);
  }, []);

  const setActiveThreadId = useCallback((id: string | null) => {
    activeThreadIdRef.current = id;
    persistActiveThreadIdSync(id);
    setActiveThreadIdState(id);
  }, []);

  // Ensure activeThreadId stays valid if threads change (e.g. after IndexedDB rehydration)
  useEffect(() => {
    const currentId = activeThreadIdRef.current;
    if (currentId && !store.threads.some((th) => th.id === currentId)) {
      const nextFallback = store.threads[0]?.id ?? null;
      setActiveThreadId(nextFallback);
    } else if (!currentId && store.threads.length > 0) {
      const savedId = readActiveThreadIdSync();
      if (savedId && store.threads.some((th) => th.id === savedId)) {
        setActiveThreadId(savedId);
      }
    }
  }, [store.threads, setActiveThreadId]);

  const showToast = useCallback((message: string, kind: ToastNotice['kind'] = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: createUniqueId('toast'), message, kind });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const stopStreaming = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
    store.setThreads((prev) =>
      prev.map((th) => ({
        ...th,
        messages: th.messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)),
      }))
    );
  }, [store]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const createConversation = useCallback(
    (initialTitle?: string): string => {
      const newThreadId = createUniqueId('thread');
      const title =
        initialTitle && initialTitle.trim()
          ? initialTitle.trim()
          : t.assistant.newChat;
      const newThread: ChatThread = {
        id: newThreadId,
        title,
        updatedAt: new Date().toISOString(),
        messages: [],
      };
      store.setThreads((prev) => [newThread, ...prev]);
      setActiveThreadId(newThreadId);
      return newThreadId;
    },
    [store, setActiveThreadId, t.assistant.newChat]
  );

  const streamAssistantReply = useCallback(
    async (
      targetThreadId: string,
      historyMessages: Array<{ role: 'user' | 'assistant'; content: string }>,
      mode: AssistantMode,
      attachedFile?: AnalyzedFile | null
    ) => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const replyId = createUniqueId('msg');
      const placeholderMsg: ChatMessage = {
        id: replyId,
        role: 'assistant',
        mode,
        content: '',
        createdAt: new Date().toISOString(),
        isStreaming: true,
      };

      store.setThreads((prev) =>
        prev.map((th) =>
          th.id === targetThreadId
            ? {
                ...th,
                updatedAt: new Date().toISOString(),
                messages: [...th.messages, placeholderMsg],
              }
            : th
        )
      );

      setIsStreaming(true);
      let accumulated = '';
      let hasPaintedFirstToken = false;
      let rafId: number | null = null;

      const applyStreamingSnapshot = (snapshot: string, persist = false) => {
        store.setThreads(
          (prev) =>
            prev.map((th) =>
              th.id === targetThreadId
                ? {
                    ...th,
                    updatedAt: new Date().toISOString(),
                    messages: th.messages.map((m) =>
                      m.id === replyId ? { ...m, content: snapshot } : m
                    ),
                  }
                : th
            ),
          { persist }
        );
      };

      const cancelPendingFrame = () => {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      try {
        const result = await streamOrbitChat({
          messages: historyMessages,
          mode,
          language: store.language,
          attachedFile,
          workspaceFiles: store.files,
          signal: controller.signal,
          onMeta: (meta) => {
            if (controller.signal.aborted) return;
            if (meta.source === 'gemini') {
              setDemoNotice(null);
            } else if (meta.source === 'demo' && meta.message) {
              setDemoNotice(meta.message);
            }
            store.setThreads(
              (prev) =>
                prev.map((th) =>
                  th.id === targetThreadId
                    ? {
                        ...th,
                        messages: th.messages.map((m) =>
                          m.id === replyId
                            ? {
                                ...m,
                                source: meta.source,
                                fallbackNotice: meta.source === 'demo' ? meta.message : undefined,
                              }
                            : m
                        ),
                      }
                    : th
                ),
              { persist: false }
            );
          },
          onDelta: (chunk) => {
            if (controller.signal.aborted) return;
            accumulated += chunk;
            if (!hasPaintedFirstToken) {
              // Render the very first token immediately for lowest perceived TTFT.
              hasPaintedFirstToken = true;
              applyStreamingSnapshot(accumulated, false);
              return;
            }
            if (rafId !== null) return;
            rafId = window.requestAnimationFrame(() => {
              rafId = null;
              if (!controller.signal.aborted) {
                applyStreamingSnapshot(accumulated, false);
              }
            });
          },
        });

        cancelPendingFrame();
        store.setThreads((prev) =>
          prev.map((th) =>
            th.id === targetThreadId
              ? {
                  ...th,
                  updatedAt: new Date().toISOString(),
                  messages: th.messages.map((m) =>
                    m.id === replyId
                      ? {
                          ...m,
                          content: accumulated || m.content,
                          isStreaming: false,
                          source: result.source,
                          fallbackNotice: result.notice,
                        }
                      : m
                  ),
                }
              : th
          )
        );
      } catch (err) {
        cancelPendingFrame();
        if (controller.signal.aborted) {
          store.setThreads((prev) =>
            prev.map((th) =>
              th.id === targetThreadId
                ? {
                    ...th,
                    messages: th.messages.map((m) =>
                      m.id === replyId
                        ? { ...m, content: accumulated || m.content, isStreaming: false }
                        : m
                    ),
                  }
                : th
            )
          );
          return;
        }

        const errorText =
          err instanceof Error
            ? err.message
            : store.language === 'ar'
            ? 'تعذّر الحصول على رد من خدمة الذكاء الاصطناعي. يرجى المحاولة مرة أخرى.'
            : 'Unable to get a response from the AI service. Please try again.';

        store.setThreads((prev) =>
          prev.map((th) =>
            th.id === targetThreadId
              ? {
                  ...th,
                  updatedAt: new Date().toISOString(),
                  messages: th.messages.map((m) =>
                    m.id === replyId
                      ? { ...m, content: errorText, isStreaming: false, isError: true }
                      : m
                  ),
                }
              : th
          )
        );
      } finally {
        cancelPendingFrame();
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setIsStreaming(false);
        }
      }
    },
    [store]
  );

  // Append strictly to the active conversation. Never silently create a new thread if one is already active.
  const sendMessage = useCallback(
    (
      prompt: string,
      mode: AssistantMode = 'general',
      attachedFile?: AnalyzedFile | null
    ) => {
      const clean = prompt.trim();
      if (!clean) return;

      const userMsg: ChatMessage = {
        id: createUniqueId('msg'),
        role: 'user',
        mode,
        content: clean,
        attachedFileName: attachedFile?.name,
        createdAt: new Date().toISOString(),
      };

      const existingThreads = store.threadsRef.current;
      let targetThreadId = activeThreadIdRef.current;

      // Only create a conversation automatically if none exist or the active ID is missing
      if (!targetThreadId || !existingThreads.some((th) => th.id === targetThreadId)) {
        if (existingThreads.length > 0) {
          targetThreadId = existingThreads[0].id;
          setActiveThreadId(targetThreadId);
        } else {
          targetThreadId = createConversation(
            clean.length > 42 ? `${clean.slice(0, 42)}…` : clean
          );
        }
      }

      const currentThread = store.threadsRef.current.find((th) => th.id === targetThreadId);
      const historyForApi: Array<{ role: 'user' | 'assistant'; content: string }> = [
        ...(currentThread?.messages ?? [])
          .filter((m) => !m.isError && m.content.trim().length > 0)
          .map((m) => ({ role: m.role, content: m.content })),
        { role: 'user', content: clean },
      ];

      const idToUpdate = targetThreadId;
      const shouldSetTitle = !currentThread || currentThread.messages.length === 0;
      const nextTitle = clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;

      store.setThreads((prev) =>
        prev.map((th) =>
          th.id === idToUpdate
            ? {
                ...th,
                title: shouldSetTitle ? nextTitle : th.title,
                updatedAt: new Date().toISOString(),
                messages: [...th.messages, userMsg],
              }
            : th
        )
      );

      void streamAssistantReply(idToUpdate, historyForApi, mode, attachedFile);
    },
    [createConversation, setActiveThreadId, store, streamAssistantReply]
  );

  const handleRegenerate = useCallback(
    (assistantMessageId: string) => {
      const currentThreadId = activeThreadIdRef.current;
      if (!currentThreadId || isStreaming) return;
      const thread = store.threadsRef.current.find((th) => th.id === currentThreadId);
      if (!thread) return;
      const idx = thread.messages.findIndex((m) => m.id === assistantMessageId);
      if (idx <= 0) return;

      const priorMessages = thread.messages
        .slice(0, idx)
        .filter((m) => !m.isError && m.content.trim().length > 0);
      const lastUser = [...priorMessages].reverse().find((m) => m.role === 'user');
      if (!lastUser) return;

      const attachedFile = lastUser.attachedFileName
        ? store.files.find((f) => f.name === lastUser.attachedFileName) ?? null
        : null;

      store.setThreads((prev) =>
        prev.map((th) =>
          th.id === currentThreadId
            ? {
                ...th,
                updatedAt: new Date().toISOString(),
                messages: th.messages.filter((m) => m.id !== assistantMessageId),
              }
            : th
        )
      );

      const historyForApi = priorMessages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      void streamAssistantReply(currentThreadId, historyForApi, lastUser.mode, attachedFile);
    },
    [isStreaming, store, streamAssistantReply]
  );

  // Explicit New Chat action — the only place a brand-new conversation is created intentionally
  const handleNewChat = useCallback(() => {
    stopStreaming();
    createConversation();
    setActiveSection('assistant');
  }, [createConversation, setActiveSection, stopStreaming]);

  const handleLaunchPrompt = useCallback(
    (prompt: string) => {
      stopStreaming();
      setActiveSection('assistant');
      sendMessage(prompt, 'general', null);
    },
    [sendMessage, setActiveSection, stopStreaming]
  );

  const handleSelectThread = useCallback(
    (id: string) => {
      if (id !== activeThreadIdRef.current) {
        stopStreaming();
      }
      setActiveThreadId(id);
      setActiveSection('assistant');
    },
    [setActiveSection, setActiveThreadId, stopStreaming]
  );

  const handleDeleteThread = useCallback(
    (id: string) => {
      if (id === activeThreadIdRef.current) {
        stopStreaming();
      }
      store.setThreads((prev) => prev.filter((th) => th.id !== id));
      if (activeThreadIdRef.current === id) {
        const remaining = store.threadsRef.current.filter((th) => th.id !== id);
        setActiveThreadId(remaining[0]?.id ?? null);
      }
    },
    [setActiveThreadId, stopStreaming, store]
  );

  const handleTogglePinThread = useCallback(
    (id: string) => {
      store.setThreads((prev) =>
        prev.map((th) => (th.id === id ? { ...th, pinned: !th.pinned } : th))
      );
    },
    [store]
  );

  const handleCopyText = useCallback(
    (text: string) => {
      navigator.clipboard?.writeText(text).catch(() => {});
      showToast(t.common.copiedToClipboard);
    },
    [showToast, t.common.copiedToClipboard]
  );

  const handleAskAboutFile = useCallback(
    (fileId: string, prompt?: string) => {
      const file = store.files.find((f) => f.id === fileId);
      if (!file) return;
      setPreselectedFileId(fileId);
      setActiveSection('assistant');
      if (prompt) {
        sendMessage(prompt, 'analyze', file);
      }
    },
    [sendMessage, setActiveSection, store.files]
  );

  const handleExtractTasks = useCallback(
    (items: string[], source: string) => {
      items.forEach((item) => {
        store.addTask(item, { category: 'files', priority: 'medium', source });
      });
      showToast(t.common.tasksExtracted);
    },
    [showToast, store, t.common.tasksExtracted]
  );

  const openTaskCount = store.tasks.filter((x) => !x.completed).length;

  return (
    <OrbitAuthProvider>
      <NavigationShell
      activeSection={activeSection}
      onNavigate={setActiveSection}
      language={store.language}
      onToggleLanguage={store.toggleLanguage}
      t={t}
      threads={store.threads}
      activeThreadId={activeThreadId}
      onSelectThread={handleSelectThread}
      onNewChat={handleNewChat}
      onDeleteThread={handleDeleteThread}
      onTogglePinThread={handleTogglePinThread}
      openTaskCount={openTaskCount}
    >
      {activeSection === 'home' && (
        <HomeView
          t={t}
          language={store.language}
          onToggleLanguage={store.toggleLanguage}
          onNavigate={setActiveSection}
          onLaunchPrompt={handleLaunchPrompt}
          threads={store.threads}
          tasks={store.tasks}
          files={store.files}
          briefs={store.briefs}
          onOpenThread={handleSelectThread}
          onboardingDismissed={store.onboardingDismissed}
          onDismissOnboarding={store.dismissOnboarding}
        />
      )}

      {activeSection === 'assistant' && (
        <AssistantView
          t={t}
          language={store.language}
          threads={store.threads}
          activeThreadId={activeThreadId}
          onSelectThread={handleSelectThread}
          onNewChat={handleNewChat}
          onDeleteThread={handleDeleteThread}
          onTogglePinThread={handleTogglePinThread}
          onSendMessage={(p, m, f) => sendMessage(p, m, f)}
          onRegenerate={handleRegenerate}
          isStreaming={isStreaming}
          onStopStreaming={stopStreaming}
          demoNotice={demoNotice}
          onDismissDemoNotice={() => setDemoNotice(null)}
          storageWarning={store.storageWarning}
          onDismissStorageWarning={store.dismissStorageWarning}
          files={store.files}
          preselectedFileId={preselectedFileId}
          onClearPreselectedFile={() => setPreselectedFileId(null)}
          onCopyText={handleCopyText}
          onSaveAsNote={(title, content) => {
            store.addNote(title, content, 'research');
            showToast(t.common.noteSaved);
          }}
          onCreateTask={(title, source) => {
            store.addTask(title, { category: 'focus', source });
            showToast(t.common.taskAdded);
          }}
        />
      )}

      {activeSection === 'research' && (
        <ResearchView
          t={t}
          language={store.language}
          briefs={store.briefs}
          initialBriefId={focusedBriefId}
          onAddBrief={(brief) => store.setBriefs((prev) => [brief, ...prev])}
          onToggleSaveBrief={(id) =>
            store.setBriefs((prev) =>
              prev.map((b) => (b.id === id ? { ...b, saved: !b.saved } : b))
            )
          }
          onDeleteBrief={(id) => store.setBriefs((prev) => prev.filter((b) => b.id !== id))}
          onSendFindingsToTasks={(items, source) => {
            items.forEach((item) => {
              store.addTask(item, { category: 'research', priority: 'medium', source });
            });
            showToast(t.common.tasksExtracted);
          }}
          onDiscussInChat={(prompt) => handleLaunchPrompt(prompt)}
        />
      )}

      {activeSection === 'files' && (
        <FileAnalysisView
          t={t}
          language={store.language}
          files={store.files}
          onAddFile={(file) => store.setFiles((prev) => [file, ...prev])}
          onDeleteFile={(id) => store.setFiles((prev) => prev.filter((f) => f.id !== id))}
          onLoadSamples={() => {
            store.loadSampleFiles();
            showToast(t.files.sampleLoaded);
          }}
          onExtractTasks={handleExtractTasks}
          onAskAboutFile={handleAskAboutFile}
        />
      )}

      {activeSection === 'tasks' && (
        <TasksView
          t={t}
          language={store.language}
          tasks={store.tasks}
          onAddTask={(title, opts) => {
            store.addTask(title, opts);
            showToast(t.common.taskAdded);
          }}
          onToggleTask={(id) =>
            store.setTasks((prev) =>
              prev.map((x) => (x.id === id ? { ...x, completed: !x.completed } : x))
            )
          }
          onUpdateTask={(id, patch) =>
            store.setTasks((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x)))
          }
          onDeleteTask={(id) => store.setTasks((prev) => prev.filter((x) => x.id !== id))}
          onClearCompleted={() => store.setTasks((prev) => prev.filter((x) => !x.completed))}
        />
      )}

      {activeSection === 'workspace' && (
        <WorkspaceView
          t={t}
          language={store.language}
          onToggleLanguage={store.toggleLanguage}
          theme={store.theme}
          appearance={store.appearance}
          onSelectTheme={store.setTheme}
          onSelectAppearance={store.setAppearance}
          threads={store.threads}
          briefs={store.briefs}
          files={store.files}
          tasks={store.tasks}
          notes={store.notes}
          onAddNote={store.addNote}
          onUpdateNote={(id, patch) =>
            store.setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)))
          }
          onDeleteNote={(id) => store.setNotes((prev) => prev.filter((n) => n.id !== id))}
          onOpenThread={handleSelectThread}
          onOpenBrief={(id) => {
            setFocusedBriefId(id);
            setActiveSection('research');
          }}
          onExportBackup={() => {
            store.exportBackup();
            showToast(t.common.backupDownloaded);
          }}
          onOpenAbout={() => setActiveSection('about')}
          onResetWorkspace={() => {
            stopStreaming();
            store.resetDemoWorkspace();
            const firstId = store.threadsRef.current[0]?.id ?? null;
            setActiveThreadId(firstId);
            showToast(t.common.dataReset);
          }}
          onNotify={showToast}
        />
      )}

      {activeSection === 'about' && (
        <AboutView
          t={t}
          language={store.language}
          onNavigate={setActiveSection}
          onReplayOnboarding={() => {
            store.resetOnboarding();
            setActiveSection('home');
            showToast(t.common.onboardingReopened);
          }}
          onExportBackup={() => {
            store.exportBackup();
            showToast(t.common.backupDownloaded);
          }}
        />
      )}

      {/* Subtle Toast Notice */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(72px+max(0.5rem,env(safe-area-inset-bottom,0px)))] lg:bottom-6 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] text-center px-4 py-2.5 rounded-xl bg-[var(--orbit-elevated)] border border-[var(--orbit-accent)] text-xs sm:text-sm font-medium text-[var(--orbit-text)] shadow-lg animate-fade-up"
        >
          {toast.message}
        </div>
      )}
    </NavigationShell>
    </OrbitAuthProvider>
  );
}
