import { SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import {
  createSeedBriefs,
  createSeedFilesPlaceholder,
  createSeedNotes,
  createSeedTasks,
  createSeedThreads,
  getOffsetDate,
  SAMPLE_FILE_CONTENTS,
} from '../data/seedData';
import {
  DEFAULT_ORBIT_APPEARANCE,
  DEFAULT_ORBIT_THEME,
  isValidOrbitAppearance,
  isValidOrbitTheme,
} from '../data/themes';
import {
  AnalyzedFile,
  ChatThread,
  Language,
  OrbitAppearance,
  OrbitTheme,
  ResearchBrief,
  SmartTask,
  TaskCategory,
  TaskPriority,
  WorkspaceNote,
} from '../types/orbit';
import {
  flushScheduledThreadsPersist,
  isIdbOverflowFlagSet,
  persistThreadsSync,
  readThreadsFromIndexedDb,
  readThreadsSync,
  schedulePersistThreads,
  sortThreadsForDisplay,
} from '../utils/conversationStorage';
import { analyzeFileContent } from '../utils/fileAnalysis';
import { getActiveOrbitKeys, getActiveOrbitSession } from '../utils/orbitSession';

function readStorage<T>(key: string, fallback: () => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback();
    const parsed = JSON.parse(raw);
    const fb = fallback();
    if (Array.isArray(fb) && !Array.isArray(parsed)) {
      return fb;
    }
    return parsed as T;
  } catch {
    return fallback();
  }
}

