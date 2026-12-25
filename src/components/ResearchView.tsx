import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  CheckSquare,
  Download,
  ExternalLink,
  History,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import { requestResearchBrief } from '../services/aiClient';
import {
  Language,
  ResearchBrief,
  ResearchDepth,
  ResearchScope,
} from '../types/orbit';
import { getActiveOrbitKeys } from '../utils/orbitSession';
import { ResearchHistoryPanel } from './ResearchHistoryPanel';

type BriefSectionFilter = 'all' | 'overview' | 'findings' | 'analysis' | 'sources';

function isSafeExternalUrl(raw?: string): raw is string {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function getSafeDoiUrl(doi?: string, explicitDoiUrl?: string): string | null {
  if (explicitDoiUrl && isSafeExternalUrl(explicitDoiUrl)) return explicitDoiUrl.trim();
  if (!doi || typeof doi !== 'string') return null;
  const cleaned = doi
    .trim()
    .replace(/^doi:\s*/i, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  if (!/^10\.\d{4,9}\/[^\s"<>]+$/i.test(cleaned)) return null;
  const url = `https://doi.org/${cleaned}`;
  return isSafeExternalUrl(url) ? url : null;
}

function formatDisplayUrl(raw: string): string {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.replace(/^www\./, '');
    const pathPart = u.pathname === '/' ? '' : u.pathname;
    const compact = `${host}${pathPart}`;
    return compact.length > 62 ? `${compact.slice(0, 59)}…` : compact;
  } catch {
    return raw.length > 62 ? `${raw.slice(0, 59)}…` : raw;
  }
}

interface ResearchViewProps {
  t: TranslationSchema;
  language: Language;
  briefs: ResearchBrief[];
  onAddBrief: (brief: ResearchBrief) => void;
  onToggleSaveBrief: (briefId: string) => void;
  onDeleteBrief: (briefId: string) => void;
  onSendFindingsToTasks: (items: string[], source: string) => void;
  onDiscussInChat: (prompt: string) => void;
  initialBriefId?: string | null;
}

export function ResearchView({
  t,
  language,
  briefs,
  onAddBrief,
  onToggleSaveBrief,
  onDeleteBrief,
  onSendFindingsToTasks,
  onDiscussInChat,
  initialBriefId,
}: ResearchViewProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ResearchScope>('all');
  const [depth, setDepth] = useState<ResearchDepth>('brief');
  const [isGenerating, setIsGenerating] = useState(false);
  const [pendingMeta, setPendingMeta] = useState<{ query: string; depth: ResearchDepth } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastFailedQuery, setLastFailedQuery] = useState<string | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const activeRequestIdRef = useRef(0);
  const [activeBriefId, setActiveBriefId] = useState<string | null>(() => {
    if (initialBriefId) return initialBriefId;
    try {
      const savedId = window.localStorage.getItem(getActiveOrbitKeys().activeBrief);
      if (savedId && briefs.some((b) => b.id === savedId)) {
        return savedId;
      }
    } catch {
      // Ignore storage access errors in restricted browsers.
    }
    return briefs[0]?.id ?? null;
  });
  const [activeSection, setActiveSection] = useState<BriefSectionFilter>('all');
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [tasksSentId, setTasksSentId] = useState<string | null>(null);
  const isRtl = language === 'ar';

  useEffect(() => {
    if (initialBriefId) {
      setActiveBriefId(initialBriefId);
      setActiveSection('all');
    }
  }, [initialBriefId]);

  const activeBrief = briefs.find((b) => b.id === activeBriefId) ?? briefs[0] ?? null;

  useEffect(() => {
    if (!activeBrief?.id) return;
    try {
      window.localStorage.setItem(getActiveOrbitKeys().activeBrief, activeBrief.id);
    } catch {
      // Ignore storage access errors.
    }
  }, [activeBrief?.id]);

  useEffect(() => {
    if (!isHistoryOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsHistoryOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHistoryOpen]);

  const scopes: ResearchScope[] = ['all', 'market', 'technical', 'academic', 'strategy'];

  const sectionTabs: Array<{ id: BriefSectionFilter; label: string }> = [
    { id: 'all', label: t.research.sectionAll },
    { id: 'overview', label: t.research.sectionOverview },
    { id: 'findings', label: t.research.sectionFindings },
    { id: 'analysis', label: t.research.sectionAnalysis },
    {
      id: 'sources',
      label: activeBrief
        ? `${t.research.sectionSources} (${activeBrief.sources.length})`
        : t.research.sectionSources,
    },
  ];

  const handleSelectBrief = (id: string) => {
    setActiveBriefId(id);
    setActiveSection('all');
    setDemoNotice(null);
    setErrorMessage(null);
    setLastFailedQuery(null);
  };

  const handleRun = async (rawQuery?: string) => {
    const q = (rawQuery ?? query).trim();
    if (!q || isGenerating) return;
    const requestId = activeRequestIdRef.current + 1;
    activeRequestIdRef.current = requestId;
    const selectedDepth = depth;
    setIsGenerating(true);
    setPendingMeta({ query: q, depth: selectedDepth });
    setErrorMessage(null);
    setLastFailedQuery(null);
    setDemoNotice(null);
    setQuery(q);
    try {
      const result = await requestResearchBrief({ query: q, scope, depth: selectedDepth, language });
      if (activeRequestIdRef.current !== requestId) return;
      if (result.source === 'demo' && result.notice) {
        setDemoNotice(result.notice);
      } else {
        setDemoNotice(null);
      }
      onAddBrief({ ...result.brief, source: result.source });
      setActiveBriefId(result.brief.id);
      setActiveSection('all');
      setQuery('');
    } catch (err) {
      if (activeRequestIdRef.current !== requestId) return;
      setLastFailedQuery(q);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : language === 'ar'
          ? 'تعذّر إنشاء ملخص البحث. يرجى المحاولة مجدداً.'
          : 'Unable to generate research brief. Please try again.'
      );
    } finally {
      if (activeRequestIdRef.current === requestId) {
        setIsGenerating(false);
        setPendingMeta(null);
      }
    }
  };

  const handleExportMarkdown = (brief: ResearchBrief) => {
    const sourceLine =
      brief.source === 'demo'
        ? `${t.research.demoBadge} (${language === 'ar' ? 'نتيجة محاكاة' : 'simulated result'})`
        : t.research.liveBadge;

    const lines: string[] = [
      `# ${brief.query}`,
      ``,
      `Scope: ${t.research.scopes[brief.scope]} | Depth: ${
        brief.depth === 'deep' ? t.research.depthDeep : t.research.depthBrief
      } | Date: ${brief.createdAt.split('T')[0]} | Source: ${sourceLine}`,
      ``,
      `## ${t.research.executiveSummary}`,
      brief.summary,
      ``,
      `## ${t.research.keyFindings}`,
      ...brief.findings.map((f) => `- ${f}`),
      ``,
      `## ${t.research.analysisTitle}`,
    ];

    if (brief.analysis?.trim()) {
      lines.push(brief.analysis.trim(), ``);
    }

    if (brief.comparison.length > 0) {
      lines.push(
        `### ${t.research.comparisonTitle}`,
        `| ${t.research.colDimension} | ${t.research.colPrimary} | ${t.research.colAlternative} | ${t.research.colNote} |`,
        `| --- | --- | --- | --- |`,
        ...brief.comparison.map(
          (r) => `| ${r.dimension} | ${r.primaryOption} | ${r.alternativeOption} | ${r.note} |`
        ),
        ``
      );
    }

    lines.push(
      `## ${t.research.sourcesTitle}`,
      ...(brief.insufficientSourcesNotice ? [`> ${brief.insufficientSourcesNotice}`, ``] : []),
      ...(brief.sources.length > 0
        ? brief.sources.map((s, idx) => {
            const safeDoiHref = getSafeDoiUrl(s.doi, s.doiUrl);
            const safeOriginalHref = isSafeExternalUrl(s.originalUrl) ? s.originalUrl : null;
            const primaryHref = safeOriginalHref ?? (isSafeExternalUrl(s.url) ? s.url : safeDoiHref);
            const titleLabel = primaryHref ? `[${s.title}](${primaryHref})` : s.title;
            const authorsPart = s.authors && s.authors.length > 0 ? ` · ${s.authors.join(', ')}` : '';
            const recencyPart = s.recency ? ` · ${t.research.recencyLabels[s.recency]}` : '';
            const tierPart = s.evidenceTier ? ` · ${t.research.evidenceTierLabels[s.evidenceTier]}` : '';
            const studyPart =
              s.studyType && s.studyType !== 'unknown'
                ? ` · ${t.research.studyTypeLabels[s.studyType]}`
                : '';
            const doiPart = safeDoiHref && s.doi ? ` · [DOI: ${s.doi}](${safeDoiHref})` : '';
            const originalPart =
              safeOriginalHref && primaryHref && safeOriginalHref !== primaryHref
                ? ` · [${t.research.originalLinkLabel}](${safeOriginalHref})`
                : '';
            const uncertainPart =
              s.uncertainFields && s.uncertainFields.length > 0
                ? ` · ${t.research.uncertainMetadataLabel}: ${s.uncertainFields
                    .map((f) => t.research.metadataFieldLabels[f])
                    .join(', ')}`
                : '';
            const missingPart =
              s.missingFields && s.missingFields.length > 0
                ? ` · ${t.research.missingMetadataLabel}: ${s.missingFields
                    .map((f) => t.research.metadataFieldLabels[f])
                    .join(', ')}`
                : '';
            return `- [${idx + 1}] **${titleLabel}** — ${s.publisher} (${s.year}${recencyPart}${tierPart}${studyPart})${authorsPart}${doiPart}${originalPart}${uncertainPart}${missingPart}${
              s.relevance ? `: ${s.relevance}` : ''
            }`;
          })
        : [`- ${t.research.noSourcesFound}`]),
      ...(brief.sourceDiagnostics
        ? [
            ``,
            `*${t.research.diagnostics.title}:* ${
              typeof brief.sourceDiagnostics.discoveredTotal === 'number'
                ? `${t.research.diagnostics.discovered} ${brief.sourceDiagnostics.discoveredTotal} · `
                : ''
            }${t.research.diagnostics.found} ${brief.sourceDiagnostics.found.total} (${t.research.diagnostics.academic}: ${brief.sourceDiagnostics.found.peer_reviewed}, ${t.research.diagnostics.institutional}: ${brief.sourceDiagnostics.found.institution}, ${t.research.diagnostics.preprint}: ${brief.sourceDiagnostics.found.preprint}, ${t.research.diagnostics.encyclopedia}: ${brief.sourceDiagnostics.found.encyclopedia}) = ${t.research.diagnostics.accepted} ${brief.sourceDiagnostics.accepted.total} + ${t.research.diagnostics.rejected} ${brief.sourceDiagnostics.rejected.total} (${t.research.diagnostics.unrelated}: ${brief.sourceDiagnostics.rejected.unrelated}, ${t.research.diagnostics.wikiExcluded}: ${brief.sourceDiagnostics.rejected.lowQualityOrWiki}) · ${t.research.diagnostics.preUnique}: ${t.research.diagnostics.duplicate}: ${brief.sourceDiagnostics.rejected.duplicate}, ${t.research.diagnostics.invalid}: ${brief.sourceDiagnostics.rejected.invalidMetadata}`,
          ]
        : [])
    );

    if (brief.followUps.length > 0) {
      lines.push(
        ``,
        `## ${t.research.followUpsTitle}`,
        ...brief.followUps.map((f) => `- ${f}`)
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orbit-research-${brief.id}.md`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const showSection = (id: Exclude<BriefSectionFilter, 'all'>) =>
    activeSection === 'all' || activeSection === id;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 animate-fade-up">
      {/* Header */}
      <div className="mb-6 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#F4F7FC]">
            {t.research.title}
          </h1>
          <p className="mt-1 text-sm text-[#8696B4]">{t.research.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={() => setIsHistoryOpen(true)}
          className="lg:hidden min-h-[42px] px-3.5 rounded-xl border border-[#94A3B8]/18 bg-[#0D1426] hover:bg-[#14203C] text-xs font-medium text-[#DCE4F4] inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          aria-label={t.research.recentBriefs}
        >
          <History className="w-4 h-4 text-[#A78BFA]" />
          <span>{t.research.historyTitle}</span>
          <span className="font-mono tabular-nums text-[#8696B4]">{briefs.length}</span>
        </button>
      </div>

      {/* Research Query Composer */}
      <div className="p-4 sm:p-5 rounded-2xl orbit-surface space-y-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleRun();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#7384A2] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              enterKeyHint="search"
              placeholder={t.research.queryPlaceholder}
              className="w-full min-h-[46px] rounded-xl bg-[#070B17] border border-[#94A3B8]/18 focus:border-[#6366F1]/70 focus:ring-2 focus:ring-[#6366F1]/20 ps-10 pe-4 text-sm sm:text-[15px] text-[#F4F7FC] placeholder:text-[#7E8FAD] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isGenerating || !query.trim()}
            className="min-h-[46px] px-5 rounded-xl bg-gradient-to-r from-[#4F46E5] to-[#7C3AED] hover:from-[#4338CA] hover:to-[#6D28D9] disabled:opacity-45 text-white text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-all"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t.research.generating}</span>
              </>
            ) : (
              <span>{t.research.runResearch}</span>
            )}
          </button>
        </form>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#070B17] border border-[#94A3B8]/12 overflow-x-auto max-w-full">
            {scopes.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScope(s)}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  scope === s
                    ? 'bg-[#1D2B4D] text-[#F4F7FC]'
                    : 'text-[#8696B4] hover:text-[#CBD5E1]'
                }`}
              >
                {t.research.scopes[s]}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#070B17] border border-[#94A3B8]/12 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setDepth('brief')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                depth === 'brief'
                  ? 'bg-[#1D2B4D] text-[#F4F7FC]'
                  : 'text-[#8696B4] hover:text-[#CBD5E1]'
              }`}
            >
              {t.research.depthBrief}
            </button>
            <button
              type="button"
              onClick={() => setDepth('deep')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                depth === 'deep'
                  ? 'bg-[#1D2B4D] text-[#F4F7FC]'
                  : 'text-[#8696B4] hover:text-[#CBD5E1]'
              }`}
            >
              {t.research.depthDeep}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {t.research.sampleQueries.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => handleRun(sample)}
              disabled={isGenerating}
              className="min-h-[36px] text-xs text-[#9BAAC4] hover:text-[#F4F7FC] disabled:opacity-50 bg-[#121B33] hover:bg-[#192646] px-3 py-1.5 rounded-lg transition-colors cursor-pointer text-start"
            >
              {sample}
            </button>
          ))}
        </div>

        {demoNotice && (
          <div
            role="status"
            className="rounded-xl bg-[#1A1C33] border border-[#A78BFA]/30 px-4 py-3 text-sm text-[#E2DCF8] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 text-[#A78BFA] shrink-0 mt-0.5" />
            <span>{demoNotice}</span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl bg-[#2A141D] border border-[#F87171]/35 px-4 py-3 text-sm text-[#FECACA] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 text-[#FCA5A5] shrink-0 mt-0.5" />
              <div className="min-w-0 space-y-0.5">
                <div className="font-medium text-[#FEE2E2]">{t.research.errorTitle}</div>
                <div className="text-xs sm:text-sm text-[#FECACA]/90 leading-relaxed">
                  {errorMessage}
                </div>
              </div>
            </div>
            {(lastFailedQuery || query.trim()) && (
              <button
                type="button"
                onClick={() => handleRun(lastFailedQuery ?? query)}
                disabled={isGenerating}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#3B1D29] hover:bg-[#4A2433] border border-[#F87171]/35 text-xs font-medium text-[#FEE2E2] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer transition-colors disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{t.research.retryResearch}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Results Split Layout */}
      <div className="mt-6 sm:mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop History Sidebar */}
        <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-6 max-h-[calc(100vh-7rem)] overflow-hidden">
          <ResearchHistoryPanel
            t={t}
            briefs={briefs}
            activeBriefId={activeBrief?.id ?? null}
            onSelectBrief={handleSelectBrief}
            onDeleteBrief={onDeleteBrief}
          />
        </aside>

        {/* Active Brief Reader */}
        <div className="lg:col-span-8 min-w-0">
          {isGenerating && pendingMeta ? (
            <div
              role="status"
              aria-live="polite"
              className="p-5 sm:p-7 rounded-2xl orbit-surface space-y-5"
            >
              <div className="flex items-start gap-3">
                <Loader2 className="w-5 h-5 text-[#A78BFA] animate-spin shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-1">
                  <div className="text-xs text-[#93C5FD]">
                    {pendingMeta.depth === 'deep' ? t.research.depthDeep : t.research.depthBrief} ·{' '}
                    {t.research.generating}
                  </div>
                  <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F4F7FC] leading-snug break-words">
                    {pendingMeta.query}
                  </h2>
                </div>
              </div>
              <div className="space-y-3 animate-pulse">
                <div className="h-3.5 rounded-md bg-[#1D2B4D]/80 w-11/12" />
                <div className="h-3.5 rounded-md bg-[#1D2B4D]/70 w-full" />
                <div className="h-3.5 rounded-md bg-[#1D2B4D]/60 w-4/5" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 animate-pulse">
                <div className="h-20 rounded-xl bg-[#070B17] border border-[#94A3B8]/10" />
                <div className="h-20 rounded-xl bg-[#070B17] border border-[#94A3B8]/10" />
              </div>
            </div>
          ) : !activeBrief ? (
            <div className="p-6 sm:p-10 rounded-2xl orbit-surface text-start">
              <h2 className="font-display text-xl font-semibold text-[#F4F7FC]">
                {t.research.emptyTitle}
              </h2>
              <p className="mt-2 text-sm text-[#8696B4] max-w-md">{t.research.emptySub}</p>
            </div>
          ) : (
            <article className="p-4 sm:p-7 rounded-2xl orbit-surface space-y-6">
              <header className="pb-5 border-b border-[#94A3B8]/12 space-y-4">
                <div>
                  <div className="text-xs text-[#8696B4] flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span>{t.research.scopes[activeBrief.scope]}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {activeBrief.depth === 'deep' ? t.research.depthDeep : t.research.depthBrief}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeBrief.createdAt.split('T')[0]}
                    </span>
                    {activeBrief.source === 'demo' ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#C4B5FD]">{t.research.demoBadge}</span>
                      </>
                    ) : activeBrief.source === 'gemini' ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#93C5FD]">{t.research.liveBadge}</span>
                      </>
                    ) : null}
                  </div>
                  <h2 className="mt-2 font-display text-xl sm:text-2xl font-semibold text-[#F4F7FC] leading-snug">
                    {activeBrief.query}
                  </h2>
                </div>

                {/* Persistent Demo Mode Disclosure for Saved Simulated Briefs */}
                {activeBrief.source === 'demo' && !demoNotice && (
                  <div
                    role="status"
                    className="rounded-xl bg-[#1A1C33] border border-[#A78BFA]/28 px-3.5 py-2.5 text-xs sm:text-sm text-[#E2DCF8] flex items-start gap-2.5"
                  >
                    <AlertCircle className="w-4 h-4 text-[#A78BFA] shrink-0 mt-0.5" />
                    <span>{t.research.demoBriefNotice}</span>
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleSaveBrief(activeBrief.id)}
                    className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      activeBrief.saved
                        ? 'bg-[#1D2B4D] border-[#6366F1]/50 text-[#C4B5FD]'
                        : 'bg-[#070B17] border-[#94A3B8]/18 text-[#DCE4F4] hover:bg-[#121B33]'
                    }`}
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>{activeBrief.saved ? t.research.savedBrief : t.research.saveBrief}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleExportMarkdown(activeBrief)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs font-medium text-[#DCE4F4] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{t.research.exportMarkdown}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onSendFindingsToTasks(activeBrief.findings.slice(0, 3), activeBrief.query);
                      setTasksSentId(activeBrief.id);
                    }}
                    className="min-h-[40px] px-3.5 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs font-medium text-[#DCE4F4] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    {tasksSentId === activeBrief.id ? (
                      <Check className="w-3.5 h-3.5 text-[#60A5FA]" />
                    ) : (
                      <CheckSquare className="w-3.5 h-3.5" />
                    )}
                    <span>{t.research.turnIntoTasks}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDiscussInChat(activeBrief.query)}
                    className="min-h-[40px] px-3.5 rounded-xl border border-[#94A3B8]/18 bg-[#070B17] hover:bg-[#121B33] text-xs font-medium text-[#93C5FD] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{t.research.askAssistant}</span>
                  </button>
                </div>

                {/* 4-Section Filter Tabs */}
                <div
                  role="tablist"
                  aria-label={t.research.title}
                  className="flex items-center gap-1 p-1 rounded-xl bg-[#070B17] border border-[#94A3B8]/12 overflow-x-auto max-w-full"
                >
                  {sectionTabs.map((tab) => {
                    const selected = activeSection === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setActiveSection(tab.id)}
                        className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#1D2B4D] text-[#F4F7FC]'
                            : 'text-[#8696B4] hover:text-[#CBD5E1]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </header>

              {/* 1. Overview */}
              {showSection('overview') && (
                <section aria-labelledby="section-overview">
                  <h3
                    id="section-overview"
                    className="text-sm font-semibold text-[#F4F7FC] mb-2"
                  >
                    {t.research.executiveSummary}
                  </h3>
                  <p className="text-[15px] leading-[1.75] text-[#C6D1E6]">
                    {activeBrief.summary}
                  </p>
                </section>
              )}

              {/* 2. Key Findings */}
              {showSection('findings') && (
                <section aria-labelledby="section-findings">
                  <h3
                    id="section-findings"
                    className="text-sm font-semibold text-[#F4F7FC] mb-3"
                  >
                    {t.research.keyFindings}
                  </h3>
                  <ul className="space-y-2.5 ps-5 list-disc marker:text-[#60A5FA]">
                    {activeBrief.findings.map((finding, idx) => (
                      <li
                        key={idx}
                        className="text-sm sm:text-[15px] leading-[1.65] text-[#DCE4F4]"
                      >
                        {finding}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* 3. Analysis */}
              {showSection('analysis') && (
                <section aria-labelledby="section-analysis" className="space-y-5">
                  <div>
                    <h3
                      id="section-analysis"
                      className="text-sm font-semibold text-[#F4F7FC] mb-2"
                    >
                      {t.research.analysisTitle}
                    </h3>
                    {activeBrief.analysis?.trim() && (
                      <p className="text-[15px] leading-[1.75] text-[#C6D1E6]">
                        {activeBrief.analysis}
                      </p>
                    )}
                  </div>

                  {activeBrief.comparison.length > 0 && (
                    <div>
                      <h4 className="text-xs font-medium text-[#8696B4] mb-3">
                        {t.research.comparisonTitle}
                      </h4>

                      {/* Mobile stacked cards (prevents horizontal overflow) */}
                      <div className="sm:hidden space-y-3">
                        {activeBrief.comparison.map((row, idx) => (
                          <div
                            key={idx}
                            className="p-4 rounded-xl bg-[#070B17] border border-[#94A3B8]/14 space-y-2.5"
                          >
                            <div
                              dir="auto"
                              className="text-sm font-semibold text-[#F4F7FC] leading-[1.6]"
                            >
                              {row.dimension}
                            </div>
                            <div className="grid grid-cols-1 gap-2.5 text-xs leading-[1.65]">
                              <div className="flex flex-col gap-0.5">
                                <span className="text-[#8696B4]">{t.research.colPrimary}</span>
                                <span dir="auto" className="text-[#BFDBFE] break-words">
                                  {row.primaryOption}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5">
                                <span className="text-[#8696B4]">{t.research.colAlternative}</span>
                                <span dir="auto" className="text-[#9BAAC4] break-words">
                                  {row.alternativeOption}
                                </span>
                              </div>
                              <div className="flex flex-col gap-0.5 pt-2 border-t border-[#94A3B8]/10">
                                <span className="text-[#8696B4]">{t.research.colNote}</span>
                                <span dir="auto" className="text-[#C6D1E6] break-words">
                                  {row.note}
                                </span>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Tablet/Desktop structured table */}
                      <div className="hidden sm:block overflow-x-auto rounded-xl border border-[#94A3B8]/14 bg-[#070B17]/70">
                        <table
                          dir={isRtl ? 'rtl' : 'ltr'}
                          className="w-full min-w-[600px] text-start border-collapse"
                        >
                          <thead>
                            <tr className="border-b border-[#94A3B8]/16 bg-[#0D1426]/80 text-xs text-[#9BAAC4]">
                              <th className="py-3 px-4 font-semibold text-start w-[20%] whitespace-nowrap">
                                {t.research.colDimension}
                              </th>
                              <th className="py-3 px-4 font-semibold text-start w-[24%]">
                                {t.research.colPrimary}
                              </th>
                              <th className="py-3 px-4 font-semibold text-start w-[24%]">
                                {t.research.colAlternative}
                              </th>
                              <th className="py-3 px-4 font-semibold text-start w-[32%]">
                                {t.research.colNote}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#94A3B8]/10 text-sm leading-[1.7]">
                            {activeBrief.comparison.map((row, idx) => (
                              <tr
                                key={idx}
                                className="hover:bg-[#101933]/45 transition-colors"
                              >
                                <td
                                  dir="auto"
                                  className="py-3.5 px-4 font-medium text-[#F4F7FC] align-top text-start break-words"
                                >
                                  {row.dimension}
                                </td>
                                <td
                                  dir="auto"
                                  className="py-3.5 px-4 text-[#BFDBFE] align-top text-start break-words"
                                >
                                  {row.primaryOption}
                                </td>
                                <td
                                  dir="auto"
                                  className="py-3.5 px-4 text-[#9BAAC4] align-top text-start break-words"
                                >
                                  {row.alternativeOption}
                                </td>
                                <td
                                  dir="auto"
                                  className="py-3.5 px-4 text-[#C6D1E6] align-top text-start break-words"
                                >
                                  {row.note}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {/* 4. Sources */}
              {showSection('sources') && (
                <section
                  aria-labelledby="section-sources"
                  className={
                    activeSection === 'all' ? 'pt-5 border-t border-[#94A3B8]/12' : ''
                  }
                >
                  <h3
                    id="section-sources"
                    className="text-sm font-semibold text-[#F4F7FC] mb-3"
                  >
                    {t.research.sourcesTitle}
                  </h3>
                  {activeBrief.insufficientSourcesNotice && activeBrief.sources.length > 0 && (
                    <div
                      role="status"
                      className="mb-3 rounded-xl bg-[#1A1C33] border border-[#A78BFA]/28 px-4 py-3 text-xs sm:text-sm text-[#E2DCF8] leading-[1.65] flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 text-[#A78BFA] shrink-0 mt-0.5" />
                      <div>
                        <div className="font-medium text-[#EDE9FE]">
                          {t.research.insufficientSourcesTitle}
                        </div>
                        <p className="mt-0.5 text-[#DDD6FE]/90">
                          {activeBrief.insufficientSourcesNotice}
                        </p>
                      </div>
                    </div>
                  )}
                  {activeBrief.sources.length === 0 ? (
                    <div
                      role="status"
                      className="rounded-xl bg-[#070B17] border border-[#94A3B8]/16 px-4 py-4 text-sm text-[#9BAAC4] leading-[1.65] flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 text-[#818CF8] shrink-0 mt-1" />
                      <span>
                        {activeBrief.insufficientSourcesNotice || t.research.noSourcesFound}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {activeBrief.sources.map((src, idx) => {
                          const doiHref = getSafeDoiUrl(src.doi, src.doiUrl);
                          const originalHref = isSafeExternalUrl(src.originalUrl) ? src.originalUrl : null;
                          const validUrl =
                            originalHref ?? (isSafeExternalUrl(src.url) ? src.url : doiHref);
                          const typeLabel = src.sourceType
                            ? t.research.sourceTypes[src.sourceType]
                            : null;
                          const studyLabel =
                            src.studyType && src.studyType !== 'unknown'
                              ? t.research.studyTypeLabels[src.studyType]
                              : null;
                          const hasSeparateOriginal =
                            Boolean(originalHref && doiHref && originalHref !== doiHref);
                          return (
                            <div
                              key={src.id}
                              className="p-4 rounded-xl bg-[#070B17] border border-[#94A3B8]/12 space-y-2.5 flex flex-col justify-between"
                            >
                              <div className="space-y-1.5 min-w-0">
                                {validUrl ? (
                                  <a
                                    href={validUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    dir="auto"
                                    className="text-sm font-medium text-[#BFDBFE] hover:text-[#DBEAFE] leading-snug inline-flex items-start gap-1.5 group transition-colors break-words"
                                  >
                                    <span className="font-mono tabular-nums text-xs text-[#93C5FD]/80 shrink-0 mt-0.5">
                                      [{idx + 1}]
                                    </span>
                                    <span className="group-hover:underline break-words">
                                      {src.title}
                                    </span>
                                    <ExternalLink
                                      className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#60A5FA]"
                                      aria-hidden="true"
                                    />
                                  </a>
                                ) : (
                                  <div
                                    dir="auto"
                                    className="text-sm font-medium text-[#DCE4F4] leading-snug break-words"
                                  >
                                    <span className="font-mono tabular-nums text-xs text-[#8696B4] me-1.5">
                                      [{idx + 1}]
                                    </span>
                                    {src.title}
                                  </div>
                                )}
                                <div className="text-xs text-[#8696B4] leading-relaxed">
                                  <span dir="auto">{src.publisher}</span> ·{' '}
                                  <span className="font-mono tabular-nums">{src.year}</span>
                                  {typeLabel && (
                                    <>
                                      {' · '}
                                      <span>{typeLabel}</span>
                                    </>
                                  )}
                                  {studyLabel && (
                                    <>
                                      {' · '}
                                      <span>{studyLabel}</span>
                                    </>
                                  )}
                                  {src.evidenceTier && (
                                    <>
                                      {' · '}
                                      <span
                                        className={
                                          src.evidenceTier === 'direct'
                                            ? 'text-[#93C5FD]'
                                            : 'text-[#9BAAC4]'
                                        }
                                      >
                                        {t.research.evidenceTierLabels[src.evidenceTier]}
                                      </span>
                                    </>
                                  )}
                                  {src.recency && src.recency !== 'recent' && (
                                    <>
                                      {' · '}
                                      <span className="text-[#9BAAC4]">
                                        {t.research.recencyLabels[src.recency]}
                                      </span>
                                    </>
                                  )}
                                </div>
                                {src.authors && src.authors.length > 0 && (
                                  <div dir="auto" className="text-xs text-[#9BAAC4] leading-relaxed">
                                    {src.authors.join(', ')}
                                  </div>
                                )}
                                {(src.doiVerification === 'metadata_mismatch' ||
                                  src.doiVerification === 'not_found') && (
                                  <div className="text-[11px] text-[#FCA5A5]/90 leading-relaxed">
                                    {t.research.doiMismatchLabel}
                                    {src.doiMismatchFields && src.doiMismatchFields.length > 0
                                      ? `: ${src.doiMismatchFields
                                          .map((f) => t.research.metadataFieldLabels[f])
                                          .join(', ')}`
                                      : ''}
                                  </div>
                                )}
                                {src.uncertainFields && src.uncertainFields.length > 0 && (
                                  <div className="text-[11px] text-[#C4B5FD]/90 leading-relaxed">
                                    {t.research.uncertainMetadataLabel}:{' '}
                                    {src.uncertainFields
                                      .map((f) => t.research.metadataFieldLabels[f])
                                      .join(', ')}
                                  </div>
                                )}
                                {src.missingFields && src.missingFields.length > 0 && (
                                  <div className="text-[11px] text-[#9BAAC4]/85 leading-relaxed">
                                    {t.research.missingMetadataLabel}:{' '}
                                    {src.missingFields
                                      .map((f) => t.research.metadataFieldLabels[f])
                                      .join(', ')}
                                  </div>
                                )}
                                {src.relevance && (
                                  <p
                                    dir="auto"
                                    className="text-xs leading-[1.65] text-[#9BAAC4]"
                                  >
                                    {src.relevance}
                                  </p>
                                )}
                              </div>
                              {(validUrl || doiHref) && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                                  {doiHref && src.doi ? (
                                    <a
                                      href={doiHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[11px] font-medium text-[#93C5FD] hover:text-[#BFDBFE] inline-flex items-center gap-1.5 transition-colors max-w-full"
                                    >
                                      <span dir="ltr" className="truncate font-mono text-[#7BA4DB]">
                                        DOI: {src.doi}
                                      </span>
                                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  ) : validUrl ? (
                                    <a
                                      href={validUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[11px] font-medium text-[#93C5FD] hover:text-[#BFDBFE] inline-flex items-center gap-1.5 transition-colors max-w-full"
                                    >
                                      <span dir="ltr" className="truncate font-mono text-[#7BA4DB]">
                                        {formatDisplayUrl(validUrl)}
                                      </span>
                                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  ) : null}
                                  {hasSeparateOriginal && originalHref && (
                                    <a
                                      href={originalHref}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-[11px] font-medium text-[#93C5FD] hover:text-[#BFDBFE] inline-flex items-center gap-1 transition-colors"
                                    >
                                      <span>{t.research.originalLinkLabel}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      {activeBrief.sources.some((s) => isSafeExternalUrl(s.url)) && (
                        <p className="mt-3 text-xs text-[#7E8FAD]">
                          {t.research.verifiedSourcesNote}
                        </p>
                      )}
                    </>
                  )}
                  {activeBrief.sourceDiagnostics && (
                    <div
                      dir="auto"
                      className="mt-3 rounded-lg bg-[#070B17]/60 border border-[#94A3B8]/10 px-3.5 py-2.5 text-[11px] text-[#8696B4] leading-[1.6] space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-medium text-[#9BAAC4]">
                          {t.research.diagnostics.title}:
                        </span>
                        {typeof activeBrief.sourceDiagnostics.discoveredTotal === 'number' && (
                          <>
                            <span className="tabular-nums">
                              {t.research.diagnostics.discovered}{' '}
                              {activeBrief.sourceDiagnostics.discoveredTotal}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span className="tabular-nums">
                          {t.research.diagnostics.found}{' '}
                          {activeBrief.sourceDiagnostics.found.total} (
                          {t.research.diagnostics.academic}:{' '}
                          {activeBrief.sourceDiagnostics.found.peer_reviewed},{' '}
                          {t.research.diagnostics.institutional}:{' '}
                          {activeBrief.sourceDiagnostics.found.institution},{' '}
                          {t.research.diagnostics.preprint}:{' '}
                          {activeBrief.sourceDiagnostics.found.preprint},{' '}
                          {t.research.diagnostics.encyclopedia}:{' '}
                          {activeBrief.sourceDiagnostics.found.encyclopedia})
                        </span>
                        <span aria-hidden="true">=</span>
                        <span className="tabular-nums">
                          {t.research.diagnostics.accepted}{' '}
                          {activeBrief.sourceDiagnostics.accepted.total}
                        </span>
                        <span aria-hidden="true">+</span>
                        <span className="tabular-nums">
                          {t.research.diagnostics.rejected}{' '}
                          {activeBrief.sourceDiagnostics.rejected.total} (
                          {t.research.diagnostics.unrelated}:{' '}
                          {activeBrief.sourceDiagnostics.rejected.unrelated},{' '}
                          {t.research.diagnostics.wikiExcluded}:{' '}
                          {activeBrief.sourceDiagnostics.rejected.lowQualityOrWiki})
                        </span>
                        {(activeBrief.sourceDiagnostics.rejected.duplicate > 0 ||
                          activeBrief.sourceDiagnostics.rejected.invalidMetadata > 0) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {t.research.diagnostics.preUnique}:{' '}
                              {t.research.diagnostics.duplicate}{' '}
                              {activeBrief.sourceDiagnostics.rejected.duplicate},{' '}
                              {t.research.diagnostics.invalid}{' '}
                              {activeBrief.sourceDiagnostics.rejected.invalidMetadata}
                            </span>
                          </>
                        )}
                      </div>
                      {activeBrief.sourceDiagnostics.providers.some(
                        (p) => p.status === 'rate_limited'
                      ) && (
                        <div className="text-[#A78BFA]/85">
                          {activeBrief.sourceDiagnostics.providers
                            .filter((p) => p.status === 'rate_limited')
                            .map((p) => `${p.name} (${t.research.diagnostics.rateLimited})`)
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Follow-Up Questions */}
              {activeSection === 'all' && activeBrief.followUps.length > 0 && (
                <section className="pt-5 border-t border-[#94A3B8]/12">
                  <h3 className="text-sm font-semibold text-[#F4F7FC] mb-3">
                    {t.research.followUpsTitle}
                  </h3>
                  <div className="space-y-2">
                    {activeBrief.followUps.map((fq, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleRun(fq)}
                        disabled={isGenerating}
                        className="w-full min-h-[44px] text-start py-2.5 px-3.5 rounded-xl bg-[#070B17] hover:bg-[#121B33] disabled:opacity-50 border border-[#94A3B8]/12 text-sm text-[#DCE4F4] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <span>{fq}</span>
                        <ArrowRight
                          className={`w-4 h-4 text-[#8696B4] shrink-0 ${
                            isRtl ? 'scale-x-[-1]' : ''
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </article>
          )}
        </div>
      </div>

      {/* Mobile History Bottom Sheet */}
      {isHistoryOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={t.research.recentBriefs}
        >
          <button
            type="button"
            className="absolute inset-0 bg-[#02050D]/75 backdrop-blur-xs cursor-pointer"
            onClick={() => setIsHistoryOpen(false)}
            aria-label={t.common.close}
          />
          <div className="relative z-10 max-h-[82dvh] h-[72dvh] rounded-t-3xl bg-[#0A1020] border-t border-[#94A3B8]/18 px-4 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] flex flex-col">
            <div className="w-10 h-1 rounded-full bg-[#94A3B8]/30 mx-auto mb-3 shrink-0" />
            <div className="flex-1 min-h-0">
              <ResearchHistoryPanel
                t={t}
                briefs={briefs}
                activeBriefId={activeBrief?.id ?? null}
                onSelectBrief={handleSelectBrief}
                onDeleteBrief={onDeleteBrief}
                onClose={() => setIsHistoryOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
