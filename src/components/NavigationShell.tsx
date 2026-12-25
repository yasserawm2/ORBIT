import React from 'react';
import {
  CheckSquare,
  FileText,
  FolderKanban,
  Globe,
  Home,
  Info,
  MessageSquare,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import { ChatThread, Language, NavSection } from '../types/orbit';
import { OrbitLogo } from './OrbitLogo';

interface NavigationShellProps {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  language: Language;
  onToggleLanguage: () => void;
  t: TranslationSchema;
  threads: ChatThread[];
  activeThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onNewChat: () => void;
  onDeleteThread: (threadId: string) => void;
  openTaskCount: number;
  children: React.ReactNode;
}

export function NavigationShell({
  activeSection,
  onNavigate,
  language,
  onToggleLanguage,
  t,
  threads,
  activeThreadId,
  onSelectThread,
  onNewChat,
  onDeleteThread,
  openTaskCount,
  children,
}: NavigationShellProps) {
  const sidebarNavItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'assistant', label: t.nav.assistant, icon: MessageSquare },
    { id: 'research', label: t.nav.research, icon: Search },
    { id: 'files', label: t.nav.files, icon: FileText },
    { id: 'tasks', label: t.nav.tasks, icon: CheckSquare, count: openTaskCount > 0 ? openTaskCount : undefined },
    { id: 'workspace', label: t.nav.workspace, icon: FolderKanban },
  ];

  // Bottom 5 thumb-zone destinations for iPhone and Android (Home accessible via logo tap)
  const mobileTabItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'assistant', label: t.nav.assistant, icon: MessageSquare },
    { id: 'research', label: t.nav.research, icon: Search },
    { id: 'files', label: t.nav.files, icon: FileText },
    { id: 'tasks', label: t.nav.tasks, icon: CheckSquare, count: openTaskCount > 0 ? openTaskCount : undefined },
    { id: 'workspace', label: t.nav.workspace, icon: FolderKanban },
  ];

  return (
    <div className="min-h-screen bg-[#070B17] text-[#F4F7FC] flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-[#4F46E5] focus:text-white focus:text-sm focus:font-medium"
      >
        {t.nav.skipToContent}
      </a>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[264px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-e border-[#94A3B8]/12 bg-[#090F20]">
        <div className="px-5 pt-5 pb-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] rounded-lg py-1"
            aria-label="ORBIT Home"
          >
            <OrbitLogo size={24} />
          </button>
        </div>

        <div className="px-4 pb-3">
          <button
            type="button"
            onClick={onNewChat}
            className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] hover:from-[#4338CA] hover:to-[#6D28D9] text-white text-sm font-medium flex items-center justify-center gap-2 transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t.nav.newChat}</span>
          </button>
        </div>

        <nav className="px-3 py-2 space-y-1" aria-label="Primary">
          {sidebarNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-medium flex items-center justify-between transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${
                  active
                    ? 'bg-[#172340] text-[#F4F7FC]'
                    : 'text-[#9BAAC4] hover:bg-[#111A30] hover:text-[#E2E8F0]'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-[#818CF8]' : 'text-[#7384A2]'}`} />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="text-xs font-mono tabular-nums text-[#9BAAC4]">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-4 pt-4 border-t border-[#94A3B8]/10 px-4 flex-1 min-h-0 flex flex-col">
          <div className="text-xs font-medium text-[#7384A2] px-1 mb-2">
            {t.nav.recentThreads}
          </div>
          <div className="flex-1 overflow-y-auto orbit-scrollbar space-y-1 pb-3">
            {threads.map((thread) => {
              const isSelected = activeSection === 'assistant' && activeThreadId === thread.id;
              return (
                <div
                  key={thread.id}
                  className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                    isSelected
                      ? 'bg-[#172340]/80 text-[#F4F7FC]'
                      : 'text-[#9BAAC4] hover:bg-[#111A30] hover:text-[#E2E8F0]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectThread(thread.id)}
                    className="flex-1 text-start text-[13px] truncate min-w-0 cursor-pointer focus-visible:outline-none"
                  >
                    {thread.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteThread(thread.id)}
                    className="opacity-80 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 p-1 text-[#7384A2] hover:text-[#F87171] transition-opacity shrink-0 cursor-pointer"
                    aria-label={t.assistant.deleteThread}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-t border-[#94A3B8]/12 space-y-2">
          <button
            type="button"
            onClick={() => onNavigate('about')}
            aria-current={activeSection === 'about' ? 'page' : undefined}
            className={`w-full min-h-[40px] px-3.5 py-2 rounded-xl text-sm flex items-center gap-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${
              activeSection === 'about'
                ? 'bg-[#172340] text-[#F4F7FC]'
                : 'text-[#9BAAC4] hover:bg-[#111A30] hover:text-[#E2E8F0]'
            }`}
          >
            <Info className={`w-4 h-4 shrink-0 ${activeSection === 'about' ? 'text-[#A78BFA]' : 'text-[#7384A2]'}`} />
            <span className="whitespace-nowrap">{t.nav.about}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLanguage}
            className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-[#94A3B8]/16 bg-[#0D1426] hover:bg-[#15203B] text-sm text-[#DCE4F4] flex items-center justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
          >
            <span className="flex items-center gap-2.5">
              <Globe className="w-4 h-4 text-[#60A5FA] shrink-0" />
              <span className="whitespace-nowrap">{t.nav.language}</span>
            </span>
            <span className="text-xs font-medium text-[#A78BFA] whitespace-nowrap">
              {language === 'en' ? 'العربية' : 'EN'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        {/* Compact Mobile Top Header (56px content + top safe-area inset) */}
        <header className="lg:hidden sticky top-0 z-30 pt-safe px-4 orbit-glass border-b border-[#94A3B8]/12">
          <div className="h-14 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="min-h-[44px] flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA] rounded-lg"
              aria-label="ORBIT Home"
            >
              <OrbitLogo size={22} />
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleLanguage}
                className="min-h-[44px] px-3 rounded-xl text-[13px] font-medium text-[#C6D1E6] hover:bg-[#111A30] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
                aria-label={t.nav.language}
              >
                <Globe className="w-4 h-4 text-[#60A5FA] shrink-0" />
                <span>{t.nav.toggleLangLabel}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full pb-[calc(62px+max(0.5rem,env(safe-area-inset-bottom,0px)))] lg:pb-0 focus:outline-none"
        >
          {children}
        </main>

        {/* Mobile Bottom Tab Bar (Thumb-Zone Ergonomics) */}
        <nav
          aria-label="Mobile Navigation"
          className="lg:hidden fixed bottom-0 start-0 end-0 z-40 orbit-glass border-t border-[#94A3B8]/14 pb-safe"
        >
          <div className="grid grid-cols-5 h-[62px]">
            {mobileTabItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#60A5FA] ${
                    active ? 'text-[#A78BFA]' : 'text-[#8696B4] hover:text-[#CBD5E1]'
                  }`}
                >
                  <span className="relative">
                    <Icon className="w-[20px] h-[20px]" />
                    {item.count !== undefined && (
                      <span className="absolute -top-1.5 -end-2.5 text-[10px] font-mono tabular-nums font-medium text-[#93C5FD]">
                        {item.count}
                      </span>
                    )}
                  </span>
                  <span className="text-[10.5px] font-medium whitespace-nowrap truncate max-w-full px-1">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
