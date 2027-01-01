import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  FileText,
  FolderKanban,
  Globe,
  Home,
  Info,
  MessageSquare,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import { ChatThread, Language, NavSection } from '../types/orbit';
import { OrbitDialog } from './OrbitDialog';
import { OrbitStarMark } from './OrbitHeroEmblem';
import { OrbitLogo } from './OrbitLogo';

const SIDEBAR_STORAGE_KEY = 'orbit_sidebar_collapsed_v1';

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
  onTogglePinThread?: (threadId: string) => void;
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
  onTogglePinThread,
  openTaskCount,
  children,
}: NavigationShellProps) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [pendingDeleteThreadId, setPendingDeleteThreadId] = useState<string | null>(null);
  const [showMobileMore, setShowMobileMore] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(isCollapsed));
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [isCollapsed]);

  const isRtl = language === 'ar';

  const primaryNavItems: Array<{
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
  ];

  const workspaceItem = { id: 'workspace' as NavSection, label: t.nav.workspace, icon: FolderKanban };

  // Primary 4 mobile thumb-zone destinations + More sheet (Files, Workspace, About, New Chat)
  const mobileTabItems: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'home', label: t.nav.home, icon: Home },
    { id: 'assistant', label: t.nav.assistant, icon: MessageSquare },
    { id: 'research', label: t.nav.research, icon: Search },
    { id: 'tasks', label: t.nav.tasks, icon: CheckSquare, count: openTaskCount > 0 ? openTaskCount : undefined },
  ];

  const isMoreActive =
    activeSection === 'files' || activeSection === 'workspace' || activeSection === 'about';

  const CollapseIcon = isCollapsed ? PanelLeftOpen : PanelLeftClose;
  const collapseLabel = isCollapsed ? t.nav.expandSidebar : t.nav.collapseSidebar;

  const pinnedThreads = threads.filter((thread) => thread.pinned);
  const regularThreads = threads.filter((thread) => !thread.pinned);
  const orderedThreads = [...pinnedThreads, ...regularThreads];

  const isHomeRail = activeSection === 'home';

  return (
    <div className="min-h-screen bg-[var(--orbit-bg)] text-[var(--orbit-text)] flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-xl orbit-btn-primary focus:text-sm focus:font-medium"
      >
        {t.nav.skipToContent}
      </a>

      {/* Desktop Sleek Icon + Label Rail (Homepage Reference Composition) */}
      {isHomeRail && (
        <aside
          className="hidden lg:flex lg:flex-col lg:items-center lg:justify-center lg:shrink-0 lg:sticky lg:top-0 lg:h-screen lg:w-[82px] border-e border-[var(--orbit-border)] bg-[var(--orbit-sidebar)]/85 backdrop-blur-xl z-20 px-2"
          aria-label={t.nav.primaryNavAria}
        >
          <nav className="flex flex-col items-center gap-2 w-full">
            {[
              { id: 'home' as NavSection, label: t.nav.home, icon: Home },
              {
                id: 'assistant' as NavSection,
                label: language === 'ar' ? 'المساعد' : 'Chat',
                icon: MessageSquare,
              },
              { id: 'research' as NavSection, label: t.nav.research, icon: Search },
              { id: 'files' as NavSection, label: t.nav.files, icon: FileText },
              {
                id: 'tasks' as NavSection,
                label: t.nav.tasks,
                icon: CheckSquare,
                count: openTaskCount > 0 ? openTaskCount : undefined,
              },
            ].map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  title={item.label}
                  className={`relative w-full min-h-[60px] rounded-2xl flex flex-col items-center justify-center gap-1 transition-all duration-150 cursor-pointer orbit-focus-ring px-1 ${
                    active
                      ? 'orbit-ref-rail-active'
                      : 'text-[var(--orbit-text-secondary)] hover:bg-[var(--orbit-hover)] hover:text-[var(--orbit-text)]'
                  }`}
                >
                  <span className="relative">
                    <Icon className="w-[20px] h-[20px]" />
                    {item.count !== undefined && (
                      <span className="absolute -top-1.5 -end-2 text-[9.5px] font-mono tabular-nums font-semibold text-[var(--orbit-accent-soft)]">
                        {item.count}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-medium leading-none truncate max-w-full">
                    {item.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowMobileMore(true)}
              aria-current={isMoreActive ? 'page' : undefined}
              title={t.nav.moreLabel}
              className={`w-full min-h-[60px] rounded-2xl flex flex-col items-center justify-center gap-1 transition-colors duration-150 cursor-pointer orbit-focus-ring px-1 ${
                isMoreActive
                  ? 'bg-[var(--orbit-accent-tint)] text-[var(--orbit-accent-soft)]'
                  : 'text-[var(--orbit-text-secondary)] hover:bg-[var(--orbit-hover)] hover:text-[var(--orbit-text)]'
              }`}
            >
              <MoreHorizontal className="w-[20px] h-[20px]" />
              <span className="text-[11px] font-medium leading-none truncate max-w-full">
                {t.nav.moreLabel}
              </span>
            </button>
          </nav>
        </aside>
      )}

      {/* Desktop Architectural Sidebar Rail (All Inner Workspace Sections) */}
      <aside
        className={`${
          isHomeRail ? 'hidden' : 'hidden lg:flex'
        } lg:flex-col lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-e border-[var(--orbit-border)] bg-[var(--orbit-sidebar)] transition-[width] duration-200 ease-out ${
          isCollapsed ? 'lg:w-[76px]' : 'lg:w-[272px]'
        }`}
      >
        {/* Brand Row */}
        <div
          className={`h-16 shrink-0 flex items-center border-b border-[var(--orbit-border)] ${
            isCollapsed ? 'px-2 justify-center relative' : 'px-4 justify-between gap-2'
          }`}
        >
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="orbit-focus-ring rounded-lg p-1 cursor-pointer shrink-0"
            aria-label={t.nav.homeAria}
            title="ORBIT"
          >
            <OrbitLogo size={24} showWordmark={!isCollapsed} />
          </button>

          {!isCollapsed && (
            <button
              type="button"
              onClick={() => setIsCollapsed(true)}
              aria-label={collapseLabel}
              aria-expanded={true}
              title={collapseLabel}
              className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] transition-colors cursor-pointer orbit-focus-ring shrink-0"
            >
              <CollapseIcon className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
            </button>
          )}
        </div>

        {/* Collapsed expand control */}
        {isCollapsed && (
          <div className="px-3 pt-3 flex justify-center">
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              aria-label={collapseLabel}
              aria-expanded={false}
              title={collapseLabel}
              className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] transition-colors cursor-pointer orbit-focus-ring"
            >
              <CollapseIcon className={`w-4 h-4 ${isRtl ? 'scale-x-[-1]' : ''}`} />
            </button>
          </div>
        )}

        {/* Primary Action */}
        <div className={isCollapsed ? 'px-3 pt-2.5 pb-3' : 'px-3.5 pt-3.5 pb-3'}>
          <button
            type="button"
            onClick={onNewChat}
            title={isCollapsed ? t.nav.newChat : undefined}
            aria-label={t.nav.newChat}
            className={`w-full min-h-[40px] rounded-xl orbit-btn-primary text-[13.5px] font-medium flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring ${
              isCollapsed ? 'px-0' : 'px-3.5'
            }`}
          >
            <Plus className="w-4 h-4 shrink-0" />
            {!isCollapsed && <span>{t.nav.newChat}</span>}
          </button>
        </div>

        {/* Primary Navigation */}
        <nav className="px-3 space-y-0.5" aria-label={t.nav.primaryNavAria}>
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                aria-label={isCollapsed ? item.label : undefined}
                title={isCollapsed ? item.label : undefined}
                className={`relative w-full min-h-[38px] rounded-xl text-[13.5px] font-medium flex items-center transition-colors duration-150 cursor-pointer orbit-focus-ring ${
                  isCollapsed ? 'justify-center px-0' : 'justify-between px-3'
                } ${
                  active
                    ? 'bg-[var(--orbit-accent-tint)] text-[var(--orbit-text)]'
                    : 'text-[var(--orbit-text-secondary)] hover:bg-[var(--orbit-hover)] hover:text-[var(--orbit-text)]'
                }`}
              >
                {active && !isCollapsed && (
                  <span
                    aria-hidden="true"
                    className="absolute start-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full bg-[var(--orbit-accent)]"
                  />
                )}
                <span className={`flex items-center min-w-0 ${isCollapsed ? 'justify-center' : 'gap-2.5'}`}>
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 ${
                      active ? 'text-[var(--orbit-accent-soft)]' : 'text-[var(--orbit-text-muted)]'
                    }`}
                  />
                  {!isCollapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
                </span>
                {!isCollapsed && item.count !== undefined && (
                  <span className="text-[11.5px] font-mono tabular-nums font-medium text-[var(--orbit-accent-soft)]">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}

          <div className="pt-2 mt-2 border-t border-[var(--orbit-border)]">
            {(() => {
              const Icon = workspaceItem.icon;
              const active = activeSection === workspaceItem.id;
              return (
                <button
                  type="button"
                  onClick={() => onNavigate(workspaceItem.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={isCollapsed ? workspaceItem.label : undefined}
                  title={isCollapsed ? workspaceItem.label : undefined}
                  className={`relative w-full min-h-[38px] rounded-xl text-[13.5px] font-medium flex items-center transition-colors duration-150 cursor-pointer orbit-focus-ring ${
                    isCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
                  } ${
                    active
                      ? 'bg-[var(--orbit-accent-tint)] text-[var(--orbit-text)]'
                      : 'text-[var(--orbit-text-secondary)] hover:bg-[var(--orbit-hover)] hover:text-[var(--orbit-text)]'
                  }`}
                >
                  {active && !isCollapsed && (
                    <span
                      aria-hidden="true"
                      className="absolute start-0 top-1/2 -translate-y-1/2 w-[3px] h-5 rounded-full bg-[var(--orbit-accent)]"
                    />
                  )}
                  <Icon
                    className={`w-[17px] h-[17px] shrink-0 ${
                      active ? 'text-[var(--orbit-accent-soft)]' : 'text-[var(--orbit-text-muted)]'
                    }`}
                  />
                  {!isCollapsed && <span className="truncate whitespace-nowrap">{workspaceItem.label}</span>}
                </button>
              );
            })()}
          </div>
        </nav>

        {/* Recent Threads Rail */}
        {!isCollapsed ? (
          <div className="mt-4 pt-3.5 border-t border-[var(--orbit-border)] px-3.5 flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between px-1.5 mb-2">
              <span className="text-[11.5px] font-semibold tracking-[0.02em] text-[var(--orbit-text-muted)]">
                {t.nav.recentThreads}
              </span>
              {threads.length > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-[var(--orbit-text-muted)]">
                  {threads.length}
                </span>
              )}
            </div>
            <div className="flex-1 overflow-y-auto orbit-scrollbar space-y-0.5 pb-3">
              {orderedThreads.length === 0 ? (
                <p className="px-1.5 py-2 text-xs text-[var(--orbit-text-muted)] leading-relaxed">
                  {t.home.noRecentChats}
                </p>
              ) : (
                orderedThreads.map((thread) => {
                  const isSelected = activeSection === 'assistant' && activeThreadId === thread.id;
                  return (
                    <div
                      key={thread.id}
                      className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 transition-colors ${
                        isSelected
                          ? 'bg-[var(--orbit-elevated)] text-[var(--orbit-text)]'
                          : 'text-[var(--orbit-text-secondary)] hover:bg-[var(--orbit-hover)] hover:text-[var(--orbit-text)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectThread(thread.id)}
                        className="flex-1 text-start text-[12.5px] truncate min-w-0 cursor-pointer focus-visible:outline-none flex items-center gap-1.5 py-0.5"
                      >
                        {thread.pinned && (
                          <Pin className="w-3 h-3 text-[var(--orbit-accent-soft)] shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">{thread.title}</span>
                      </button>
                      <div className="flex items-center shrink-0">
                        {onTogglePinThread && (
                          <button
                            type="button"
                            onClick={() => onTogglePinThread(thread.id)}
                            className={`p-1 transition-opacity cursor-pointer orbit-focus-ring rounded-md ${
                              thread.pinned
                                ? 'text-[var(--orbit-accent-soft)] opacity-90'
                                : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)]'
                            }`}
                            aria-label={thread.pinned ? t.assistant.unpinThread : t.assistant.pinThread}
                            title={thread.pinned ? t.assistant.unpinThread : t.assistant.pinThread}
                          >
                            <Pin className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPendingDeleteThreadId(thread.id)}
                          className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 p-1 text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] transition-opacity shrink-0 cursor-pointer orbit-focus-ring rounded-md"
                          aria-label={t.assistant.deleteThread}
                          title={t.assistant.deleteThread}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1" aria-hidden="true" />
        )}

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-[var(--orbit-border)] space-y-1.5 bg-[var(--orbit-sidebar)]">
          <button
            type="button"
            onClick={() => onNavigate('about')}
            aria-current={activeSection === 'about' ? 'page' : undefined}
            aria-label={isCollapsed ? t.nav.about : undefined}
            title={isCollapsed ? t.nav.about : undefined}
            className={`w-full min-h-[36px] rounded-xl text-[13px] font-medium flex items-center transition-colors cursor-pointer orbit-focus-ring ${
              isCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
            } ${
              activeSection === 'about'
                ? 'bg-[var(--orbit-accent-tint)] text-[var(--orbit-text)]'
                : 'text-[var(--orbit-text-secondary)] hover:bg-[var(--orbit-hover)] hover:text-[var(--orbit-text)]'
            }`}
          >
            <Info
              className={`w-4 h-4 shrink-0 ${
                activeSection === 'about' ? 'text-[var(--orbit-accent-soft)]' : 'text-[var(--orbit-text-muted)]'
              }`}
            />
            {!isCollapsed && <span className="whitespace-nowrap truncate">{t.nav.about}</span>}
          </button>

          <button
            type="button"
            onClick={onToggleLanguage}
            aria-label={t.nav.language}
            title={isCollapsed ? `${t.nav.language}: ${language === 'en' ? 'العربية' : 'EN'}` : undefined}
            className={`w-full min-h-[38px] rounded-xl orbit-btn-secondary text-[13px] font-medium flex items-center cursor-pointer orbit-focus-ring ${
              isCollapsed ? 'justify-center px-0' : 'justify-between px-3'
            }`}
          >
            <span className={`flex items-center ${isCollapsed ? 'justify-center' : 'gap-2'}`}>
              <Globe className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />
              {!isCollapsed && <span className="whitespace-nowrap">{t.nav.language}</span>}
            </span>
            {!isCollapsed && (
              <span className="text-[11.5px] font-semibold text-[var(--orbit-accent-soft)] whitespace-nowrap">
                {language === 'en' ? 'العربية' : 'EN'}
              </span>
            )}
          </button>

          {!isCollapsed && (
            <p className="pt-1 px-1.5 text-[11px] leading-snug text-[var(--orbit-text-muted)]">
              {t.founderCredit}
            </p>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen lg:min-h-0">
        {/* Compact Mobile Top Header (48px + top safe-area inset) */}
        <header className="lg:hidden sticky top-0 z-30 pt-safe px-4 orbit-glass border-b border-[var(--orbit-border)]">
          <div className="h-12 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="min-h-[44px] flex items-center orbit-focus-ring rounded-lg"
              aria-label={t.nav.homeAria}
            >
              {isHomeRail ? (
                <span className="inline-flex items-center gap-2 select-none">
                  <OrbitStarMark size={25} />
                  <span className="font-display text-[15px] font-semibold tracking-[0.22em] text-[var(--orbit-text)] uppercase">
                    ORBIT
                  </span>
                </span>
              ) : (
                <OrbitLogo size={21} />
              )}
            </button>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleLanguage}
                className="min-h-[44px] px-3 rounded-xl text-[13px] font-medium text-[var(--orbit-text-secondary)] hover:bg-[var(--orbit-hover)] flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
                aria-label={t.nav.language}
              >
                <Globe className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />
                <span>{t.nav.toggleLangLabel}</span>
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full flex flex-col pb-[calc(58px+max(0.5rem,env(safe-area-inset-bottom,0px)))] lg:pb-0 focus:outline-none"
        >
          {children}
        </main>

        {/* Mobile Bottom Tab Bar (Compact <15% total sticky height) */}
        <nav
          aria-label={t.nav.mobileNavAria}
          className="lg:hidden fixed bottom-0 start-0 end-0 z-40 orbit-glass border-t border-[var(--orbit-border)] pb-safe"
        >
          <div className="grid grid-cols-5 h-[56px]">
            {mobileTabItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--orbit-accent-ring)] ${
                    active
                      ? 'text-[var(--orbit-accent-soft)]'
                      : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)]'
                  }`}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0 w-7 h-[2px] rounded-full bg-[var(--orbit-accent)]"
                    />
                  )}
                  <span className="relative">
                    <Icon className="w-[19px] h-[19px]" />
                    {item.count !== undefined && (
                      <span className="absolute -top-1.5 -end-2.5 text-[10px] font-mono tabular-nums font-medium text-[var(--orbit-accent-soft)]">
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

            <button
              type="button"
              onClick={() => setShowMobileMore(true)}
              aria-current={isMoreActive ? 'page' : undefined}
              className={`relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--orbit-accent-ring)] ${
                isMoreActive
                  ? 'text-[var(--orbit-accent-soft)]'
                  : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)]'
              }`}
            >
              {isMoreActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 w-7 h-[2px] rounded-full bg-[var(--orbit-accent)]"
                />
              )}
              <MoreHorizontal className="w-[19px] h-[19px]" />
              <span className="text-[10.5px] font-medium whitespace-nowrap truncate max-w-full px-1">
                {t.nav.moreLabel}
              </span>
            </button>
          </div>
        </nav>
      </div>

      {/* Mobile More Navigation Sheet */}
      <OrbitDialog
        open={showMobileMore}
        onClose={() => setShowMobileMore(false)}
        title={t.nav.moreLabel}
        closeLabel={t.common.close}
        variant="sheet"
      >
        <div className="space-y-1.5 pb-1">
          {[
            { id: 'files' as NavSection, label: t.nav.files, icon: FileText },
            { id: 'workspace' as NavSection, label: t.nav.workspace, icon: FolderKanban },
            { id: 'about' as NavSection, label: t.nav.about, icon: Info },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setShowMobileMore(false);
                }}
                aria-current={active ? 'page' : undefined}
                className={`w-full min-h-[48px] px-4 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors cursor-pointer orbit-focus-ring ${
                  active
                    ? 'bg-[var(--orbit-accent-tint)] text-[var(--orbit-text)]'
                    : 'bg-[var(--orbit-bg)] border border-[var(--orbit-border)] text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)]'
                }`}
              >
                <Icon className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              onNewChat();
              setShowMobileMore(false);
            }}
            className="w-full min-h-[48px] px-4 rounded-xl orbit-btn-primary text-sm font-medium flex items-center justify-center gap-2 cursor-pointer orbit-focus-ring mt-2"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{t.nav.newChat}</span>
          </button>

          <p className="pt-2 text-center text-[11px] text-[var(--orbit-text-muted)]">
            {t.founderCredit}
          </p>
        </div>
      </OrbitDialog>

      {/* Delete Conversation Confirmation Dialog */}
      <OrbitDialog
        open={Boolean(pendingDeleteThreadId)}
        onClose={() => setPendingDeleteThreadId(null)}
        title={t.assistant.deleteThreadConfirmTitle}
        description={t.assistant.deleteThreadConfirmBody}
        closeLabel={t.common.close}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingDeleteThreadId(null)}
              className="min-h-[42px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={() => {
                if (pendingDeleteThreadId) onDeleteThread(pendingDeleteThreadId);
                setPendingDeleteThreadId(null);
              }}
              className="min-h-[42px] px-4 rounded-xl orbit-btn-danger text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.common.delete}
            </button>
          </>
        }
      />
    </div>
  );
}
