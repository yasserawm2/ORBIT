import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Download,
  Globe,
  Info,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import {
  AnalyzedFile,
  ChatThread,
  Language,
  ResearchBrief,
  SmartTask,
  WorkspaceNote,
} from '../types/orbit';

interface WorkspaceViewProps {
  t: TranslationSchema;
  language: Language;
  onToggleLanguage: () => void;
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
}

export function WorkspaceView({
  t,
  language,
  onToggleLanguage,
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
}: WorkspaceViewProps) {
  const [activeNoteId, setActiveNoteId] = useState<string | null>(notes[0]?.id ?? null);
  const [showResetModal, setShowResetModal] = useState(false);

  useEffect(() => {
    if (!showResetModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowResetModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showResetModal]);

  const isRtl = language === 'ar';
  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0] ?? null;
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
    setActiveNoteId(newId);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 animate-fade-up space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F7FC]">
            {t.workspace.title}
          </h1>
          <p className="mt-1 text-sm text-[#8696B4]">{t.workspace.subtitle}</p>
        </div>

        <div className="flex items-center gap-4 p-4 rounded-2xl orbit-surface self-start sm:self-auto">
          <svg width="72" height="72" viewBox="0 0 72 72" className="shrink-0 -rotate-90" aria-hidden="true">
            <circle cx="36" cy="36" r={ringRadius} fill="none" stroke="#1E293B" strokeWidth="6" />
            <circle
              cx="36"
              cy="36"
              r={ringRadius}
              fill="none"
              stroke="url(#orbit-progress)"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
            />
            <defs>
              <linearGradient id="orbit-progress" x1="0" y1="0" x2="72" y2="72" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#60A5FA" />
                <stop offset="100%" stopColor="#A78BFA" />
              </linearGradient>
            </defs>
          </svg>
          <div>
            <div className="font-display text-2xl font-semibold tabular-nums text-[#F4F7FC]">
              {completionPct}%
            </div>
            <div className="text-xs text-[#8696B4]">
              {t.workspace.progressLabel}
            </div>
            <div className="text-xs font-mono tabular-nums text-[#9BAAC4] mt-0.5">
              {completedTasks}/{totalTasks} · {files.length} {t.workspace.filesLabel}
            </div>
          </div>
        </div>
      </div>

      {/* Personal Notes Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-base font-semibold text-[#F4F7FC]">
              {t.workspace.notesHeading}
            </h2>
            <button
              type="button"
              onClick={handleCreateNote}
              className="min-h-[36px] px-3 rounded-xl bg-[#1A2542] hover:bg-[#23335C] text-xs font-medium text-[#F4F7FC] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.workspace.newNote}</span>
            </button>
          </div>

          {notes.length === 0 ? (
            <div className="p-5 rounded-2xl orbit-surface text-sm text-[#8696B4]">
              {t.workspace.emptyNotes}
            </div>
          ) : (
            <div className="space-y-2">
              {notes.map((note) => {
                const selected = activeNote?.id === note.id;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => setActiveNoteId(note.id)}
                    className={`w-full text-start p-3.5 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#14203C] border-[#6366F1]/45'
                        : 'bg-[#0D1426] border-[#94A3B8]/12 hover:bg-[#121B33]'
                    }`}
                  >
                    <div className="text-sm font-medium text-[#F4F7FC] truncate">
                      {note.title || t.workspace.newNote}
                    </div>
                    <div className="mt-1 text-xs text-[#8696B4]">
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
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#94A3B8]/12">
                <div className="flex items-center gap-2">
                  <select
                    value={activeNote.category}
                    onChange={(e) =>
                      onUpdateNote(activeNote.id, {
                        category: e.target.value as WorkspaceNote['category'],
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#070B17] border border-[#94A3B8]/16 text-xs text-[#DCE4F4]"
                  >
                    <option value="general">{t.workspace.noteCategories.general}</option>
                    <option value="research">{t.workspace.noteCategories.research}</option>
                    <option value="meeting">{t.workspace.noteCategories.meeting}</option>
                    <option value="idea">{t.workspace.noteCategories.idea}</option>
                  </select>
                  <span className="text-xs text-[#7384A2]">{t.workspace.autosaved}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteNote(activeNote.id)}
                  className="min-h-[34px] px-2.5 rounded-lg text-xs text-[#8696B4] hover:text-[#F87171] inline-flex items-center gap-1 cursor-pointer"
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
                className="w-full bg-transparent font-display text-xl font-semibold text-[#F4F7FC] placeholder:text-[#64748B] focus:outline-none"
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
                className="w-full resize-y bg-transparent text-[15px] leading-[1.7] text-[#C6D1E6] placeholder:text-[#64748B] focus:outline-none"
              />
            </div>
          ) : (
            <div className="p-8 rounded-2xl orbit-surface text-sm text-[#8696B4]">
              {t.workspace.emptyNotes}
            </div>
          )}
        </div>
      </section>

      {/* Saved Collections */}
      <section>
        <h2 className="font-display text-base font-semibold text-[#F4F7FC] mb-3">
          {t.workspace.savedItemsHeading}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl orbit-surface">
            <h3 className="text-xs font-medium text-[#8696B4] mb-3">
              {t.workspace.pinnedThreads} · <span className="tabular-nums">{pinnedThreads.length}</span>
            </h3>
            {pinnedThreads.length === 0 ? (
              <p className="text-sm text-[#8696B4]">{t.workspace.noPinned}</p>
            ) : (
              <div className="divide-y divide-[#94A3B8]/10">
                {pinnedThreads.map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => onOpenThread(th.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-start text-sm text-[#DCE4F4] hover:text-white cursor-pointer"
                  >
                    <span className="truncate">{th.title}</span>
                    <ArrowRight className={`w-4 h-4 text-[#7384A2] shrink-0 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="p-5 rounded-2xl orbit-surface">
            <h3 className="text-xs font-medium text-[#8696B4] mb-3">
              {t.workspace.savedBriefs} · <span className="tabular-nums">{savedBriefs.length}</span>
            </h3>
            {savedBriefs.length === 0 ? (
              <p className="text-sm text-[#8696B4]">{t.workspace.noBriefs}</p>
            ) : (
              <div className="divide-y divide-[#94A3B8]/10">
                {savedBriefs.map((br) => (
                  <button
                    key={br.id}
                    type="button"
                    onClick={() => onOpenBrief(br.id)}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-start text-sm text-[#DCE4F4] hover:text-white cursor-pointer"
                  >
                    <span className="truncate">{br.query}</span>
                    <ArrowRight className={`w-4 h-4 text-[#7384A2] shrink-0 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Preferences */}
      <section className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-5">
        <h2 className="font-display text-base font-semibold text-[#F4F7FC]">
          {t.workspace.preferencesHeading}
        </h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#94A3B8]/12">
          <div>
            <div className="text-sm font-medium text-[#F4F7FC]">
              {t.workspace.languageSetting}
            </div>
            <p className="text-xs text-[#8696B4] mt-1">{t.workspace.languageDesc}</p>
            <p className="text-xs text-[#93C5FD] mt-1">{t.workspace.directionLabel}</p>
          </div>
          <button
            type="button"
            onClick={onToggleLanguage}
            className="min-h-[42px] px-4 rounded-xl bg-[#16223E] hover:bg-[#1E2F54] border border-[#94A3B8]/20 text-sm font-medium text-[#F4F7FC] inline-flex items-center gap-2 whitespace-nowrap self-start sm:self-auto cursor-pointer"
          >
            <Globe className="w-4 h-4 text-[#60A5FA]" />
            <span>{language === 'en' ? 'Switch to العربية' : 'التبديل إلى English'}</span>
          </button>
        </div>

        <p className="text-xs text-[#8696B4]">{t.workspace.backupNote}</p>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="min-h-[42px] px-4 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs font-medium text-[#DCE4F4] inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#60A5FA]" />
            <span>{t.workspace.exportBackup}</span>
          </button>
          <button
            type="button"
            onClick={onOpenAbout}
            className="min-h-[42px] px-4 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs font-medium text-[#DCE4F4] inline-flex items-center gap-2 cursor-pointer"
          >
            <Info className="w-4 h-4 text-[#A78BFA]" />
            <span>{t.workspace.openAbout}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowResetModal(true)}
            className="min-h-[42px] px-4 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#2A1520] hover:border-[#F87171]/40 text-xs font-medium text-[#CBD5E1] hover:text-[#FCA5A5] inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{t.workspace.resetData}</span>
          </button>
        </div>
      </section>

      {/* Reset Confirmation Modal */}
      {showResetModal && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowResetModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#0F172A] border border-[#94A3B8]/20 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-semibold text-[#F4F7FC]">
              {t.workspace.resetConfirmTitle}
            </h3>
            <p className="text-sm text-[#9BAAC4] leading-relaxed">
              {t.workspace.resetConfirmBody}
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="min-h-[40px] px-4 rounded-xl bg-[#192646] text-xs font-medium text-[#DCE4F4] cursor-pointer"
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
