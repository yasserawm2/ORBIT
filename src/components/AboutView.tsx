import {
  ArrowRight,
  ArrowUpRight,
  CheckSquare,
  Download,
  FileText,
  Globe,
  MessageSquare,
  RotateCcw,
  Search,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import { Language, NavSection } from '../types/orbit';
import { OrbitLogo } from './OrbitLogo';

interface AboutViewProps {
  t: TranslationSchema;
  language: Language;
  onNavigate: (section: NavSection) => void;
  onReplayOnboarding: () => void;
  onExportBackup: () => void;
}

export function AboutView({
  t,
  language,
  onNavigate,
  onReplayOnboarding,
  onExportBackup,
}: AboutViewProps) {
  const isRtl = language === 'ar';

  const capabilities = [
    {
      id: 'assistant' as NavSection,
      icon: MessageSquare,
      title: t.home.modules.assistantTitle,
      desc: t.home.modules.assistantDesc,
    },
    {
      id: 'research' as NavSection,
      icon: Search,
      title: t.home.modules.researchTitle,
      desc: t.home.modules.researchDesc,
    },
    {
      id: 'files' as NavSection,
      icon: FileText,
      title: t.home.modules.filesTitle,
      desc: t.home.modules.filesDesc,
    },
    {
      id: 'tasks' as NavSection,
      icon: CheckSquare,
      title: t.home.modules.tasksTitle,
      desc: t.home.modules.tasksDesc,
    },
  ];

  const pillars = [
    {
      icon: Globe,
      title: t.about.bilingualHeading,
      body: t.about.bilingualBody,
    },
    {
      icon: ShieldCheck,
      title: t.about.privacyHeading,
      body: t.about.privacyBody,
    },
    {
      icon: Wifi,
      title: t.about.resilienceHeading,
      body: t.about.resilienceBody,
    },
  ];

  return (
    <div className="w-full min-w-0 animate-fade-up">
      {/* Phase 2 Architectural Hero Band */}
      <header className="orbit-studio-hero border-b border-[var(--orbit-border)]">
        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14 space-y-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <OrbitLogo size={32} />
            <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.05em] text-[var(--orbit-accent-soft)]">
              <span aria-hidden="true" className="w-5 h-[2px] rounded-full bg-[var(--orbit-accent)]" />
              {t.tagline}
            </span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-[-0.025em] text-[var(--orbit-text)] max-w-3xl">
            {t.about.title}
          </h1>
          <p className="text-[15px] sm:text-[16px] text-[var(--orbit-text-secondary)] max-w-2xl leading-relaxed">
            {t.about.subtitle}
          </p>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10 space-y-9">
        {/* Mission Highlight */}
        <section className="p-6 sm:p-7 rounded-2xl orbit-accent-surface space-y-2.5">
          <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--orbit-text)]">
            {t.about.missionHeading}
          </h2>
          <p className="text-[15px] leading-[1.78] text-[var(--orbit-text-secondary)]">
            {t.about.missionBody}
          </p>
          <p className="pt-1 text-xs text-[var(--orbit-text-muted)]">{t.about.freeNote}</p>
        </section>

        {/* Core Capabilities */}
        <section className="space-y-4">
          <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--orbit-text)]">
            {t.about.capabilitiesHeading}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {capabilities.map((cap) => {
              const Icon = cap.icon;
              return (
                <button
                  key={cap.id}
                  type="button"
                  onClick={() => onNavigate(cap.id)}
                  className="group text-start p-5 sm:p-6 rounded-2xl orbit-card-interactive cursor-pointer flex flex-col justify-between gap-4 orbit-focus-ring"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <span className="w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
                      </span>
                      <ArrowUpRight
                        className={`w-4 h-4 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-accent-soft)] shrink-0 ${
                          isRtl ? 'scale-x-[-1]' : ''
                        }`}
                      />
                    </div>
                    <h3 className="font-display text-base font-semibold text-[var(--orbit-text)]">
                      {cap.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[var(--orbit-text-secondary)]">
                      {cap.desc}
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--orbit-accent-soft)]">
                    <span>{t.home.openModule}</span>
                    <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Product Pillars */}
        <section className="rounded-2xl orbit-surface divide-y divide-[var(--orbit-border)] overflow-hidden">
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="p-5 sm:p-6 flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
                </div>
                <div className="min-w-0 space-y-1.5">
                  <h2 className="font-display text-base font-semibold text-[var(--orbit-text)]">
                    {pillar.title}
                  </h2>
                  <p className="text-sm leading-[1.7] text-[var(--orbit-text-secondary)]">
                    {pillar.body}
                  </p>
                </div>
              </div>
            );
          })}
        </section>

        {/* Quick Actions */}
        <section className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-4">
          <h2 className="font-display text-base font-semibold text-[var(--orbit-text)]">
            {t.about.quickActionsHeading}
          </h2>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('assistant')}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-primary text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer orbit-focus-ring"
            >
              <MessageSquare className="w-4 h-4" />
              <span>{t.about.openAssistant}</span>
            </button>

            <button
              type="button"
              onClick={onReplayOnboarding}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer orbit-focus-ring"
            >
              <RotateCcw className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
              <span>{t.about.replayOnboarding}</span>
            </button>

            <button
              type="button"
              onClick={onExportBackup}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer orbit-focus-ring"
            >
              <Download className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
              <span>{t.about.exportBackup}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer orbit-focus-ring"
            >
              <span>{t.about.openWorkspace}</span>
              <ArrowRight className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
            </button>
          </div>
        </section>

        <footer className="pt-4 pb-2 border-t border-[var(--orbit-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--orbit-text-muted)]">
          <span className="font-medium text-[var(--orbit-text-secondary)]">{t.founderCredit}</span>
          <span>ORBIT · {t.tagline}</span>
        </footer>
      </div>
    </div>
  );
}