export function useOrbitStore() {
  const session = getActiveOrbitSession();
  const storageKeys = getActiveOrbitKeys();
  const isIsolated = session.mode === 'isolated';

  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(storageKeys.lang);
      return saved === 'ar' ? 'ar' : 'en';
    } catch {
      return 'en';
    }
  });

  const [theme, setThemeState] = useState<OrbitTheme>(() => {
    try {
      const saved = localStorage.getItem(storageKeys.theme);
      return isValidOrbitTheme(saved) ? saved : DEFAULT_ORBIT_THEME;
    } catch {
      return DEFAULT_ORBIT_THEME;
    }
  });

  const [appearance, setAppearanceState] = useState<OrbitAppearance>(() => {
    try {
      const saved = localStorage.getItem(storageKeys.appearance);
      return isValidOrbitAppearance(saved) ? saved : DEFAULT_ORBIT_APPEARANCE;
    } catch {
      return DEFAULT_ORBIT_APPEARANCE;
    }
  });

  const initialThreadsLoadRef = useRef<{
    threads: ChatThread[];
    hadPersistedData: boolean;
  } | null>(null);
  if (initialThreadsLoadRef.current === null) {
    initialThreadsLoadRef.current = readThreadsSync(createSeedThreads);
  }

  const [threads, setThreadsState] = useState<ChatThread[]>(
    () => initialThreadsLoadRef.current!.threads
  );
  const threadsRef = useRef<ChatThread[]>(initialThreadsLoadRef.current.threads);

  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(storageKeys.onboarding) === 'true';
    } catch {
      return false;
    }
  });
  const [storageWarning, setStorageWarning] = useState(false);

  // Keep synchronous ref in lockstep; allow debounced persistence during rapid token streaming
  const setThreads = useCallback(
    (action: SetStateAction<ChatThread[]>, options?: { persist?: boolean }) => {
      const nextRaw =
        typeof action === 'function'
          ? (action as (prev: ChatThread[]) => ChatThread[])(threadsRef.current)
          : action;
      const next = sortThreadsForDisplay(nextRaw);
      threadsRef.current = next;
      if (options?.persist === false) {
        schedulePersistThreads(next, 450, (ok) => {
          if (!ok) setStorageWarning(true);
        });
      } else {
        const ok = flushScheduledThreadsPersist(next);
        if (!ok) setStorageWarning(true);
      }
      setThreadsState(next);
    },
    []
  );

  // Rehydrate from IndexedDB only if localStorage had no user data yet or previously hit quota overflow.
  // Never overwrite authoritative localStorage state with a stale IndexedDB mirror (prevents resurrecting deleted threads).
  useEffect(() => {
    if (session.isNewSession) return;
    let active = true;
    const hadLocal = initialThreadsLoadRef.current?.hadPersistedData ?? false;
    const shouldRecoverFromIdb = !hadLocal || isIdbOverflowFlagSet();
    if (!shouldRecoverFromIdb) return;

    void readThreadsFromIndexedDb().then((idbThreads) => {
      if (!active || !idbThreads || idbThreads.length === 0) return;
      const sorted = sortThreadsForDisplay(idbThreads);
      threadsRef.current = sorted;
      persistThreadsSync(sorted);
      setThreadsState(sorted);
    });
    return () => {
      active = false;
    };
  }, []);

  // Flush latest threads snapshot before tab unload or mobile backgrounding
  useEffect(() => {
    const flush = () => {
      flushScheduledThreadsPersist(threadsRef.current);
    };
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  const [briefs, setBriefs] = useState<ResearchBrief[]>(() =>
    readStorage(storageKeys.briefs, isIsolated ? () => [] : createSeedBriefs)
  );
  const [files, setFiles] = useState<AnalyzedFile[]>(() => {
    if (isIsolated) {
      return readStorage(storageKeys.files, createSeedFilesPlaceholder);
    }
    const stored = readStorage(storageKeys.files, createSeedFilesPlaceholder);
    if (stored.length > 0) return stored;
    return [
      analyzeFileContent(
        SAMPLE_FILE_CONTENTS.brief.name,
        SAMPLE_FILE_CONTENTS.brief.content.length,
        SAMPLE_FILE_CONTENTS.brief.content,
        language
      ),
      analyzeFileContent(
        SAMPLE_FILE_CONTENTS.metrics.name,
        SAMPLE_FILE_CONTENTS.metrics.content.length,
        SAMPLE_FILE_CONTENTS.metrics.content,
        language
      ),
    ];
  });
  const [tasks, setTasks] = useState<SmartTask[]>(() =>
    readStorage(storageKeys.tasks, isIsolated ? () => [] : createSeedTasks)
  );
  const [notes, setNotes] = useState<WorkspaceNote[]>(() =>
    readStorage(storageKeys.notes, isIsolated ? () => [] : createSeedNotes)
  );

  // Sync HTML dir/lang dynamically for full RTL & LTR support
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(storageKeys.lang, language);
    } catch {
      // Ignore storage errors
    }
  }, [language, storageKeys.lang]);

  // Sync active theme & appearance tokens live without reload
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.appearance = appearance;
    root.classList.toggle('dark', appearance === 'dark');
    root.classList.toggle('light', appearance === 'light');

    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      const computedBg = getComputedStyle(root).getPropertyValue('--orbit-bg').trim();
      metaThemeColor.setAttribute(
        'content',
        computedBg || (appearance === 'dark' ? '#090D16' : '#F6F8FC')
      );
    }

    try {
      localStorage.setItem(storageKeys.theme, theme);
      localStorage.setItem(storageKeys.appearance, appearance);
    } catch {
      // Ignore storage errors
    }
  }, [theme, appearance, storageKeys.theme, storageKeys.appearance]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKeys.briefs, JSON.stringify(briefs));
    } catch {
      setStorageWarning(true);
    }
  }, [briefs, storageKeys.briefs]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKeys.files, JSON.stringify(files));
    } catch {
      setStorageWarning(true);
    }
  }, [files, storageKeys.files]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKeys.tasks, JSON.stringify(tasks));
    } catch {
      setStorageWarning(true);
    }
  }, [tasks, storageKeys.tasks]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKeys.notes, JSON.stringify(notes));
    } catch {
      setStorageWarning(true);
    }
  }, [notes, storageKeys.notes]);

  const dismissOnboarding = useCallback(() => {
    setOnboardingDismissed(true);
    try {
      localStorage.setItem(storageKeys.onboarding, 'true');
    } catch {
      // Ignore storage errors
    }
  }, [storageKeys.onboarding]);

  const resetOnboarding = useCallback(() => {
    setOnboardingDismissed(false);
    try {
      localStorage.removeItem(storageKeys.onboarding);
    } catch {
      // Ignore storage errors
    }
  }, [storageKeys.onboarding]);

  const dismissStorageWarning = useCallback(() => {
    setStorageWarning(false);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguage((prev) => (prev === 'en' ? 'ar' : 'en'));
  }, []);

  const setTheme = useCallback((nextTheme: OrbitTheme) => {
    if (isValidOrbitTheme(nextTheme)) {
      setThemeState(nextTheme);
    }
  }, []);

  const setAppearance = useCallback((nextAppearance: OrbitAppearance) => {
    if (isValidOrbitAppearance(nextAppearance)) {
      setAppearanceState(nextAppearance);
    }
  }, []);

  const toggleAppearance = useCallback(() => {
    setAppearanceState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const addTask = useCallback(
    (
      title: string,
      options?: {
        priority?: TaskPriority;
        category?: TaskCategory;
        dueDate?: string;
        notes?: string;
        source?: string;
      }
    ) => {
      const clean = title.trim();
      if (!clean) return;
      const newTask: SmartTask = {
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: clean,
        priority: options?.priority ?? 'medium',
        category: options?.category ?? 'focus',
        dueDate: options?.dueDate ?? getOffsetDate(0),
        notes: options?.notes,
        source: options?.source,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      setTasks((prev) => [newTask, ...prev]);
    },
    []
  );

  const addNote = useCallback(
    (title: string, content: string, category: WorkspaceNote['category'] = 'general') => {
      const newNote: WorkspaceNote = {
        id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: title.trim() || (language === 'ar' ? 'ملاحظة جديدة' : 'Untitled Note'),
        content,
        category,
        updatedAt: new Date().toISOString(),
      };
      setNotes((prev) => [newNote, ...prev]);
      return newNote.id;
    },
    [language]
  );

  const loadSampleFiles = useCallback(() => {
    const sample1 = analyzeFileContent(
      SAMPLE_FILE_CONTENTS.brief.name,
      SAMPLE_FILE_CONTENTS.brief.content.length,
      SAMPLE_FILE_CONTENTS.brief.content,
      language
    );
    const sample2 = analyzeFileContent(
      SAMPLE_FILE_CONTENTS.metrics.name,
      SAMPLE_FILE_CONTENTS.metrics.content.length,
      SAMPLE_FILE_CONTENTS.metrics.content,
      language
    );
    setFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name));
      const toAdd = [sample1, sample2].filter((f) => !existingNames.has(f.name));
      return toAdd.length > 0 ? [...toAdd, ...prev] : prev;
    });
  }, [language]);

  const exportBackup = useCallback(() => {
    const payload = {
      app: 'ORBIT',
      exportedAt: new Date().toISOString(),
      language,
      theme,
      appearance,
      threads: threadsRef.current,
      briefs,
      files,
      tasks,
      notes,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orbit-workspace-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [language, theme, appearance, briefs, files, tasks, notes]);

  const resetDemoWorkspace = useCallback(() => {
    if (isIsolated) {
      setThreads([]);
      setBriefs([]);
      setFiles([]);
      setTasks([]);
      setNotes([]);
      try {
        localStorage.removeItem(storageKeys.activeBrief);
        localStorage.removeItem(storageKeys.activeThread);
      } catch {
        // Ignore storage errors
      }
      return;
    }
    setThreads(createSeedThreads());
    setBriefs(createSeedBriefs());
    setFiles([
      analyzeFileContent(
        SAMPLE_FILE_CONTENTS.brief.name,
        SAMPLE_FILE_CONTENTS.brief.content.length,
        SAMPLE_FILE_CONTENTS.brief.content,
        language
      ),
      analyzeFileContent(
        SAMPLE_FILE_CONTENTS.metrics.name,
        SAMPLE_FILE_CONTENTS.metrics.content.length,
        SAMPLE_FILE_CONTENTS.metrics.content,
        language
      ),
    ]);
    setTasks(createSeedTasks());
    setNotes(createSeedNotes());
  }, [isIsolated, setThreads, language, storageKeys.activeBrief, storageKeys.activeThread]);

  return {
    language,
    setLanguage,
    toggleLanguage,
    theme,
    setTheme,
    appearance,
    setAppearance,
    toggleAppearance,
    threads,
    threadsRef,
    setThreads,
    briefs,
    setBriefs,
    files,
    setFiles,
    tasks,
    setTasks,
    notes,
    setNotes,
    onboardingDismissed,
    dismissOnboarding,
    resetOnboarding,
    storageWarning,
    dismissStorageWarning,
    addTask,
    addNote,
    loadSampleFiles,
    exportBackup,
    resetDemoWorkspace,
  };
}
