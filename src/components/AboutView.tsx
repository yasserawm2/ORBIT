import {
  ArrowRight,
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
      accent: 'text-[#818CF8]',
      title: t.home.modules.assistantTitle,
      desc: t.home.modules.assistantDesc,
    },
    {
      id: 'research' as NavSection,
      icon: Search,
      accent: 'text-[#60A5FA]',
      title: t.home.modules.researchTitle,
      desc: t.home.modules.researchDesc,
    },
    {
      id: 'files' as NavSection,
      icon: FileText,
      accent: 'text-[#A78BFA]',
      title: t.home.modules.filesTitle,
      desc: t.home.modules.filesDesc,
    },
    {
      id: 'tasks' as NavSection,
      icon: CheckSquare,
      accent: 'text-[#93C5FD]',
      title: t.home.modules.tasksTitle,
      desc: t.home.modules.tasksDesc,
    },
  ];

  const pillars = [
    {
      icon: Globe,
      accent: 'text-[#60A5FA]',
      title: t.about.bilingualHeading,
      body: t.about.bilingualBody,
    },
    {
      icon: ShieldCheck,
      accent: 'text-[#A78BFA]',
      title: t.about.privacyHeading,
      body: t.about.privacyBody,
    },
    {
      icon: Wifi,
      accent: 'text-[#93C5FD]',
      title: t.about.resilienceHeading,
      body: t.about.resilienceBody,
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 animate-fade-up space-y-8">
      {/* Header */}
      <header className="pb-6 border-b border-[#94A3B8]/12 space-y-3">
        <OrbitLogo size={30} />
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F7FC] pt-1">
          {t.about.title}
        </h1>
        <p className="text-sm sm:text-[15px] text-[#9BAAC4] max-w-2xl leading-relaxed">
          {t.about.subtitle}
        </p>
      </header>

      {/* Mission */}
      <section className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-2.5">
        <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F4F7FC]">
          {t.about.missionHeading}
        </h2>
        <p className="text-[15px] leading-[1.75] text-[#C6D1E6]">
          {t.about.missionBody}
        </p>
        <p className="pt-1 text-xs text-[#8696B4]">{t.about.freeNote}</p>
      </section>

      {/* Core Capabilities */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#F4F7FC]">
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
                className="group text-start p-5 rounded-2xl orbit-surface hover:bg-[#121B33] hover:border-[#6366F1]/40 transition-colors cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <Icon className={`w-5 h-5 ${cap.accent}`} />
                  <h3 className="font-display text-base font-semibold text-[#F4F7FC]">
                    {cap.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[#9BAAC4]">
                    {cap.desc}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#93C5FD] group-hover:text-[#BFDBFE]">
                  <span>{t.home.openModule}</span>
                  <ArrowRight className={`w-3.5 h-3.5 ${isRtl ? 'scale-x-[-1]' : ''}`} />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Product Pillars */}
      <section className="space-y-3">
        {pillars.map((pillar) => {
          const Icon = pillar.icon;
          return (
            <div
              key={pillar.title}
              className="p-5 sm:p-6 rounded-2xl orbit-surface flex items-start gap-4"
            >
              <div className="w-10 h-10 rounded-xl bg-[#121B33] flex items-center justify-center shrink-0">
                <Icon className={`w-5 h-5 ${pillar.accent}`} />
              </div>
              <div className="min-w-0 space-y-1.5">
                <h2 className="font-display text-base font-semibold text-[#F4F7FC]">
                  {pillar.title}
                </h2>
                <p className="text-sm leading-[1.7] text-[#C6D1E6]">
                  {pillar.body}
                </p>
              </div>
            </div>
          );
        })}
      </section>

      {/* Quick Actions */}
      <section className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-4">
        <h2 className="font-display text-base font-semibold text-[#F4F7FC]">
          {t.about.quickActionsHeading}
        </h2>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] hover:from-[#4338CA] hover:to-[#6D28D9] text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>{t.about.openAssistant}</span>
          </button>

          <button
            type="button"
            onClick={onReplayOnboarding}
            className="min-h-[42px] px-4 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs sm:text-sm font-medium text-[#DCE4F4] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 text-[#A78BFA]" />
            <span>{t.about.replayOnboarding}</span>
          </button>

          <button
            type="button"
            onClick={onExportBackup}
            className="min-h-[42px] px-4 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs sm:text-sm font-medium text-[#DCE4F4] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#60A5FA]" />
            <span>{t.about.exportBackup}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className="min-h-[42px] px-4 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs sm:text-sm font-medium text-[#DCE4F4] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <span>{t.about.openWorkspace}</span>
            <ArrowRight className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
          </button>
        </div>
      </section>
    </div>
  );
}
