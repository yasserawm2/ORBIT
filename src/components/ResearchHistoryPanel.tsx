import { useMemo, useState } from 'react';
import { Bookmark, Search, Trash2, X } from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import { ResearchBrief } from '../types/orbit';

interface ResearchHistoryPanelProps {
  t: TranslationSchema;
  briefs: ResearchBrief[];
  activeBriefId: string | null;
  onSelectBrief: (id: string) => void;
  onDeleteBrief: (id: string) => void;
  onClose?: () => void;
  hideHeader?: boolean;
}

export function ResearchHistoryPanel({
  t,
  briefs,
  activeBriefId,
  onSelectBrief,
  onDeleteBrief,
  onClose,
  hideHeader = false,
}: ResearchHistoryPanelProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [savedOnly, setSavedOnly] = useState(false);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return briefs.filter((brief) => {
      if (savedOnly && !brief.saved) return false;
      if (
        q &&
        !brief.query.toLowerCase().includes(q) &&
        !brief.summary.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [briefs, searchTerm, savedOnly]);

  return (
    <div
      className={`flex flex-col h-full min-h-0 ${
        hideHeader ? 'space-y-3' : 'rounded-2xl orbit-surface overflow-hidden'
      }`}
    >
      {!hideHeader && (
        <div className="px-4 py-3.5 border-b border-[var(--orbit-border)] flex items-center justify-between gap-2 shrink-0">
          <div className="text-xs font-semibold text-[var(--orbit-text)] flex items-center gap-2">
            <span>{t.research.recentBriefs}</span>
            <span className="font-mono tabular-nums text-[var(--orbit-text-muted)] font-normal">
              {briefs.length}
            </span>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] hover:bg-[var(--orbit-hover)] cursor-pointer orbit-focus-ring"
              aria-label={t.common.close}
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {briefs.length > 0 && (
        <div className={`${hideHeader ? '' : 'px-3.5 pt-3 pb-3 border-b border-[var(--orbit-border)]'} space-y-2.5 shrink-0`}>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--orbit-text-muted)] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.research.historySearchPlaceholder}
              className="w-full min-h-[38px] rounded-xl orbit-input ps-9 pe-8 text-xs"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute top-1/2 -translate-y-1/2 end-2.5 text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl orbit-segmented w-full">
            <button
              type="button"
              onClick={() => setSavedOnly(false)}
              className={`flex-1 min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer orbit-focus-ring ${
                !savedOnly
                  ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] shadow-[var(--orbit-shadow-sm)] border border-[var(--orbit-border)]'
                  : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] border border-transparent'
              }`}
            >
              {t.research.historyAll}
            </button>
            <button
              type="button"
              onClick={() => setSavedOnly(true)}
              className={`flex-1 min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer orbit-focus-ring ${
                savedOnly
                  ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] shadow-[var(--orbit-shadow-sm)] border border-[var(--orbit-border)]'
                  : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] border border-transparent'
              }`}
            >
              {t.research.historySaved}
            </button>
          </div>
        </div>
      )}

      <div
        className={`flex-1 overflow-y-auto orbit-scrollbar divide-y divide-[var(--orbit-border)] ${
          hideHeader ? 'rounded-xl border border-[var(--orbit-border)]' : ''
        }`}
      >
        {briefs.length === 0 ? (
          <div className="p-5 text-xs leading-relaxed text-[var(--orbit-text-muted)]">
            {t.research.emptySub}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-5 text-xs text-[var(--orbit-text-muted)]">
            {t.research.historyEmptyFilter}
          </div>
        ) : (
          filtered.map((brief) => {
            const selected = activeBriefId === brief.id;
            return (
              <div
                key={brief.id}
                className={`relative px-4 py-3.5 transition-colors flex items-start justify-between gap-2 ${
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
                <button
                  type="button"
                  onClick={() => {
                    onSelectBrief(brief.id);
                    onClose?.();
                  }}
                  className="flex-1 text-start min-w-0 cursor-pointer min-h-[40px] orbit-focus-ring rounded-md"
                >
                  <div className="text-[13.5px] font-medium text-[var(--orbit-text)] line-clamp-2 leading-snug">
                    {brief.query}
                  </div>
                  <div className="mt-1.5 text-[11.5px] text-[var(--orbit-text-muted)] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span>{t.research.scopes[brief.scope]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {brief.createdAt.split('T')[0]}
                    </span>
                    {brief.saved && (
                      <>
                        <span aria-hidden="true">·</span>
                        <Bookmark
                          className="w-3 h-3 text-[var(--orbit-accent-soft)] inline"
                          aria-label={t.research.savedBrief}
                        />
                      </>
                    )}
                    {brief.source === 'demo' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[var(--orbit-accent-soft)]">{t.research.demoBadge}</span>
                      </>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteBrief(brief.id)}
                  className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] hover:bg-[var(--orbit-hover)] shrink-0 cursor-pointer orbit-focus-ring"
                  aria-label={t.common.delete}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
