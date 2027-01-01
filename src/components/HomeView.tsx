import React, { useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  ChevronDown,
  Folder,
  FolderKanban,
  Globe,
  Info,
  MessageSquare,
  Pin,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from 'lucide-react';
import { useOrbitAuth } from '../contexts/OrbitAuthContext';
import { TranslationSchema } from '../data/translations';
import {
  AnalyzedFile,
  ChatThread,
  Language,
  NavSection,
  ResearchBrief,
  SmartTask,
} from '../types/orbit';
import {
  OrbitHeroEmblem,
  OrbitSparkIcon,
  OrbitStarMark,
  OrbitWaveBackdrop,
} from './OrbitHeroEmblem';

interface HomeViewProps {
  t: TranslationSchema;
  language: Language;
  onToggleLanguage?: () => void;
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
  onToggleLanguage,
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
  const { user } = useOrbitAuth();
  const isRtl = language === 'ar';

  const openTasks = tasks.filter((item) => !item.completed);
  const orderedThreads = [
    ...threads.filter((thread) => thread.pinned),
    ...threads.filter((thread) => !thread.pinned),
  ].slice(0, 4);

  const hasWorkspaceActivity =
    threads.length > 0 || openTasks.length > 0 || files.length > 0 || briefs.length > 0;

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const value = prompt.trim();
    if (!value) {
      onNavigate('assistant');
      return;
    }
    setPrompt('');
    onLaunchPrompt(value);
  };

  const capabilities = isRtl
    ? [
        {
          id: 'assistant' as NavSection,
          icon: MessageSquare,
          title: t.home.modules.assistantTitle,
          desc: 'احصل على إجابات فورية وذكية في مساحة محادثة واحدة.',
        },
        {
          id: 'research' as NavSection,
          icon: Search,
          title: t.home.modules.researchTitle,
          desc: 'استكشف المواضيع بعمق وأنشئ ملخصات منظمة.',
        },
        {
          id: 'files' as NavSection,
          icon: Folder,
          title: t.home.modules.filesTitle,
          desc: 'ارفع ملفاتك وحللها محلياً بخصوصية كاملة.',
        },
        {
          id: 'tasks' as NavSection,
          icon: CheckSquare,
          title: t.home.modules.tasksTitle,
          desc: 'خطط ونظم مهامك وأنجز أولوياتك اليومية.',
        },
      ]
    : [
        {
          id: 'assistant' as NavSection,
          icon: MessageSquare,
          title: 'AI Assistant',
          desc: 'Get instant, intelligent responses.',
        },
        {
          id: 'research' as NavSection,
          icon: Search,
          title: 'Deep Research',
          desc: 'Explore, discover, and learn more.',
        },
        {
          id: 'files' as NavSection,
          icon: Folder,
          title: 'File Analysis',
          desc: 'Upload and analyze any file.',
        },
        {
          id: 'tasks' as NavSection,
          icon: CheckSquare,
          title: 'Smart Tasks',
          desc: 'Plan, organize, and get things done.',
        },
      ];

  const accountLabel = user
    ? user.displayName || user.email?.split('@')[0] || (isRtl ? 'حسابي' : 'Account')
    : isRtl
    ? 'تسجيل الدخول'
    : 'Sign In';

  return (
    <div className="w-full min-w-0 animate-fade-up">
      {/* ============================================================
          1. FULL-VIEWPORT ORBITAL HERO STAGE (REFERENCE COMPOSITION)
         ============================================================ */}
      <section className="orbit-ref-stage relative min-h-[calc(100svh-104px)] lg:min-h-[100svh] flex flex-col justify-between px-4 sm:px-8 lg:px-12 py-4 sm:py-6">
        <OrbitWaveBackdrop />

        {/* Desktop Floating Top Header (matches reference top-left logo + top-right EN/AR & Sign In) */}
        <header className="relative z-10 hidden lg:flex items-center justify-between gap-4 w-full max-w-[1340px] mx-auto">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-3 cursor-pointer orbit-focus-ring rounded-xl py-1 pe-2"
            aria-label={t.nav.homeAria}
          >
            <OrbitStarMark size={34} />
            <span className="font-display text-[17px] font-semibold tracking-[0.28em] text-[var(--orbit-text)] uppercase">
              ORBIT
            </span>
          </button>

          <div className="flex items-center gap-3">
            {onToggleLanguage && (
              <button
                type="button"
                onClick={onToggleLanguage}
                className="min-h-[40px] px-4 rounded-full text-[13px] font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-2 cursor-pointer transition-colors orbit-focus-ring"
                aria-label={t.nav.language}
              >
                <Globe className="w-4 h-4 text-[var(--orbit-text-secondary)] shrink-0" />
                <span className="tracking-[0.04em]">
                  <span className={language === 'en' ? 'text-[var(--orbit-text)] font-semibold' : ''}>EN</span>
                  {' / '}
                  <span className={language === 'ar' ? 'text-[var(--orbit-text)] font-semibold' : ''}>AR</span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="orbit-ref-glass-pill min-h-[40px] px-5 rounded-full text-[13px] font-medium text-[var(--orbit-text)] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer orbit-focus-ring"
            >
              <UserRound className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />
              <span>{accountLabel}</span>
            </button>
          </div>
        </header>

        {/* Mobile Quick Account Pill (subtle, keeps mobile header uncluttered) */}
        <div className="relative z-10 flex lg:hidden justify-end">
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className="orbit-ref-glass-pill min-h-[34px] px-3.5 rounded-full text-xs font-medium text-[var(--orbit-text)] inline-flex items-center gap-1.5 cursor-pointer orbit-focus-ring"
          >
            <UserRound className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)] shrink-0" />
            <span>{accountLabel}</span>
          </button>
        </div>

        {/* Centered Monumental Emblem + Headline + Pill Composer + 4-Card Dock */}
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center w-full max-w-[1080px] mx-auto pt-4 pb-6 sm:pt-6 sm:pb-8 lg:py-4">
          <OrbitHeroEmblem />

          {/* Headline with Accent Highlight */}
          <h2 className="mt-3 sm:mt-4 text-center font-display text-[clamp(1.75rem,3.6vw,2.9rem)] font-medium leading-[1.15] tracking-[-0.02em] text-[var(--orbit-text)]">
            {isRtl ? (
              <>
                مساحتك الذكية.{' '}
                <span className="text-[var(--orbit-accent-soft)] font-semibold">بلا</span> حدود.
              </>
            ) : (
              <>
                Your AI.{' '}
                <span className="text-[var(--orbit-accent-soft)] font-semibold">Without</span>{' '}
                Limits.
              </>
            )}
          </h2>

          <p className="mt-2.5 sm:mt-3 text-center text-[14.5px] sm:text-[17px] font-normal tracking-[0.01em] text-[var(--orbit-text-secondary)] max-w-xl">
            {isRtl
              ? 'محادثة. بحث. تحليل. إنجاز أكثر.'
              : 'Chat. Research. Analyze. Achieve more.'}
          </p>

          {/* Signature Glowing Pill Search / Prompt Bar */}
          <form
            onSubmit={handleSubmit}
            className="orbit-ref-pill mt-6 sm:mt-8 w-full max-w-[680px] rounded-full p-2 ps-5 pe-2 flex items-center gap-3"
          >
            <OrbitSparkIcon size={18} className="text-[var(--orbit-accent-soft)] shrink-0" />
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={isRtl ? 'اسأل ORBIT أي شيء...' : 'Ask ORBIT anything...'}
              aria-label={isRtl ? 'اسأل ORBIT أي شيء' : 'Ask ORBIT anything'}
              className="flex-1 min-w-0 bg-transparent text-[15px] sm:text-[16px] text-[var(--orbit-text)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none py-2"
            />
            <button
              type="submit"
              aria-label={t.home.sendPrompt}
              className="orbit-ref-send-btn w-[46px] h-[46px] rounded-full flex items-center justify-center shrink-0 cursor-pointer orbit-focus-ring"
            >
              <ArrowRight className={`w-5 h-5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
            </button>
          </form>

          {/* Four Equal Glass Capability Cards */}
          <div className="mt-7 sm:mt-9 lg:mt-10 w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <button
                  key={cap.id}
                  type="button"
                  onClick={() => onNavigate(cap.id)}
                  className="orbit-ref-card group text-start p-5 rounded-[20px] flex flex-col justify-between gap-5 cursor-pointer orbit-focus-ring min-h-[152px] sm:min-h-[164px]"
                >
                  <div>
                    <Icon className="w-6 h-6 text-[var(--orbit-text)] opacity-90 group-hover:text-[var(--orbit-accent-soft)] transition-colors" />
                    <h3 className="mt-4 font-display text-[16px] font-semibold text-[var(--orbit-text)] leading-snug">
                      {cap.title}
                    </h3>
                  </div>

                  <div className="flex items-end justify-between gap-3 mt-auto">
                    <p className="text-[12.5px] leading-[1.48] text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-text-secondary)] transition-colors min-h-[2.96em] flex items-end">
                      {cap.desc}
                    </p>
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-full border border-[var(--orbit-border-strong)] group-hover:border-[var(--orbit-accent-soft)] group-hover:bg-[var(--orbit-accent-tint)] flex items-center justify-center shrink-0 transition-colors"
                    >
                      <ArrowRight
                        className={`w-3.5 h-3.5 text-[var(--orbit-text-secondary)] group-hover:text-[var(--orbit-accent-soft)] transition-transform ${
                          isRtl
                            ? 'scale-x-[-1] group-hover:-translate-x-0.5'
                            : 'group-hover:translate-x-0.5'
                        }`}
                      />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Grounded Reference Footer Strip */}
        <footer className="relative z-10 w-full max-w-[1340px] mx-auto pt-4 flex flex-col md:flex-row items-center justify-between gap-4">
          {/* Start Slot: Truthful Local Privacy Pill */}
          <button
            type="button"
            onClick={() => onNavigate('files')}
            className="orbit-ref-glass-pill min-h-[34px] px-3.5 rounded-full text-[12px] font-medium text-[var(--orbit-text-secondary)] inline-flex items-center gap-2 cursor-pointer orbit-focus-ring order-2 md:order-1"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)] shrink-0" />
            <span>{isRtl ? 'مساحة عمل محلية · خاصة' : 'Local-first · Private'}</span>
          </button>

          {/* Center Slot: Founder Credit flanked by subtle hairlines + Real Quick Links */}
          <div className="flex flex-col items-center gap-2 order-1 md:order-2 w-full md:w-auto max-w-md">
            <div className="flex items-center gap-3 w-full justify-center">
              <span aria-hidden="true" className="hidden sm:block h-px flex-1 min-w-[44px] bg-[var(--orbit-border-strong)]" />
              <span className="text-[12.5px] text-[var(--orbit-text-secondary)] whitespace-nowrap">
                {t.founderCredit}
              </span>
              <span aria-hidden="true" className="hidden sm:block h-px flex-1 min-w-[44px] bg-[var(--orbit-border-strong)]" />
            </div>
            <div className="flex items-center gap-4 text-[var(--orbit-text-muted)]">
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                aria-label={t.nav.assistant}
                title={t.nav.assistant}
                className="hover:text-[var(--orbit-text)] transition-colors cursor-pointer orbit-focus-ring rounded p-1"
              >
                <MessageSquare className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('research')}
                aria-label={t.nav.research}
                title={t.nav.research}
                className="hover:text-[var(--orbit-text)] transition-colors cursor-pointer orbit-focus-ring rounded p-1"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('workspace')}
                aria-label={t.nav.workspace}
                title={t.nav.workspace}
                className="hover:text-[var(--orbit-text)] transition-colors cursor-pointer orbit-focus-ring rounded p-1"
              >
                <FolderKanban className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('about')}
                aria-label={t.nav.about}
                title={t.nav.about}
                className="hover:text-[var(--orbit-text)] transition-colors cursor-pointer orbit-focus-ring rounded p-1"
              >
                <Info className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* End Slot: Exact Tagline (dir="ltr") + Spark */}
          <div
            dir="ltr"
            className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--orbit-text-secondary)] order-3 whitespace-nowrap"
          >
            <span>{t.tagline}</span>
            <OrbitSparkIcon size={13} className="text-[var(--orbit-accent-soft)]" />
          </div>
        </footer>
      </section>

      {/* ============================================================
          2. BELOW-THE-FOLD: REAL WORKSPACE ACTIVITY (ONLY WHEN PRESENT
             OR FIRST-RUN GUIDE — KEEPS HERO 100% CLEAN LIKE REFERENCE)
         ============================================================ */}
      {(hasWorkspaceActivity || !onboardingDismissed) && (
        <section className="border-t border-[var(--orbit-border)] bg-[var(--orbit-bg)]">
          <div className="max-w-5xl mx-auto px-4 sm:px-8 py-10 space-y-8">
            {hasWorkspaceActivity && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: t.home.recentChatsLabel, value: threads.length, target: 'assistant' as NavSection },
                  { label: t.home.openTasksLabel, value: openTasks.length, target: 'tasks' as NavSection },
                  { label: t.home.analyzedFilesLabel, value: files.length, target: 'files' as NavSection },
                  { label: t.home.savedBriefsLabel, value: briefs.length, target: 'research' as NavSection },
                ].map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => onNavigate(m.target)}
                    className="p-4 rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border)] hover:border-[var(--orbit-border-strong)] text-start transition-colors cursor-pointer orbit-focus-ring"
                  >
                    <div className="font-display text-2xl font-semibold tabular-nums text-[var(--orbit-text)]">
                      {m.value}
                    </div>
                    <div className="mt-1 text-xs text-[var(--orbit-text-muted)]">{m.label}</div>
                  </button>
                ))}
              </div>
            )}

            {hasWorkspaceActivity && (orderedThreads.length > 0 || openTasks.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                {orderedThreads.length > 0 && (
                  <div>
                    <div className="pb-2.5 border-b border-[var(--orbit-border-strong)] flex items-center justify-between">
                      <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)]">
                        {t.nav.recentThreads}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onNavigate('assistant')}
                        className="text-xs font-medium text-[var(--orbit-accent-soft)] hover:underline cursor-pointer"
                      >
                        {t.nav.assistant}
                      </button>
                    </div>
                    <div className="divide-y divide-[var(--orbit-border)]">
                      {orderedThreads.map((thread) => (
                        <button
                          key={thread.id}
                          type="button"
                          onClick={() => onOpenThread(thread.id)}
                          className="w-full py-3 flex items-center justify-between gap-3 text-start hover:text-[var(--orbit-accent-soft)] transition-colors cursor-pointer"
                        >
                          <span className="text-sm truncate flex items-center gap-1.5 text-[var(--orbit-text)]">
                            {thread.pinned && <Pin className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)] shrink-0" />}
                            <span className="truncate">{thread.title}</span>
                          </span>
                          <ArrowRight className={`w-3.5 h-3.5 text-[var(--orbit-text-muted)] shrink-0 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {openTasks.length > 0 && (
                  <div>
                    <div className="pb-2.5 border-b border-[var(--orbit-border-strong)] flex items-center justify-between">
                      <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)]">
                        {t.home.openTasksLabel}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onNavigate('tasks')}
                        className="text-xs font-medium text-[var(--orbit-accent-soft)] hover:underline cursor-pointer"
                      >
                        {t.nav.tasks}
                      </button>
                    </div>
                    <div className="divide-y divide-[var(--orbit-border)]">
                      {openTasks.slice(0, 4).map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => onNavigate('tasks')}
                          className="w-full py-3 flex items-center justify-between gap-3 text-start cursor-pointer"
                        >
                          <span className="text-sm truncate text-[var(--orbit-text)]">{task.title}</span>
                          <span className="text-xs font-mono tabular-nums text-[var(--orbit-text-muted)] shrink-0">
                            {task.dueDate}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!onboardingDismissed && (
              <div className="px-5 py-4 rounded-2xl orbit-accent-surface flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-[var(--orbit-text)]">
                    {t.onboarding.title}
                  </div>
                  <p className="text-xs text-[var(--orbit-text-secondary)]">
                    {t.onboarding.subtitle}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigate('about')}
                    className="min-h-[34px] px-3 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer orbit-focus-ring"
                  >
                    {t.onboarding.learnMore}
                  </button>
                  <button
                    type="button"
                    onClick={onDismissOnboarding}
                    aria-label={t.onboarding.dismiss}
                    className="min-h-[34px] min-w-[34px] rounded-xl text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] inline-flex items-center justify-center cursor-pointer orbit-focus-ring"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
