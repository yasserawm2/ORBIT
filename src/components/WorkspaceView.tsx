import { Suspense, lazy, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  Download,
  FolderKanban,
  Globe,
  HardDrive,
  Info,
  Pin,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import {
  AnalyzedFile,
  ChatThread,
  Language,
  OrbitAppearance,
  OrbitTheme,
  ResearchBrief,
  SmartTask,
  WorkspaceNote,
} from '../types/orbit';
import { OrbitDialog } from './OrbitDialog';
import { ThemeGallery } from './ThemeGallery';

const LazyAccountSyncCard = lazy(() =>
  import('./AccountSyncCard').then((m) => ({ default: m.AccountSyncCard }))
);

type WorkspaceTab = 'notes' | 'appearance' | 'account';

interface WorkspaceViewProps {
  t: TranslationSchema;
  language: Language;
  onToggleLanguage: () => void;
  theme: OrbitTheme;
  appearance: OrbitAppearance;
  onSelectTheme: (theme: OrbitTheme) => void;
  onSelectAppearance: (appearance: OrbitAppearance) => void;
  threads: ChatThread[];
  briefs: ResearchBrief[];
  files: AnalyzedFile[];
  tasks: SmartTask[];
  notes: WorkspaceNote[];
  onAddNote: (title: string, content: string, category: WorkspaceNote['category']) => string;
  onUpdateNote: (id: string, patch: Partial<WorkspaceNote>) => void;
  onDeleteNote: (id: string) => void;
  onOpenThread: (id: string) => void;
  onOpenBrief: (id: string) => void;
  onOpenAbout: () => void;
  onExportBackup: () => void;
  onResetWorkspace: () => void;
  onNotify: (message: string) => void;
}

export function WorkspaceView({
  t,
  language,
  onToggleLanguage,
  theme,
  appearance,
  onSelectTheme,
  onSelectAppearance,
  threads,
  briefs,
  files,
  tasks,
  notes,
  onAddNote,
  onUpdateNote,
  onDeleteNote,
  onOpenThread,
  onOpenBrief,
  onOpenAbout,
  onExportBackup,
  onResetWorkspace,
  onNotify,
}: WorkspaceViewProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('notes');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(notes[0]?.id ?? null);
  const [noteSearch, setNoteSearch] = useState('');
  const [pendingDeleteNoteId, setPendingDeleteNoteId] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);

  const isRtl = language === 'ar';

  const filteredNotes = useMemo(() => {
    const q = noteSearch.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        n.content.toLowerCase().includes(q)
    );
  }, [notes, noteSearch]);

  const activeNote =
    filteredNotes.find((n) => n.id === activeNoteId) ??
    notes.find((n) => n.id === activeNoteId) ??
    filteredNotes[0] ??
    notes[0] ??
    null;

  const pinnedThreads = threads.filter((th) => th.pinned);
  const savedBriefs = briefs.filter((b) => b.saved);

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((x) => x.completed).length;
  const completionPct = totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  const ringRadius = 24;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference - (completionPct / 100) * circumference;

  const handleCreateNote = () => {
    const newId = onAddNote('', '', 'general');
    setNoteSearch('');
    setActiveNoteId(newId);
  };

  const tabs: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'notes', label: t.workspace.tabNotesSaved },
    { id: 'appearance', label: t.workspace.tabAppearance },
    { id: 'account', label: t.workspace.tabAccountSettings },
  ];

  return (
    <div className="w-full min-w-0 animate-fade-up">
      {/* Phase 2 Full-Width Studio Header Band + Integrated Underline Tabs */}
      <section className="orbit-section-band">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 pt-6 sm:pt-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <span className="hidden sm:flex w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] items-center justify-center shrink-0 mt-0.5">
                <FolderKanban className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--orbit-text)]">
                  {t.workspace.title}
                </h1>
                <p className="mt-1 text-sm text-[var(--orbit-text-secondary)]">{t.workspace.subtitle}</p>
              </div>
            </div>

            <div className="flex items-center gap-3.5 px-4 py-2.5 rounded-2xl orbit-surface self-start sm:self-auto shrink-0">
              <svg
                width="54"
                height="54"
                viewBox="0 0 56 56"
                className="shrink-0 -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="28"
                  cy="28"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--orbit-border-strong)"
                  strokeWidth="4.5"
                />
                <circle
                  cx="28"
                  cy="28"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--orbit-accent)"
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                />
              </svg>
              <div>
                <div className="font-display text-xl font-semibold tabular-nums text-[var(--orbit-text)] leading-none">
                  {completionPct}%
                </div>
                <div className="text-[11.5px] text-[var(--orbit-text-muted)] mt-1">
                  {t.workspace.progressLabel}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-[var(--orbit-text-secondary)] mt-0.5">
                  {completedTasks}/{totalTasks} · {files.length} {t.workspace.filesLabel}
                </div>
              </div>
            </div>
          </div>

          {/* Editorial Underline Tabs */}
          <div
            role="tablist"
            aria-label={t.workspace.title}
            className="flex items-center gap-5 sm:gap-7 overflow-x-auto max-w-full"
          >
            {tabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`workspace-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`workspace-panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`pb-3.5 min-h-[44px] text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer orbit-focus-ring rounded-t-sm ${
                    selected
                      ? 'border-[var(--orbit-accent)] text-[var(--orbit-text)]'
                      : 'border-transparent text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Main Tab Body */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-7 sm:py-8">
        {/* Tab 1: Notes & Saved */}
        {activeTab === 'notes' && (
          <div
            id="workspace-panel-notes"
            role="tabpanel"
            aria-labelledby="workspace-tab-notes"
            className="space-y-8 animate-fade-up"
          >
            {/* 2-Pane Editorial Notes Studio */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-4 xl:col-span-3 min-w-0">
                <div className="rounded-2xl orbit-surface overflow-hidden flex flex-col h-full max-h-[560px]">
                  <div className="px-4 py-3.5 border-b border-[var(--orbit-border)] flex items-center justify-between gap-2 shrink-0">
                    <h2 className="font-display text-sm font-semibold text-[var(--orbit-text)] flex items-center gap-2">
                      <span>{t.workspace.notesHeading}</span>
                      <span className="font-mono text-xs font-normal tabular-nums text-[var(--orbit-text-muted)]">
                        {notes.length}
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={handleCreateNote}
                      className="min-h-[34px] px-3 rounded-lg orbit-btn-primary text-xs font-medium inline-flex items-center gap-1 cursor-pointer orbit-focus-ring shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.workspace.newNote}</span>
                    </button>
                  </div>

                  {notes.length > 0 && (
                    <div className="px-3.5 py-3 border-b border-[var(--orbit-border)] shrink-0">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-[var(--orbit-text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
                        <input
                          type="text"
                          value={noteSearch}
                          onChange={(e) => setNoteSearch(e.target.value)}
                          placeholder={t.workspace.searchNotesPlaceholder}
                          className="w-full min-h-[38px] rounded-xl orbit-input ps-9 pe-8 text-xs"
                        />
                        {noteSearch && (
                          <button
                            type="button"
                            onClick={() => setNoteSearch('')}
                            className="absolute top-1/2 -translate-y-1/2 end-2 min-w-[28px] min-h-[28px] flex items-center justify-center rounded-md text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] cursor-pointer"
                            aria-label={t.common.close}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex-1 overflow-y-auto orbit-scrollbar divide-y divide-[var(--orbit-border)]">
                    {notes.length === 0 ? (
                      <div className="p-5 text-xs leading-relaxed text-[var(--orbit-text-muted)]">
                        {t.workspace.emptyNotes}
                      </div>
                    ) : filteredNotes.length === 0 ? (
                      <div className="p-5 text-xs text-[var(--orbit-text-muted)]">
                        {t.workspace.noNotesMatch}
                      </div>
                    ) : (
                      filteredNotes.map((note) => {
                        const selected = activeNote?.id === note.id;
                        return (
                          <button
                            key={note.id}
                            type="button"
                            onClick={() => setActiveNoteId(note.id)}
                            className={`relative w-full text-start px-4 py-3.5 transition-colors cursor-pointer orbit-focus-ring ${
                              selected
                                ? 'bg-[var(--orbit-accent-tint)]'
                                : 'hover:bg-[var(--orbit-elevated)]'
                            }`}
                          >
                            {selected && (
                              <span
                                aria-hidden="true"
                                className="absolute start-0 top-3 bottom-3 w-[3px] rounded-full bg-[var(--orbit-accent)]"
                              />
                            )}
                            <div className="text-[13.5px] font-medium text-[var(--orbit-text)] truncate">
                              {note.title || t.workspace.newNote}
                            </div>
                            <div className="mt-1 text-[11.5px] text-[var(--orbit-text-muted)]">
                              {t.workspace.noteCategories[note.category]} ·{' '}
                              <span className="font-mono tabular-nums">
                                {note.updatedAt.split('T')[0]}
                              </span>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-8 xl:col-span-9 min-w-0">
                {activeNote ? (
                  <div className="rounded-2xl orbit-surface overflow-hidden flex flex-col h-full min-h-[380px]">
                    <div className="px-5 py-3.5 bg-[var(--orbit-surface-subtle)] border-b border-[var(--orbit-border)] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <select
                          value={activeNote.category}
                          onChange={(e) =>
                            onUpdateNote(activeNote.id, {
                              category: e.target.value as WorkspaceNote['category'],
                              updatedAt: new Date().toISOString(),
                            })
                          }
                          className="min-h-[36px] px-3 rounded-lg orbit-input text-xs"
                          aria-label={t.workspace.noteCategoryAria}
                        >
                          <option value="general">{t.workspace.noteCategories.general}</option>
                          <option value="research">{t.workspace.noteCategories.research}</option>
                          <option value="meeting">{t.workspace.noteCategories.meeting}</option>
                          <option value="idea">{t.workspace.noteCategories.idea}</option>
                        </select>
                        <span className="text-xs text-[var(--orbit-text-muted)]">
                          {t.workspace.autosaved}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingDeleteNoteId(activeNote.id)}
                        className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] hover:bg-[var(--orbit-hover)] inline-flex items-center gap-1.5 cursor-pointer transition-colors orbit-focus-ring"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{t.workspace.deleteNote}</span>
                      </button>
                    </div>

                    <div className="p-5 sm:p-7 flex-1 flex flex-col gap-4">
                      <input
                        type="text"
                        value={activeNote.title}
                        onChange={(e) =>
                          onUpdateNote(activeNote.id, {
                            title: e.target.value,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        placeholder={t.workspace.noteTitlePlaceholder}
                        className="w-full bg-transparent font-display text-xl sm:text-2xl font-semibold text-[var(--orbit-text)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none"
                      />

                      <textarea
                        rows={9}
                        value={activeNote.content}
                        onChange={(e) =>
                          onUpdateNote(activeNote.id, {
                            content: e.target.value,
                            updatedAt: new Date().toISOString(),
                          })
                        }
                        placeholder={t.workspace.noteContentPlaceholder}
                        className="w-full flex-1 resize-y bg-transparent text-[15px] leading-[1.75] text-[var(--orbit-text-secondary)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="p-10 rounded-2xl orbit-surface text-sm text-[var(--orbit-text-muted)] leading-relaxed h-full flex items-center">
                    {t.workspace.emptyNotesInspector}
                  </div>
                )}
              </div>
            </section>

            {/* Saved Collections */}
            <section className="space-y-4">
              <h2 className="font-display text-lg font-semibold text-[var(--orbit-text)]">
                {t.workspace.savedItemsHeading}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="rounded-2xl orbit-surface overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[var(--orbit-border)] flex items-center gap-2">
                    <Pin className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />
                    <h3 className="text-sm font-semibold text-[var(--orbit-text)]">
                      {t.workspace.pinnedThreads}
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-[var(--orbit-text-muted)]">
                      {pinnedThreads.length}
                    </span>
                  </div>
                  {pinnedThreads.length === 0 ? (
                    <p className="p-5 text-sm text-[var(--orbit-text-muted)]">{t.workspace.noPinned}</p>
                  ) : (
                    <div className="divide-y divide-[var(--orbit-border)]">
                      {pinnedThreads.map((th) => (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => onOpenThread(th.id)}
                          className="group w-full px-5 py-3.5 flex items-center justify-between gap-3 text-start text-sm text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-elevated)] cursor-pointer transition-colors"
                        >
                          <span className="truncate font-medium">{th.title}</span>
                          <ArrowRight
                            className={`w-4 h-4 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-accent-soft)] shrink-0 ${
                              isRtl ? 'scale-x-[-1]' : ''
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl orbit-surface overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[var(--orbit-border)] flex items-center gap-2">
                    <Bookmark className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />
                    <h3 className="text-sm font-semibold text-[var(--orbit-text)]">
                      {t.workspace.savedBriefs}
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-[var(--orbit-text-muted)]">
                      {savedBriefs.length}
                    </span>
                  </div>
                  {savedBriefs.length === 0 ? (
                    <p className="p-5 text-sm text-[var(--orbit-text-muted)]">{t.workspace.noBriefs}</p>
                  ) : (
                    <div className="divide-y divide-[var(--orbit-border)]">
                      {savedBriefs.map((br) => (
                        <button
                          key={br.id}
                          type="button"
                          onClick={() => onOpenBrief(br.id)}
                          className="group w-full px-5 py-3.5 flex items-center justify-between gap-3 text-start text-sm text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-elevated)] cursor-pointer transition-colors"
                        >
                          <span className="truncate font-medium">{br.query}</span>
                          <ArrowRight
                            className={`w-4 h-4 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-accent-soft)] shrink-0 ${
                              isRtl ? 'scale-x-[-1]' : ''
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Tab 2: Premium Visual Theme Gallery */}
        {activeTab === 'appearance' && (
          <ThemeGallery
            t={t}
            language={language}
            theme={theme}
            appearance={appearance}
            onSelectTheme={onSelectTheme}
            onSelectAppearance={onSelectAppearance}
          />
        )}

        {/* Tab 3: Account & Settings */}
        {activeTab === 'account' && (
          <div
            id="workspace-panel-account"
            role="tabpanel"
            aria-labelledby="workspace-tab-account"
            className="space-y-6 animate-fade-up max-w-5xl"
          >
            {/* Guest Workspace Profile Banner */}
            <div className="p-5 sm:p-6 rounded-2xl orbit-accent-surface flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div
                  className="w-12 h-12 rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <HardDrive className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-lg font-semibold text-[var(--orbit-text)] truncate">
                    {t.workspace.guestProfileName}
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--orbit-text-secondary)] truncate mt-0.5">
                    {t.workspace.guestProfileSub}
                  </p>
                </div>
              </div>
              <div className="text-xs font-mono tabular-nums text-[var(--orbit-text-secondary)] flex flex-wrap gap-x-3 gap-y-1 shrink-0">
                <span>{threads.length} {t.home.recentChatsLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{notes.length} {t.workspace.notesHeading}</span>
                <span aria-hidden="true">·</span>
                <span>{files.length} {t.workspace.filesLabel}</span>
              </div>
            </div>

            {/* Optional Account & Cloud Sync */}
            <Suspense
              fallback={
                <div className="p-6 rounded-2xl orbit-surface space-y-3">
                  <div className="h-5 w-44 rounded orbit-skeleton" />
                  <div className="h-12 w-full rounded-xl orbit-skeleton" />
                </div>
              }
            >
              <LazyAccountSyncCard
                language={language}
                threads={threads}
                briefs={briefs}
                tasks={tasks}
                notes={notes}
                onNotify={onNotify}
              />
            </Suspense>

            {/* Preferences, Privacy, Export & Reset */}
            <section className="rounded-2xl orbit-surface overflow-hidden">
              <div className="px-5 py-4 sm:px-6 border-b border-[var(--orbit-border)] bg-[var(--orbit-surface-subtle)]">
                <h2 className="font-display text-base font-semibold text-[var(--orbit-text)]">
                  {t.workspace.preferencesHeading}
                </h2>
              </div>

              <div className="divide-y divide-[var(--orbit-border)]">
                <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--orbit-text)]">
                      {t.workspace.languageSetting}
                    </h3>
                    <p className="text-xs text-[var(--orbit-text-muted)] mt-1">
                      {t.workspace.languageDesc}
                    </p>
                    <p className="text-xs text-[var(--orbit-accent-soft)] mt-1 font-medium">
                      {t.workspace.directionLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleLanguage}
                    className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto cursor-pointer orbit-focus-ring"
                  >
                    <Globe className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
                    <span>{language === 'en' ? 'Switch to العربية' : 'التبديل إلى English'}</span>
                  </button>
                </div>

                <div className="p-5 sm:p-6 space-y-4">
                  <div className="rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] px-4 py-3.5 text-xs sm:text-[13px] text-[var(--orbit-text-secondary)] flex items-start gap-2.5 leading-relaxed">
                    <ShieldCheck className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0 mt-0.5" />
                    <span>{t.workspace.privacyNote}</span>
                  </div>

                  <p className="text-xs text-[var(--orbit-text-muted)]">{t.workspace.backupNote}</p>

                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={onExportBackup}
                      className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-2 cursor-pointer orbit-focus-ring"
                    >
                      <Download className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
                      <span>{t.workspace.exportBackup}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onOpenAbout}
                      className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-2 cursor-pointer orbit-focus-ring"
                    >
                      <Info className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
                      <span>{t.workspace.openAbout}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowResetModal(true)}
                      className="min-h-[40px] px-4 rounded-xl border border-[var(--orbit-border-strong)] bg-[var(--orbit-bg)] hover:bg-[var(--orbit-danger-bg)] hover:border-[var(--orbit-danger-border)] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-danger)] inline-flex items-center gap-2 cursor-pointer transition-colors orbit-focus-ring"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>{t.workspace.resetData}</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>

      {/* Delete Note Confirmation Dialog */}
      <OrbitDialog
        open={Boolean(pendingDeleteNoteId)}
        onClose={() => setPendingDeleteNoteId(null)}
        title={t.workspace.deleteNoteConfirmTitle}
        description={t.workspace.deleteNoteConfirmBody}
        closeLabel={t.common.close}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingDeleteNoteId(null)}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.workspace.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                if (pendingDeleteNoteId) onDeleteNote(pendingDeleteNoteId);
                setPendingDeleteNoteId(null);
              }}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-danger text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.tasks.confirmDelete}
            </button>
          </>
        }
      />

      {/* Reset Confirmation Dialog */}
      <OrbitDialog
        open={showResetModal}
        onClose={() => setShowResetModal(false)}
        title={t.workspace.resetConfirmTitle}
        description={t.workspace.resetConfirmBody}
        closeLabel={t.common.close}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setShowResetModal(false)}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.workspace.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                onResetWorkspace();
                setShowResetModal(false);
              }}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-danger text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.workspace.resetConfirmAction}
            </button>
          </>
        }
      />
    </div>
  );
}
