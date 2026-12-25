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
}

export function ResearchHistoryPanel({
  t,
  briefs,
  activeBriefId,
  onSelectBrief,
  onDeleteBrief,
  onClose,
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
    <div className="flex flex-col h-full min-h-0 space-y-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="text-xs font-medium text-[#8696B4]">
          {t.research.recentBriefs} · <span className="tabular-nums">{briefs.length}</span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[#8696B4] hover:text-white hover:bg-[#16223E] cursor-pointer"
            aria-label={t.common.close}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {briefs.length > 0 && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#7384A2] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={t.research.historySearchPlaceholder}
              className="w-full min-h-[40px] rounded-xl bg-[#070B17] border border-[#94A3B8]/16 focus:border-[#6366F1]/65 ps-9 pe-3 text-xs text-[#F4F7FC] placeholder:text-[#7E8FAD] focus:outline-none"
            />
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#070B17] border border-[#94A3B8]/12 w-full">
            <button
              type="button"
              onClick={() => setSavedOnly(false)}
              className={`flex-1 min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                !savedOnly ? 'bg-[#1D2B4D] text-[#F4F7FC]' : 'text-[#8696B4] hover:text-[#CBD5E1]'
              }`}
            >
              {t.research.historyAll}
            </button>
            <button
              type="button"
              onClick={() => setSavedOnly(true)}
              className={`flex-1 min-h-[34px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                savedOnly ? 'bg-[#1D2B4D] text-[#F4F7FC]' : 'text-[#8696B4] hover:text-[#CBD5E1]'
              }`}
            >
              {t.research.historySaved}
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto orbit-scrollbar space-y-2 pe-0.5">
        {briefs.length === 0 ? (
          <div className="p-4 rounded-2xl orbit-surface text-xs leading-relaxed text-[#8696B4]">
            {t.research.emptySub}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-4 rounded-2xl orbit-surface text-xs text-[#8696B4]">
            {t.research.historyEmptyFilter}
          </div>
        ) : (
          filtered.map((brief) => {
            const selected = activeBriefId === brief.id;
            return (
              <div
                key={brief.id}
                className={`p-3.5 rounded-xl border transition-colors flex items-start justify-between gap-2 ${
                  selected
                    ? 'bg-[#14203C] border-[#6366F1]/45'
                    : 'bg-[#0D1426] border-[#94A3B8]/12 hover:bg-[#121B33]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectBrief(brief.id);
                    onClose?.();
                  }}
                  className="flex-1 text-start min-w-0 cursor-pointer min-h-[40px]"
                >
                  <div className="text-sm font-medium text-[#F4F7FC] line-clamp-2 leading-snug">
                    {brief.query}
                  </div>
                  <div className="mt-1.5 text-xs text-[#8696B4] flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                    <span>{t.research.scopes[brief.scope]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {brief.createdAt.split('T')[0]}
                    </span>
                    {brief.saved && (
                      <>
                        <span aria-hidden="true">·</span>
                        <Bookmark className="w-3 h-3 text-[#A78BFA] inline" aria-label={t.research.savedBrief} />
                      </>
                    )}
                    {brief.source === 'demo' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#C4B5FD]">{t.research.demoBadge}</span>
                      </>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteBrief(brief.id)}
                  className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#7384A2] hover:text-[#F87171] hover:bg-[#192646] shrink-0 cursor-pointer"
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
