import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  CheckSquare,
  FileText,
  MessageSquare,
  Search,
  Send,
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
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [accentImgFailed, setAccentImgFailed] = useState(false);

  const openTasks = tasks.filter((item) => !item.completed);
  const isRtl = language === 'ar';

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
    accentClass: string;
  }> = [
    {
      id: 'assistant',
      title: t.home.modules.assistantTitle,
      meta: t.home.modules.assistantMeta,
      description: t.home.modules.assistantDesc,
      icon: MessageSquare,
      accentClass: 'text-[#818CF8]',
    },
    {
      id: 'research',
      title: t.home.modules.researchTitle,
      meta: t.home.modules.researchMeta,
      description: t.home.modules.researchDesc,
      icon: Search,
      accentClass: 'text-[#60A5FA]',
    },
    {
      id: 'files',
      title: t.home.modules.filesTitle,
      meta: t.home.modules.filesMeta,
      description: t.home.modules.filesDesc,
      icon: FileText,
      accentClass: 'text-[#A78BFA]',
    },
    {
      id: 'tasks',
      title: t.home.modules.tasksTitle,
      meta: t.home.modules.tasksMeta,
      description: t.home.modules.tasksDesc,
      icon: CheckSquare,
      accentClass: 'text-[#93C5FD]',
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
      {/* Hero Section with Bespoke Orbital Horizon Artwork */}
      <section className="relative overflow-hidden border-b border-[#94A3B8]/12">
        <div className="absolute inset-0 pointer-events-none">
          {!heroImgFailed ? (
            <img
              src="/src/assets/images/orbit_hero_backdrop_1798042123490.jpg"
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover object-center opacity-70"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#070B17] via-[#131C3A] to-[#21133E]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-[#070B17]/55 via-[#070B17]/72 to-[#070B17]" />
        </div>

        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 pt-12 pb-12 sm:pt-20 sm:pb-16 lg:pt-24 lg:pb-20">
          <div className="max-w-3xl">
            <h1
              className="font-display text-[clamp(2.15rem,5vw,3.75rem)] font-semibold leading-[1.12] tracking-[-0.02em] text-[#F8FAFC]"
              style={{ textWrap: 'balance' }}
            >
              {t.home.heroTitle}
            </h1>
            <p className="mt-4 text-[15px] sm:text-[17px] leading-[1.68] text-[#C6D1E6] max-w-2xl">
              {t.home.heroSubtitle}
            </p>
          </div>

          {/* Central Interactive AI Prompt Bar */}
          <form
            onSubmit={handleSubmit}
            className="mt-8 sm:mt-10 max-w-2xl rounded-2xl bg-[#0D1426]/92 backdrop-blur-md border border-[#94A3B8]/22 focus-within:border-[#6366F1]/70 focus-within:ring-2 focus-within:ring-[#6366F1]/25 transition-all p-2 flex items-center gap-2"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={t.home.promptPlaceholder}
              className="flex-1 min-w-0 bg-transparent px-3 py-3 text-[15px] text-[#F4F7FC] placeholder:text-[#7E8FAD] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 sm:px-5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] hover:from-[#4338CA] hover:to-[#6D28D9] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
            >
              <span className="hidden sm:inline">{t.home.sendPrompt}</span>
              <Send className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
            </button>
          </form>

          {/* Quick Prompt Starters */}
          <div className="mt-5 flex flex-wrap gap-2 max-w-2xl">
            {t.home.quickPrompts.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onLaunchPrompt(item)}
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-[#10182E]/82 hover:bg-[#192646] border border-[#94A3B8]/14 text-[13px] text-[#C6D1E6] hover:text-[#F8FAFC] transition-colors cursor-pointer text-start"
              >
                {item}
              </button>
            ))}
          </div>

          <p className="mt-6 text-xs text-[#8696B4]">{t.home.demoNote}</p>
        </div>
      </section>

      {/* Main Content Container */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14 space-y-12 sm:space-y-14">
        {/* Dismissible First-Run Onboarding Guide */}
        {!onboardingDismissed && (
          <section
            aria-label={t.onboarding.title}
            className="p-5 sm:p-6 rounded-2xl bg-[#101933] border border-[#6366F1]/30 space-y-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F4F7FC]">
                  {t.onboarding.title}
                </h2>
                <p className="mt-1 text-sm text-[#9BAAC4]">{t.onboarding.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={onDismissOnboarding}
                className="min-h-[38px] px-3 rounded-xl text-xs font-medium text-[#9BAAC4] hover:text-[#F4F7FC] hover:bg-[#192646] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                aria-label={t.onboarding.dismiss}
              >
                <X className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.onboarding.dismiss}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {t.onboarding.points.map((pt, idx) => (
                <div key={pt.title} className="space-y-1">
                  <div className="text-xs font-mono tabular-nums text-[#818CF8]">
                    0{idx + 1}
                  </div>
                  <div className="text-sm font-semibold text-[#F4F7FC]">{pt.title}</div>
                  <p className="text-xs sm:text-[13px] leading-relaxed text-[#9BAAC4]">
                    {pt.desc}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="min-h-[40px] px-4 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] hover:from-[#4338CA] hover:to-[#6D28D9] text-white text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                {t.onboarding.startChat}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('research')}
                className="min-h-[40px] px-4 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs font-medium text-[#DCE4F4] whitespace-nowrap cursor-pointer"
              >
                {t.onboarding.startResearch}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('files')}
                className="min-h-[40px] px-4 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs font-medium text-[#DCE4F4] whitespace-nowrap cursor-pointer"
              >
                {t.onboarding.tryFiles}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('about')}
                className="min-h-[40px] px-3 text-xs font-medium text-[#93C5FD] hover:text-[#BFDBFE] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <span>{t.onboarding.learnMore}</span>
                <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
              </button>
            </div>
          </section>
        )}

        {/* Core Modules Matrix */}
        <section>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
            <div>
              <h2 className="font-display text-2xl sm:text-[26px] font-semibold tracking-tight text-[#F4F7FC]">
                {t.home.modulesHeading}
              </h2>
              <p className="mt-1 text-sm text-[#8696B4]">{t.home.modulesSub}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {modules.map((mod) => {
              const Icon = mod.icon;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onNavigate(mod.id)}
                  className="group text-start p-6 rounded-2xl orbit-surface hover:bg-[#121B33] hover:border-[#6366F1]/40 transition-all duration-150 flex flex-col justify-between min-h-[168px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <Icon className={`w-5 h-5 ${mod.accentClass} shrink-0 mt-0.5`} />
                      <ArrowUpRight
                        className={`w-4 h-4 text-[#7384A2] group-hover:text-[#F4F7FC] transition-colors shrink-0 ${
                          isRtl ? 'scale-x-[-1]' : ''
                        }`}
                      />
                    </div>
                    <h3 className="mt-4 font-display text-lg font-semibold text-[#F4F7FC]">
                      {mod.title}
                    </h3>
                    <p className="mt-1 text-xs text-[#8696B4]">{mod.meta}</p>
                    <p className="mt-3 text-sm leading-[1.6] text-[#B8C5DC]">
                      {mod.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Workspace Snapshot (2-column balanced split) */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between p-6 rounded-2xl orbit-surface">
            <div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#F4F7FC]">
                    {t.home.snapshotHeading}
                  </h2>
                  <p className="mt-1 text-xs text-[#8696B4]">{t.home.snapshotSub}</p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="text-xs font-medium text-[#93C5FD] hover:text-[#BFDBFE] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t.home.viewWorkspace}</span>
                  <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                </button>
              </div>

              {/* Clean Tabular Metrics Row */}
              <div className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-4 pb-6 border-b border-[#94A3B8]/12">
                {metrics.map((m) => (
                  <button
                    key={m.label}
                    type="button"
                    onClick={() => onNavigate(m.target)}
                    className="text-start group cursor-pointer focus-visible:outline-none"
                  >
                    <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[#F4F7FC] group-hover:text-[#A78BFA] transition-colors">
                      {m.value}
                    </div>
                    <div className="mt-1 text-xs text-[#8696B4]">{m.label}</div>
                  </button>
                ))}
              </div>

              {/* Recent Threads & Open Tasks List */}
              <div className="mt-5 divide-y divide-[#94A3B8]/10">
                {threads.slice(0, 2).map((thread) => (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => onOpenThread(thread.id)}
                    className="w-full py-3 flex items-center justify-between gap-4 text-start hover:text-white transition-colors cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#E2E8F0] group-hover:text-white truncate">
                        {thread.title}
                      </div>
                      <div className="text-xs text-[#8696B4] mt-0.5">
                        {t.home.continueReading} ·{' '}
                        <span className="tabular-nums">{thread.messages.length}</span>
                      </div>
                    </div>
                    <ArrowRight
                      className={`w-4 h-4 text-[#7384A2] group-hover:text-[#A78BFA] shrink-0 ${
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
                    className="w-full py-3 flex items-center justify-between gap-4 text-start hover:text-white transition-colors cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#E2E8F0] group-hover:text-white truncate">
                        {task.title}
                      </div>
                      <div className="text-xs text-[#8696B4] mt-0.5">
                        {t.tasks.priorities[task.priority]} · {t.home.dueLabel}{' '}
                        <span className="font-mono tabular-nums">{task.dueDate}</span>
                      </div>
                    </div>
                    <ArrowRight
                      className={`w-4 h-4 text-[#7384A2] group-hover:text-[#60A5FA] shrink-0 ${
                        isRtl ? 'scale-x-[-1]' : ''
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 relative rounded-2xl overflow-hidden border border-[#94A3B8]/14 min-h-[240px] flex flex-col justify-end">
            {!accentImgFailed ? (
              <img
                src="/src/assets/images/orbit_workspace_accent_1798042121615.jpg"
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setAccentImgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-[#0F172A] via-[#172145] to-[#231347]" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#070B17]/95 via-[#070B17]/45 to-transparent" />
            <div className="relative p-6">
              <div className="text-xs font-medium text-[#A78BFA]">
                {t.nav.files} · {files.length}
              </div>
              <h3 className="mt-1.5 font-display text-lg font-semibold text-[#F4F7FC]">
                {t.home.modules.filesTitle}
              </h3>
              <p className="mt-1.5 text-sm text-[#C6D1E6] leading-relaxed">
                {t.home.modules.filesDesc}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('files')}
                className="mt-4 min-h-[40px] px-4 py-2 rounded-xl bg-[#F4F7FC]/10 hover:bg-[#F4F7FC]/16 border border-[#F4F7FC]/20 text-sm font-medium text-[#F4F7FC] inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span>{t.home.openModule}</span>
                <ArrowRight className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
              </button>
            </div>
          </div>
        </section>

        {/* Quiet Product Footer */}
        <footer className="pt-6 border-t border-[#94A3B8]/10 flex flex-wrap items-center justify-between gap-3 text-xs text-[#8696B4]">
          <span>{t.about.freeNote}</span>
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="min-h-[36px] text-[#93C5FD] hover:text-[#BFDBFE] inline-flex items-center gap-1 font-medium cursor-pointer"
          >
            <span>{t.about.footerLink}</span>
            <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
          </button>
        </footer>
      </div>
    </div>
  );
}
