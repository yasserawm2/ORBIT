import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  Globe,
  Info,
  Moon,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { ORBIT_THEMES } from '../data/themes';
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

const LazyAccountSyncCard = lazy(() =>
  import('./AccountSyncCard').then((m) => ({ default: m.AccountSyncCard }))
);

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
  const [activeNoteId, setActiveNoteId] = useState<string | null>(notes[0]?.id ?? null);
  const [noteSearch, setNoteSearch] = useState('');
  const [pendingDeleteNoteId, setPendingDeleteNoteId] = useState<string | null>(null);
  const [showResetModal, setShowResetModal] = useState(false);

  useEffect(() => {
    if (!showResetModal && !pendingDeleteNoteId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowResetModal(false);
        setPendingDeleteNoteId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showResetModal, pendingDeleteNoteId]);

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

  const ringRadius = 30;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference - (completionPct / 100) * circumference;

  const handleCreateNote = () => {
    const newId = onAddNote('', '', 'general');
    setNoteSearch('');
    setActiveNoteId(newId);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 animate-fade-up space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--orbit-text)]">
            {t.workspace.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--orbit-text-muted)]">{t.workspace.subtitle}</p>
        </div>

        <div className="flex items-center gap-4 p-4 rounded-2xl orbit-surface self-start sm:self-auto">
          <svg
            width="72"
            height="72"
            viewBox="0 0 72 72"
            className="shrink-0 -rotate-90"
            aria-hidden="true"
          >
            <circle
              cx="36"
              cy="36"
              r={ringRadius}
              fill="none"
              stroke="var(--orbit-border-strong)"
              strokeWidth="6"
            />
            <circle
              cx="36"
              cy="36"
              r={ringRadius}
              fill="none"
              stroke="var(--orbit-accent)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          <div>
            <div className="font-display text-2xl font-semibold tabular-nums text-[var(--orbit-text)]">
              {completionPct}%
            </div>
            <div className="text-xs text-[var(--orbit-text-muted)]">{t.workspace.progressLabel}</div>
            <div className="text-xs font-mono tabular-nums text-[var(--orbit-text-secondary)] mt-0.5">
              {completedTasks}/{totalTasks} · {files.length} {t.workspace.filesLabel}
            </div>
          </div>
        </div>
      </div>

      {/* Personal Notes Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-base font-semibold text-[var(--orbit-text)]">
              {t.workspace.notesHeading}
            </h2>
            <button
              type="button"
              onClick={handleCreateNote}
              className="min-h-[36px] px-3 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer orbit-focus-ring"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.workspace.newNote}</span>
            </button>
          </div>

          {notes.length > 0 && (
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
                  className="absolute top-1/2 -translate-y-1/2 end-2.5 text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] cursor-pointer"
                  aria-label={t.common.close}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {notes.length === 0 ? (
            <div className="p-5 rounded-2xl orbit-surface text-sm text-[var(--orbit-text-muted)]">
              {t.workspace.emptyNotes}
            </div>
          ) : filteredNotes.length === 0 ? (
            <div className="p-5 rounded-2xl orbit-surface text-xs text-[var(--orbit-text-muted)]">
              {t.workspace.noNotesMatch}
            </div>
          ) : (
            <div className="space-y-2 max-h-[420px] overflow-y-auto orbit-scrollbar pe-0.5">
              {filteredNotes.map((note) => {
                const selected = activeNote?.id === note.id;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => setActiveNoteId(note.id)}
                    className={`w-full text-start p-3.5 rounded-xl border transition-colors cursor-pointer orbit-focus-ring ${
                      selected
                        ? 'bg-[var(--orbit-accent-tint)] border-[var(--orbit-accent)]'
                        : 'bg-[var(--orbit-surface)] border-[var(--orbit-border)] hover:bg-[var(--orbit-hover)]'
                    }`}
                  >
                    <div className="text-sm font-medium text-[var(--orbit-text)] truncate">
                      {note.title || t.workspace.newNote}
                    </div>
                    <div className="mt-1 text-xs text-[var(--orbit-text-muted)]">
                      {t.workspace.noteCategories[note.category]} ·{' '}
                      <span className="font-mono tabular-nums">
                        {note.updatedAt.split('T')[0]}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-8">
          {activeNote ? (
            <div className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--orbit-border)]">
                <div className="flex items-center gap-2">
                  <select
                    value={activeNote.category}
                    onChange={(e) =>
                      onUpdateNote(activeNote.id, {
                        category: e.target.value as WorkspaceNote['category'],
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="min-h-[34px] px-2.5 rounded-lg orbit-input text-xs"
                    aria-label="Category"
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
                  className="min-h-[34px] px-2.5 rounded-lg text-xs text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.workspace.deleteNote}</span>
                </button>
              </div>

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
                className="w-full bg-transparent font-display text-xl font-semibold text-[var(--orbit-text)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none"
              />

              <textarea
                rows={7}
                value={activeNote.content}
                onChange={(e) =>
                  onUpdateNote(activeNote.id, {
                    content: e.target.value,
                    updatedAt: new Date().toISOString(),
                  })
                }
                placeholder={t.workspace.noteContentPlaceholder}
                className="w-full resize-y bg-transparent text-[15px] leading-[1.7] text-[var(--orbit-text-secondary)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none"
              />
            </div>
          ) : (
            <div className="p-8 rounded-2xl orbit-surface text-sm text-[var(--orbit-text-muted)]">
              {t.workspace.emptyNotes}
            </div>
          )}
        </div>
      </section>

      {/* Saved Collections */}
      <section>
        <h2 className="font-display text-base font-semibold text-[var(--orbit-text)] mb-3">
          {t.workspace.savedItemsHeading}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl orbit-surface">
            <h3 className="text-xs font-medium text-[var(--orbit-text-muted)] mb-3">
              {t.workspace.pinnedThreads} ·{' '}
              <span className="font-mono tabular-nums">{pinnedThreads.length}</span>
            </h3>
            {pinnedThreads.length === 0 ? (
              <p className="text-sm text-[var(--orbit-text-muted)]">{t.workspace.noPinned}</p>
            ) : (
              <div className="divide-y divide-[var(--orbit-border)]">
                {pinnedThreads.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => onOpenThread(th.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-start text-sm text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] cursor-pointer"
                  >
                    <span className="truncate">{th.title}</span>
                    <ArrowRight
                      className={`w-4 h-4 text-[var(--orbit-text-muted)] shrink-0 ${
                        isRtl ? 'scale-x-[-1]' : ''
                      }`}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl orbit-surface">
            <h3 className="text-xs font-medium text-[var(--orbit-text-muted)] mb-3">
              {t.workspace.savedBriefs} ·{' '}
              <span className="font-mono tabular-nums">{savedBriefs.length}</span>
            </h3>
            {savedBriefs.length === 0 ? (
              <p className="text-sm text-[var(--orbit-text-muted)]">{t.workspace.noBriefs}</p>
            ) : (
              <div className="divide-y divide-[var(--orbit-border)]">
                {savedBriefs.map((br) => (
                  <button
                    key={br.id}
                    type="button"
                    onClick={() => onOpenBrief(br.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-start text-sm text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] cursor-pointer"
                  >
                    <span className="truncate">{br.query}</span>
                    <ArrowRight
                      className={`w-4 h-4 text-[var(--orbit-text-muted)] shrink-0 ${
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

      {/* Unified Settings Section Header */}
      <div className="pt-2 border-t border-[var(--orbit-border)]">
        <h2 className="font-display text-lg font-semibold text-[var(--orbit-text)]">
          {t.workspace.settingsHeading}
        </h2>
      </div>

      {/* Appearance & Theme Settings */}
      <section className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[var(--orbit-border)]">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--orbit-text)]">
              {t.workspace.appearanceHeading}
            </h3>
            <p className="text-xs text-[var(--orbit-text-muted)] mt-1 max-w-xl leading-relaxed">
              {t.workspace.appearanceDesc}
            </p>
          </div>
          <span className="text-xs text-[var(--orbit-text-muted)] whitespace-nowrap shrink-0">
            {t.workspace.appearanceSaved}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm font-medium text-[var(--orbit-text)]">
            {t.workspace.modeLabel}
          </div>
          <div
            role="radiogroup"
            aria-label={t.workspace.modeLabel}
            className="inline-flex p-1 rounded-xl orbit-segmented self-start sm:self-auto"
          >
            <button
              type="button"
              role="radio"
              aria-checked={appearance === 'dark'}
              onClick={() => onSelectAppearance('dark')}
              className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer orbit-focus-ring ${
                appearance === 'dark'
                  ? 'orbit-btn-primary'
                  : 'text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)]'
              }`}
            >
              <Moon className="w-4 h-4 shrink-0" />
              <span>{t.workspace.modeDark}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={appearance === 'light'}
              onClick={() => onSelectAppearance('light')}
              className={`min-h-[40px] px-4 rounded-lg text-xs sm:text-sm font-medium inline-flex items-center gap-2 transition-colors cursor-pointer orbit-focus-ring ${
                appearance === 'light'
                  ? 'orbit-btn-primary'
                  : 'text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)]'
              }`}
            >
              <Sun className="w-4 h-4 shrink-0" />
              <span>{t.workspace.modeLight}</span>
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <div className="text-sm font-medium text-[var(--orbit-text)]">
            {t.workspace.themeLabel}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {ORBIT_THEMES.map((item) => {
              const selected = theme === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectTheme(item.id)}
                  className={`min-h-[68px] p-3.5 rounded-xl border text-start flex items-center justify-between gap-3 transition-colors cursor-pointer orbit-focus-ring ${
                    selected
                      ? 'bg-[var(--orbit-elevated)] border-[var(--orbit-accent)]'
                      : 'bg-[var(--orbit-bg)] border-[var(--orbit-border)] hover:bg-[var(--orbit-hover)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex items-center shrink-0" aria-hidden="true">
                      <span
                        className="w-6 h-6 rounded-full border border-black/15"
                        style={{ backgroundColor: item.swatch }}
                      />
                      <span
                        className="w-4 h-4 rounded-full -ms-2 border border-black/15"
                        style={{ backgroundColor: item.secondarySwatch }}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--orbit-text)] truncate">
                        {isRtl ? item.labelAr : item.labelEn}
                      </div>
                      <div className="text-xs text-[var(--orbit-text-muted)] truncate">
                        {isRtl ? item.descAr : item.descEn}
                      </div>
                    </div>
                  </div>
                  {selected && (
                    <span className="w-6 h-6 rounded-full orbit-btn-primary flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="text-[11px] font-medium text-[var(--orbit-accent-soft)]">
              {t.workspace.livePreviewLabel}
            </div>
            <div className="font-display text-sm sm:text-base font-semibold text-[var(--orbit-text)]">
              {t.workspace.livePreviewTitle}
            </div>
            <p className="text-xs text-[var(--orbit-text-muted)] max-w-xl leading-relaxed">
              {t.workspace.livePreviewBody}
            </p>
          </div>
          <span className="min-h-[38px] px-4 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center justify-center whitespace-nowrap self-start sm:self-auto shrink-0 select-none">
            {t.workspace.livePreviewAction}
          </span>
        </div>
      </section>

      {/* Optional Account & Cloud Sync */}
      <Suspense fallback={null}>
        <LazyAccountSyncCard
          language={language}
          threads={threads}
          briefs={briefs}
          tasks={tasks}
          notes={notes}
          onNotify={onNotify}
        />
      </Suspense>

      {/* Language, Privacy, Export & Reset */}
      <section className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-5">
        <h3 className="font-display text-base font-semibold text-[var(--orbit-text)]">
          {t.workspace.preferencesHeading}
        </h3>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--orbit-border)]">
          <div>
            <div className="text-sm font-medium text-[var(--orbit-text)]">
              {t.workspace.languageSetting}
            </div>
            <p className="text-xs text-[var(--orbit-text-muted)] mt-1">
              {t.workspace.languageDesc}
            </p>
            <p className="text-xs text-[var(--orbit-accent-soft)] mt-1">
              {t.workspace.directionLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleLanguage}
            className="min-h-[42px] px-4 rounded-xl orbit-btn-secondary text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto cursor-pointer orbit-focus-ring"
          >
            <Globe className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
            <span>{language === 'en' ? 'Switch to العربية' : 'التبديل إلى English'}</span>
          </button>
        </div>

        <div className="rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] px-4 py-3 text-xs text-[var(--orbit-text-secondary)] flex items-start gap-2.5 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0 mt-0.5" />
          <span>{t.workspace.privacyNote}</span>
        </div>

        <p className="text-xs text-[var(--orbit-text-muted)]">{t.workspace.backupNote}</p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="min-h-[42px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-2 cursor-pointer orbit-focus-ring"
          >
            <Download className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
            <span>{t.workspace.exportBackup}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAbout}
            className="min-h-[42px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-2 cursor-pointer orbit-focus-ring"
          >
            <Info className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
            <span>{t.workspace.openAbout}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            className="min-h-[42px] px-4 rounded-xl border border-[var(--orbit-border-strong)] bg-[var(--orbit-bg)] hover:bg-[var(--orbit-danger-bg)] hover:border-[var(--orbit-danger-border)] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-danger)] inline-flex items-center gap-2 cursor-pointer transition-colors orbit-focus-ring"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t.workspace.resetData}</span>
          </button>
        </div>
      </section>

      {/* Delete Note Confirmation Modal */}
      {pendingDeleteNoteId && (
        <div
          className="fixed inset-0 z-50 bg-[var(--orbit-scrim)] backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingDeleteNoteId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="orbit-delete-note-title"
            className="w-full max-w-sm rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] p-6 space-y-4 shadow-[var(--orbit-shadow-md)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="orbit-delete-note-title"
              className="font-display text-lg font-semibold text-[var(--orbit-text)]"
            >
              {t.workspace.deleteNoteConfirmTitle}
            </h3>
            <p className="text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
              {t.workspace.deleteNoteConfirmBody}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingDeleteNoteId(null)}
                className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer"
              >
                {t.workspace.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteNote(pendingDeleteNoteId);
                  setPendingDeleteNoteId(null);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-medium text-white cursor-pointer"
              >
                {t.tasks.confirmDelete}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Modal */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 bg-[var(--orbit-scrim)] backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowResetModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="orbit-reset-workspace-title"
            className="w-full max-w-md rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] p-6 space-y-4 shadow-[var(--orbit-shadow-md)]"
            onClick={(e) => e.stopPropagation()}
          >
            <h3
              id="orbit-reset-workspace-title"
              className="font-display text-lg font-semibold text-[var(--orbit-text)]"
            >
              {t.workspace.resetConfirmTitle}
            </h3>
            <p className="text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
              {t.workspace.resetConfirmBody}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer"
              >
                {t.workspace.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetWorkspace();
                  setShowResetModal(false);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-xs font-medium text-white cursor-pointer"
              >
                {t.workspace.resetConfirmAction}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
