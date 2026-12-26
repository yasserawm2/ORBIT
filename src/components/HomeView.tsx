import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckSquare,
  FileText,
  MessageSquare,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import {
  AnalyzedFile,
  ChatThread,
  Language,
  NavSection,
  ResearchBrief,
  SmartTask,
} from '../types/orbit';

interface HomeViewProps {
  t: TranslationSchema;
  language: Language;
  onNavigate: (section: NavSection) => void;
  onLaunchPrompt: (prompt: string) => void;
  threads: ChatThread[];
  tasks: SmartTask[];
  files: AnalyzedFile[];
  briefs: ResearchBrief[];
  onOpenThread: (threadId: string) => void;
  onboardingDismissed: boolean;
  onDismissOnboarding: () => void;
}

export function HomeView({
  t,
  language,
  onNavigate,
  onLaunchPrompt,
  threads,
  tasks,
  files,
  briefs,
  onOpenThread,
  onboardingDismissed,
  onDismissOnboarding,
}: HomeViewProps) {
  const [prompt, setPrompt] = useState('');

  const openTasks = tasks.filter((item) => !item.completed);
  const isRtl = language === 'ar';
  const hasActivity = threads.length > 0 || openTasks.length > 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = prompt.trim();
    if (!value) {
      onNavigate('assistant');
      return;
    }
    setPrompt('');
    onLaunchPrompt(value);
  };

  const modules: Array<{
    id: NavSection;
    title: string;
    meta: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'assistant',
      title: t.home.modules.assistantTitle,
      meta: t.home.modules.assistantMeta,
      description: t.home.modules.assistantDesc,
      icon: MessageSquare,
    },
    {
      id: 'research',
      title: t.home.modules.researchTitle,
      meta: t.home.modules.researchMeta,
      description: t.home.modules.researchDesc,
      icon: Search,
    },
    {
      id: 'files',
      title: t.home.modules.filesTitle,
      meta: t.home.modules.filesMeta,
      description: t.home.modules.filesDesc,
      icon: FileText,
    },
    {
      id: 'tasks',
      title: t.home.modules.tasksTitle,
      meta: t.home.modules.tasksMeta,
      description: t.home.modules.tasksDesc,
      icon: CheckSquare,
    },
  ];

  const metrics = [
    { label: t.home.recentChatsLabel, value: threads.length, target: 'assistant' as NavSection },
    { label: t.home.openTasksLabel, value: openTasks.length, target: 'tasks' as NavSection },
    { label: t.home.analyzedFilesLabel, value: files.length, target: 'files' as NavSection },
    { label: t.home.savedBriefsLabel, value: briefs.length, target: 'research' as NavSection },
  ];

  return (
    <div className="w-full animate-fade-up">
      {/* Calm, Theme-Aware Welcome Header */}
      <section className="orbit-hero-wash border-b border-[var(--orbit-border)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-10 sm:pt-14 sm:pb-14 lg:pt-16 lg:pb-16">
          <div className="max-w-3xl">
            <p className="text-xs font-medium tracking-[0.04em] text-[var(--orbit-accent-soft)]">
              ORBIT · {t.tagline}
            </p>
            <h1
              className="mt-3 font-display text-[clamp(2rem,4.4vw,3.25rem)] font-semibold leading-[1.12] tracking-[-0.025em] text-[var(--orbit-text)]"
              style={{ textWrap: 'balance' }}
            >
              {t.home.heroTitle}
            </h1>
            <p className="mt-4 text-[15px] sm:text-[16.5px] leading-[1.68] text-[var(--orbit-text-secondary)] max-w-2xl">
              {t.home.heroSubtitle}
            </p>
          </div>

          {/* Quick-Start Assistant Composer */}
          <form
            onSubmit={handleSubmit}
            className="mt-7 sm:mt-8 max-w-2xl rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] focus-within:border-[var(--orbit-accent)] focus-within:ring-2 focus-within:ring-[var(--orbit-accent-tint)] transition-all p-1.5 flex items-center gap-2 shadow-[var(--orbit-shadow-sm)]"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t.home.promptPlaceholder}
              className="flex-1 min-w-0 bg-transparent px-3 py-2.5 text-[15px] text-[var(--orbit-text)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 sm:px-5 rounded-xl orbit-btn-primary text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
            >
              <span className="hidden sm:inline">{t.home.sendPrompt}</span>
              <Send className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
            </button>
          </form>

          {/* Starter Prompts */}
          <div className="mt-4 flex flex-wrap gap-2 max-w-2xl">
            {t.home.quickPrompts.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onLaunchPrompt(item)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--orbit-surface)] hover:bg-[var(--orbit-hover)] border border-[var(--orbit-border)] text-[13px] text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] transition-colors cursor-pointer text-start orbit-focus-ring"
              >
                {item}
              </button>
            ))}
          </div>

          <p className="mt-5 text-xs text-[var(--orbit-text-muted)] max-w-2xl">{t.home.demoNote}</p>
        </div>
      </section>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12 space-y-10 sm:space-y-12">
        {/* Dismissible First-Run Onboarding Guide */}
        {!onboardingDismissed && (
          <section
            aria-label={t.onboarding.title}
            className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-[var(--orbit-text)]">
                  {t.onboarding.title}
                </h2>
                <p className="mt-1 text-sm text-[var(--orbit-text-secondary)]">
                  {t.onboarding.subtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={onDismissOnboarding}
                className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
                aria-label={t.onboarding.dismiss}
              >
                <X className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.onboarding.dismiss}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
              {t.onboarding.points.map((pt, idx) => (
                <div key={pt.title} className="space-y-1">
                  <div className="text-xs font-mono tabular-nums text-[var(--orbit-accent-soft)]">
                    0{idx + 1}
                  </div>
                  <div className="text-sm font-semibold text-[var(--orbit-text)]">{pt.title}</div>
                  <p className="text-xs sm:text-[13px] leading-relaxed text-[var(--orbit-text-muted)]">
                    {pt.desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="min-h-[40px] px-4 rounded-xl orbit-btn-primary text-xs font-medium whitespace-nowrap cursor-pointer orbit-focus-ring"
              >
                {t.onboarding.startChat}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('research')}
                className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium whitespace-nowrap cursor-pointer orbit-focus-ring"
              >
                {t.onboarding.startResearch}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('files')}
                className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium whitespace-nowrap cursor-pointer orbit-focus-ring"
              >
                {t.onboarding.tryFiles}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('about')}
                className="min-h-[40px] px-3 text-xs font-medium text-[var(--orbit-accent-soft)] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer orbit-focus-ring rounded-lg"
              >
                <span>{t.onboarding.learnMore}</span>
                <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
              </button>
            </div>
          </section>
        )}

        {/* Core Capabilities Matrix */}
        <section>
          <div className="mb-5">
            <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[var(--orbit-text)]">
              {t.home.modulesHeading}
            </h2>
            <p className="mt-1 text-sm text-[var(--orbit-text-muted)]">{t.home.modulesSub}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onNavigate(mod.id)}
                  className="group text-start p-5 sm:p-6 rounded-2xl orbit-surface hover:bg-[var(--orbit-elevated)] hover:border-[var(--orbit-border-strong)] transition-colors duration-150 flex flex-col justify-between min-h-[156px] cursor-pointer orbit-focus-ring"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <span className="w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
                      </span>
                      <ArrowUpRight
                        className={`w-4 h-4 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-text)] transition-colors shrink-0 ${
                          isRtl ? 'scale-x-[-1]' : ''
                        }`}
                      />
                    </div>
                    <h3 className="mt-4 font-display text-base sm:text-lg font-semibold text-[var(--orbit-text)]">
                      {mod.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--orbit-text-muted)]">{mod.meta}</p>
                    <p className="mt-2.5 text-sm leading-[1.6] text-[var(--orbit-text-secondary)]">
                      {mod.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Workspace Snapshot & Privacy Card */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between p-5 sm:p-6 rounded-2xl orbit-surface">
            <div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--orbit-text)]">
                    {t.home.snapshotHeading}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--orbit-text-muted)]">{t.home.snapshotSub}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="text-xs font-medium text-[var(--orbit-accent-soft)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring rounded-md px-1"
                >
                  <span>{t.home.viewWorkspace}</span>
                  <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                </button>
              </div>

              {/* Real Live Counts */}
              <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[var(--orbit-border)]">
                {metrics.map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => onNavigate(m.target)}
                    className="text-start group cursor-pointer orbit-focus-ring rounded-lg p-1 -m-1"
                  >
                    <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[var(--orbit-text)] group-hover:text-[var(--orbit-accent-soft)] transition-colors">
                      {m.value}
                    </div>
                    <div className="mt-1 text-xs text-[var(--orbit-text-muted)]">{m.label}</div>
                  </button>
                ))}
              </div>

              {/* Recent Activity */}
              {!hasActivity ? (
                <div className="mt-5 py-4 text-sm text-[var(--orbit-text-muted)]">
                  {t.home.noRecentChats}
                </div>
              ) : (
                <div className="mt-4 divide-y divide-[var(--orbit-border)]">
                  {threads.slice(0, 2).map((thread) => (
                    <button
                      key={thread.id}
                      type="button"
                      onClick={() => onOpenThread(thread.id)}
                      className="w-full py-3 flex items-center justify-between gap-4 text-start transition-colors cursor-pointer group orbit-focus-ring rounded-lg"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--orbit-text)] group-hover:text-[var(--orbit-accent-soft)] truncate transition-colors">
                          {thread.title}
                        </div>
                        <div className="text-xs text-[var(--orbit-text-muted)] mt-0.5">
                          {t.home.continueReading} ·{' '}
                          <span className="font-mono tabular-nums">{thread.messages.length}</span>
                        </div>
                      </div>
                      <ArrowRight
                        className={`w-4 h-4 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-accent-soft)] shrink-0 ${
                          isRtl ? 'scale-x-[-1]' : ''
                        }`}
                      />
                    </button>
                  ))}

                  {openTasks.slice(0, 2).map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => onNavigate('tasks')}
                      className="w-full py-3 flex items-center justify-between gap-4 text-start transition-colors cursor-pointer group orbit-focus-ring rounded-lg"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[var(--orbit-text)] group-hover:text-[var(--orbit-accent-soft)] truncate transition-colors">
                          {task.title}
                        </div>
                        <div className="text-xs text-[var(--orbit-text-muted)] mt-0.5">
                          {t.tasks.priorities[task.priority]} · {t.home.dueLabel}{' '}
                          <span className="font-mono tabular-nums">{task.dueDate}</span>
                        </div>
                      </div>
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

          <div className="lg:col-span-5 p-5 sm:p-6 rounded-2xl orbit-surface flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
              </div>
              <div className="text-xs font-medium text-[var(--orbit-accent-soft)]">
                {t.nav.files} · <span className="font-mono tabular-nums">{files.length}</span>
              </div>
              <h3 className="font-display text-lg font-semibold text-[var(--orbit-text)]">
                {t.home.modules.filesTitle}
              </h3>
              <p className="text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
                {t.files.localOnlyNotice}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate('files')}
                className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-sm font-medium inline-flex items-center gap-2 cursor-pointer orbit-focus-ring"
              >
                <span>{t.home.openModule}</span>
                <ArrowRight className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('research')}
                className="min-h-[40px] px-3.5 text-sm font-medium text-[var(--orbit-accent-soft)] hover:underline inline-flex items-center gap-1 cursor-pointer orbit-focus-ring rounded-xl"
              >
                <span>{t.nav.research}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Quiet Footer */}
        <footer className="pt-6 border-t border-[var(--orbit-border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--orbit-text-muted)]">
          <span>
            {t.founderCredit} · {t.about.freeNote}
          </span>
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="min-h-[36px] text-[var(--orbit-accent-soft)] hover:underline inline-flex items-center gap-1 font-medium cursor-pointer orbit-focus-ring rounded-md px-1"
          >
            <span>{t.about.footerLink}</span>
            <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
          </button>
        </footer>
      </div>
    </div>
  );
}
