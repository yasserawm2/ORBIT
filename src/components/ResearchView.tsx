import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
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
import { OrbitDialog } from './OrbitDialog';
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

  const inFlightRef = useRef(false);
  const researchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      researchAbortRef.current?.abort();
    };
  }, []);

  const handleRun = async (rawQuery?: string) => {
    const q = (rawQuery ?? query).trim();
    if (!q || isGenerating || inFlightRef.current) return;
    inFlightRef.current = true;
    researchAbortRef.current?.abort();
    const controller = new AbortController();
    researchAbortRef.current = controller;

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
      const result = await requestResearchBrief({
        query: q,
        scope,
        depth: selectedDepth,
        language,
        signal: controller.signal,
      });
      if (activeRequestIdRef.current !== requestId || controller.signal.aborted) return;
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
      if (activeRequestIdRef.current !== requestId || controller.signal.aborted) return;
      setLastFailedQuery(q);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : language === 'ar'
          ? 'تعذّر إنشاء ملخص البحث. يرجى المحاولة مجدداً.'
          : 'Unable to generate research brief. Please try again.'
      );
    } finally {
      if (researchAbortRef.current === controller) {
        researchAbortRef.current = null;
      }
      if (activeRequestIdRef.current === requestId) {
        inFlightRef.current = false;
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
    <div className="w-full min-w-0 animate-fade-up">
      {/* Phase 2 Full-Width Research Studio Header Band */}
      <section className="orbit-section-band">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <span className="hidden sm:flex w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] items-center justify-center shrink-0 mt-0.5">
                <Search className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--orbit-text)]">
                  {t.research.title}
                </h1>
                <p className="mt-1 text-sm text-[var(--orbit-text-secondary)]">{t.research.subtitle}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsHistoryOpen(true)}
              className="lg:hidden min-h-[40px] px-3.5 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
              aria-label={t.research.recentBriefs}
            >
              <History className="w-4 h-4 text-[var(--orbit-accent-soft)]" />
              <span>{t.research.historyTitle}</span>
              <span className="font-mono tabular-nums text-[var(--orbit-text-muted)]">
                {briefs.length}
              </span>
            </button>
          </div>

          {/* Elevated Studio Query Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleRun();
            }}
            className="rounded-2xl orbit-composer p-2 flex flex-col sm:flex-row sm:items-center gap-2"
          >
            <div className="relative flex-1 min-w-0 flex items-center">
              <Search className="w-4 h-4 text-[var(--orbit-text-muted)] absolute start-3.5 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                enterKeyHint="search"
                placeholder={t.research.queryPlaceholder}
                className="w-full min-h-[44px] bg-transparent ps-10 pe-3 text-[15px] text-[var(--orbit-text)] placeholder:text-[var(--orbit-text-muted)] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isGenerating || !query.trim()}
              className="min-h-[44px] px-5 rounded-xl orbit-btn-primary disabled:opacity-45 text-sm font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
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

          {/* Scope & Depth Controls */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
            <div className="flex w-full md:w-auto items-center gap-1 p-1 rounded-xl orbit-segmented overflow-x-auto">
              {scopes.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setScope(s)}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer orbit-focus-ring ${
                    scope === s
                      ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] shadow-[var(--orbit-shadow-sm)] border border-[var(--orbit-border)]'
                      : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] border border-transparent'
                  }`}
                >
                  {t.research.scopes[s]}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl orbit-segmented self-start md:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setDepth('brief')}
                className={`min-h-[34px] px-3.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer orbit-focus-ring ${
                  depth === 'brief'
                    ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] shadow-[var(--orbit-shadow-sm)] border border-[var(--orbit-border)]'
                    : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] border border-transparent'
                }`}
              >
                {t.research.depthBrief}
              </button>
              <button
                type="button"
                onClick={() => setDepth('deep')}
                className={`min-h-[34px] px-3.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer orbit-focus-ring ${
                  depth === 'deep'
                    ? 'bg-[var(--orbit-surface)] text-[var(--orbit-text)] shadow-[var(--orbit-shadow-sm)] border border-[var(--orbit-border)]'
                    : 'text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] border border-transparent'
                }`}
              >
                {t.research.depthDeep}
              </button>
            </div>
          </div>

          {/* Starter Queries */}
          <div className="flex flex-wrap gap-2">
            {t.research.sampleQueries.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => handleRun(sample)}
                disabled={isGenerating}
                className="group min-h-[34px] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] disabled:opacity-50 bg-[var(--orbit-surface)] hover:bg-[var(--orbit-hover)] border border-[var(--orbit-border)] hover:border-[var(--orbit-border-strong)] px-3 py-1 rounded-xl transition-colors cursor-pointer text-start inline-flex items-center gap-1.5 orbit-focus-ring"
              >
                <span>{sample}</span>
                <ArrowUpRight
                  className={`w-3.5 h-3.5 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-accent-soft)] shrink-0 ${
                    isRtl ? 'scale-x-[-1]' : ''
                  }`}
                />
              </button>
            ))}
          </div>

          {demoNotice && (
            <div
              role="status"
              className="rounded-xl bg-[var(--orbit-info-bg)] border border-[var(--orbit-info-border)] px-4 py-3 text-sm text-[var(--orbit-info-text)] flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-[var(--orbit-info-accent)] shrink-0 mt-0.5" />
              <span>{demoNotice}</span>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] px-4 py-3 text-sm text-[var(--orbit-danger-text)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <AlertCircle className="w-4 h-4 text-[var(--orbit-danger)] shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium text-[var(--orbit-text)]">{t.research.errorTitle}</div>
                  <div className="text-xs sm:text-sm leading-relaxed">{errorMessage}</div>
                </div>
              </div>
              {(lastFailedQuery || query.trim()) && (
                <button
                  type="button"
                  onClick={() => handleRun(lastFailedQuery ?? query)}
                  disabled={isGenerating}
                  className="min-h-[38px] px-3.5 rounded-lg bg-[var(--orbit-surface)] hover:bg-[var(--orbit-hover)] border border-[var(--orbit-danger-border)] text-xs font-medium text-[var(--orbit-text)] inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer transition-colors disabled:opacity-50"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t.research.retryResearch}</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 2-Pane Executive Studio Workspace */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-7 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-start">
          {/* Left Sticky History Rail */}
          <aside className="hidden lg:block lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6 h-[calc(100vh-4rem)] max-h-[680px]">
            <ResearchHistoryPanel
              t={t}
              briefs={briefs}
              activeBriefId={activeBrief?.id ?? null}
              onSelectBrief={handleSelectBrief}
              onDeleteBrief={onDeleteBrief}
            />
          </aside>

          {/* Main Editorial Brief Reader */}
          <div className="lg:col-span-8 xl:col-span-9 min-w-0">
            {isGenerating && pendingMeta ? (
              <div
                role="status"
                aria-live="polite"
                className="p-6 sm:p-8 rounded-2xl orbit-surface space-y-5"
              >
                <div className="flex items-start gap-3">
                  <Loader2 className="w-5 h-5 text-[var(--orbit-accent-soft)] animate-spin shrink-0 mt-0.5" />
                  <div className="min-w-0 space-y-1">
                    <div className="text-xs font-medium text-[var(--orbit-accent-soft)]">
                      {pendingMeta.depth === 'deep' ? t.research.depthDeep : t.research.depthBrief} ·{' '}
                      {t.research.generating}
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-semibold text-[var(--orbit-text)] leading-snug break-words">
                      {pendingMeta.query}
                    </h2>
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="h-3.5 rounded-md orbit-skeleton w-11/12" />
                  <div className="h-3.5 rounded-md orbit-skeleton w-full" />
                  <div className="h-3.5 rounded-md orbit-skeleton w-4/5" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                  <div className="h-24 rounded-xl orbit-skeleton border border-[var(--orbit-border)]" />
                  <div className="h-24 rounded-xl orbit-skeleton border border-[var(--orbit-border)]" />
                </div>
              </div>
            ) : !activeBrief ? (
              <div className="p-8 sm:p-12 rounded-2xl orbit-surface text-start space-y-3">
                <span className="w-11 h-11 rounded-2xl bg-[var(--orbit-accent-tint)] flex items-center justify-center">
                  <Search className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
                </span>
                <h2 className="font-display text-xl font-semibold text-[var(--orbit-text)]">
                  {t.research.emptyTitle}
                </h2>
                <p className="text-sm text-[var(--orbit-text-muted)] max-w-md leading-relaxed">
                  {t.research.emptySub}
                </p>
              </div>
            ) : (
              <article className="rounded-2xl orbit-surface overflow-hidden">
                {/* Editorial Memo Header */}
                <header className="px-5 pt-6 pb-0 sm:px-8 sm:pt-8 bg-[var(--orbit-surface-subtle)] border-b border-[var(--orbit-border)] space-y-5">
                  <div>
                    <div className="text-xs text-[var(--orbit-text-muted)] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium text-[var(--orbit-text-secondary)]">
                        {t.research.scopes[activeBrief.scope]}
                      </span>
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
                          <span className="text-[var(--orbit-accent-soft)] font-medium">
                            {t.research.demoBadge}
                          </span>
                        </>
                      ) : activeBrief.source === 'gemini' ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-[var(--orbit-accent-soft)] font-medium">
                            {t.research.liveBadge}
                          </span>
                        </>
                      ) : null}
                    </div>
                    <h2 className="mt-2.5 font-display text-xl sm:text-[26px] font-semibold text-[var(--orbit-text)] leading-[1.2] tracking-tight">
                      {activeBrief.query}
                    </h2>
                  </div>

                  {activeBrief.source === 'demo' && !demoNotice && (
                    <div
                      role="status"
                      className="rounded-xl bg-[var(--orbit-info-bg)] border border-[var(--orbit-info-border)] px-3.5 py-2.5 text-xs sm:text-sm text-[var(--orbit-info-text)] flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 text-[var(--orbit-info-accent)] shrink-0 mt-0.5" />
                      <span>{t.research.demoBriefNotice}</span>
                    </div>
                  )}

                  {/* Brief Actions */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleSaveBrief(activeBrief.id)}
                      className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer orbit-focus-ring ${
                        activeBrief.saved
                          ? 'bg-[var(--orbit-accent-tint)] border-[var(--orbit-accent)] text-[var(--orbit-accent-soft)]'
                          : 'orbit-btn-secondary'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{activeBrief.saved ? t.research.savedBrief : t.research.saveBrief}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportMarkdown(activeBrief)}
                      className="min-h-[38px] px-3.5 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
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
                      className="min-h-[38px] px-3.5 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
                    >
                      {tasksSentId === activeBrief.id ? (
                        <Check className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)]" />
                      ) : (
                        <CheckSquare className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {tasksSentId === activeBrief.id
                          ? t.research.sentToTasks
                          : t.research.turnIntoTasks}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDiscussInChat(activeBrief.query)}
                      className="min-h-[38px] px-3.5 rounded-xl orbit-btn-secondary text-xs font-medium text-[var(--orbit-accent-soft)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer orbit-focus-ring"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{t.research.askAssistant}</span>
                    </button>
                  </div>

                  {/* Editorial Underline Section Tabs */}
                  <div
                    role="tablist"
                    aria-label={t.research.title}
                    className="flex items-center gap-5 overflow-x-auto max-w-full pt-1"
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
                          className={`pb-3 text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer orbit-focus-ring rounded-t-sm ${
                            selected
                              ? 'border-[var(--orbit-accent)] text-[var(--orbit-text)]'
                              : 'border-transparent text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>
                </header>

                {/* Document Body */}
                <div className="p-5 sm:p-8 space-y-7">
                  {/* 1. Overview */}
                  {showSection('overview') && (
                    <section aria-labelledby="section-overview">
                      <h3
                        id="section-overview"
                        className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-2.5"
                      >
                        {t.research.executiveSummary}
                      </h3>
                      <p className="text-[15px] leading-[1.78] text-[var(--orbit-text-secondary)]">
                        {activeBrief.summary}
                      </p>
                    </section>
                  )}

                  {/* 2. Key Findings */}
                  {showSection('findings') && (
                    <section
                      aria-labelledby="section-findings"
                      className={activeSection === 'all' ? 'pt-6 border-t border-[var(--orbit-border)]' : ''}
                    >
                      <h3
                        id="section-findings"
                        className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-3"
                      >
                        {t.research.keyFindings}
                      </h3>
                      <ol className="divide-y divide-[var(--orbit-border)] border-y border-[var(--orbit-border)]">
                        {activeBrief.findings.map((finding, idx) => (
                          <li
                            key={idx}
                            className="py-3.5 flex items-start gap-3.5 text-sm sm:text-[15px] leading-[1.68] text-[var(--orbit-text-secondary)]"
                          >
                            <span className="font-mono tabular-nums text-xs font-semibold text-[var(--orbit-accent-soft)] pt-1 shrink-0 w-5">
                              0{idx + 1}
                            </span>
                            <span>{finding}</span>
                          </li>
                        ))}
                      </ol>
                    </section>
                  )}

                  {/* 3. Analysis */}
                  {showSection('analysis') && (
                    <section
                      aria-labelledby="section-analysis"
                      className={`space-y-5 ${
                        activeSection === 'all' ? 'pt-6 border-t border-[var(--orbit-border)]' : ''
                      }`}
                    >
                      <div>
                        <h3
                          id="section-analysis"
                          className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-2.5"
                        >
                          {t.research.analysisTitle}
                        </h3>
                        {activeBrief.analysis?.trim() && (
                          <p className="text-[15px] leading-[1.78] text-[var(--orbit-text-secondary)]">
                            {activeBrief.analysis}
                          </p>
                        )}
                      </div>

                      {activeBrief.comparison.length > 0 && (
                        <div>
                          <h4 className="text-xs font-semibold text-[var(--orbit-text-muted)] mb-3">
                            {t.research.comparisonTitle}
                          </h4>

                          {/* Mobile stacked cards */}
                          <div className="sm:hidden space-y-3">
                            {activeBrief.comparison.map((row, idx) => (
                              <div
                                key={idx}
                                className="p-4 rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] space-y-2.5"
                              >
                                <div
                                  dir="auto"
                                  className="text-sm font-semibold text-[var(--orbit-text)] leading-[1.6]"
                                >
                                  {row.dimension}
                                </div>
                                <div className="grid grid-cols-1 gap-2.5 text-xs leading-[1.65]">
                                  <div className="flex flex-col gap-0.5">
                                    <span className="text-[var(--orbit-text-muted)]">
                                      {t.research.colPrimary}
                                    </span>
                                    <span
                                      dir="auto"
                                      className="text-[var(--orbit-accent-soft)] break-words"
                                    >
                                      {row.primaryOption}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-0.5">
                                    <span className="text-[var(--orbit-text-muted)]">
                                      {t.research.colAlternative}
                                    </span>
                                    <span
                                      dir="auto"
                                      className="text-[var(--orbit-text-secondary)] break-words"
                                    >
                                      {row.alternativeOption}
                                    </span>
                                  </div>
                                  <div className="flex flex-col gap-0.5 pt-2 border-t border-[var(--orbit-border)]">
                                    <span className="text-[var(--orbit-text-muted)]">
                                      {t.research.colNote}
                                    </span>
                                    <span
                                      dir="auto"
                                      className="text-[var(--orbit-text-secondary)] break-words"
                                    >
                                      {row.note}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Desktop structured table */}
                          <div className="hidden sm:block overflow-x-auto rounded-xl border border-[var(--orbit-border)]">
                            <table
                              dir={isRtl ? 'rtl' : 'ltr'}
                              className="w-full min-w-[600px] text-start border-collapse"
                            >
                              <thead>
                                <tr className="border-b border-[var(--orbit-border-strong)] bg-[var(--orbit-surface-subtle)] text-xs text-[var(--orbit-text-muted)]">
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
                              <tbody className="divide-y divide-[var(--orbit-border)] text-sm leading-[1.7] bg-[var(--orbit-bg)]">
                                {activeBrief.comparison.map((row, idx) => (
                                  <tr
                                    key={idx}
                                    className="hover:bg-[var(--orbit-hover)]/40 transition-colors"
                                  >
                                    <td
                                      dir="auto"
                                      className="py-3.5 px-4 font-medium text-[var(--orbit-text)] align-top text-start break-words"
                                    >
                                      {row.dimension}
                                    </td>
                                    <td
                                      dir="auto"
                                      className="py-3.5 px-4 text-[var(--orbit-accent-soft)] align-top text-start break-words"
                                    >
                                      {row.primaryOption}
                                    </td>
                                    <td
                                      dir="auto"
                                      className="py-3.5 px-4 text-[var(--orbit-text-secondary)] align-top text-start break-words"
                                    >
                                      {row.alternativeOption}
                                    </td>
                                    <td
                                      dir="auto"
                                      className="py-3.5 px-4 text-[var(--orbit-text-secondary)] align-top text-start break-words"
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
                      className={activeSection === 'all' ? 'pt-6 border-t border-[var(--orbit-border)]' : ''}
                    >
                      <h3
                        id="section-sources"
                        className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-3"
                      >
                        {t.research.sourcesTitle}
                      </h3>
                      {activeBrief.insufficientSourcesNotice && activeBrief.sources.length > 0 && (
                        <div
                          role="status"
                          className="mb-3 rounded-xl bg-[var(--orbit-info-bg)] border border-[var(--orbit-info-border)] px-4 py-3 text-xs sm:text-sm text-[var(--orbit-info-text)] leading-[1.65] flex items-start gap-2.5"
                        >
                          <AlertCircle className="w-4 h-4 text-[var(--orbit-info-accent)] shrink-0 mt-0.5" />
                          <div>
                            <div className="font-medium text-[var(--orbit-text)]">
                              {t.research.insufficientSourcesTitle}
                            </div>
                            <p className="mt-0.5">{activeBrief.insufficientSourcesNotice}</p>
                          </div>
                        </div>
                      )}
                      {activeBrief.sources.length === 0 ? (
                        <div
                          role="status"
                          className="rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] px-4 py-4 text-sm text-[var(--orbit-text-muted)] leading-[1.65] flex items-start gap-2.5"
                        >
                          <AlertCircle className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0 mt-1" />
                          <span>
                            {activeBrief.insufficientSourcesNotice || t.research.noSourcesFound}
                          </span>
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            {activeBrief.sources.map((src, idx) => {
                              const doiHref = getSafeDoiUrl(src.doi, src.doiUrl);
                              const originalHref = isSafeExternalUrl(src.originalUrl)
                                ? src.originalUrl
                                : null;
                              const validUrl =
                                originalHref ?? (isSafeExternalUrl(src.url) ? src.url : doiHref);
                              const typeLabel = src.sourceType
                                ? t.research.sourceTypes[src.sourceType]
                                : null;
                              const studyLabel =
                                src.studyType && src.studyType !== 'unknown'
                                  ? t.research.studyTypeLabels[src.studyType]
                                  : null;
                              const hasSeparateOriginal = Boolean(
                                originalHref && doiHref && originalHref !== doiHref
                              );
                              return (
                                <div
                                  key={src.id}
                                  className="p-4 rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] space-y-2.5 flex flex-col justify-between"
                                >
                                  <div className="space-y-1.5 min-w-0">
                                    {validUrl ? (
                                      <a
                                        href={validUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        dir="auto"
                                        className="text-sm font-medium text-[var(--orbit-accent-soft)] hover:underline leading-snug inline-flex items-start gap-1.5 break-words"
                                      >
                                        <span className="font-mono tabular-nums text-xs opacity-80 shrink-0 mt-0.5">
                                          [{idx + 1}]
                                        </span>
                                        <span className="break-words">{src.title}</span>
                                        <ExternalLink className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                                      </a>
                                    ) : (
                                      <div
                                        dir="auto"
                                        className="text-sm font-medium text-[var(--orbit-text)] leading-snug break-words"
                                      >
                                        <span className="font-mono tabular-nums text-xs text-[var(--orbit-text-muted)] me-1.5">
                                          [{idx + 1}]
                                        </span>
                                        {src.title}
                                      </div>
                                    )}
                                    <div className="text-xs text-[var(--orbit-text-muted)] leading-relaxed">
                                      <span dir="auto">{src.publisher}</span> ·{' '}
                                      <span className="font-mono tabular-nums">{src.year}</span>
                                      {typeLabel && <> · {typeLabel}</>}
                                      {studyLabel && <> · {studyLabel}</>}
                                      {src.evidenceTier && (
                                        <>
                                          {' · '}
                                          <span
                                            className={
                                              src.evidenceTier === 'direct'
                                                ? 'text-[var(--orbit-accent-soft)]'
                                                : 'text-[var(--orbit-text-secondary)]'
                                            }
                                          >
                                            {t.research.evidenceTierLabels[src.evidenceTier]}
                                          </span>
                                        </>
                                      )}
                                      {src.recency && src.recency !== 'recent' && (
                                        <> · {t.research.recencyLabels[src.recency]}</>
                                      )}
                                    </div>
                                    {src.authors && src.authors.length > 0 && (
                                      <div
                                        dir="auto"
                                        className="text-xs text-[var(--orbit-text-secondary)] leading-relaxed"
                                      >
                                        {src.authors.join(', ')}
                                      </div>
                                    )}
                                    {(src.doiVerification === 'metadata_mismatch' ||
                                      src.doiVerification === 'not_found') && (
                                      <div className="text-[11px] text-[var(--orbit-danger)] leading-relaxed">
                                        {t.research.doiMismatchLabel}
                                        {src.doiMismatchFields && src.doiMismatchFields.length > 0
                                          ? `: ${src.doiMismatchFields
                                              .map((f) => t.research.metadataFieldLabels[f])
                                              .join(', ')}`
                                          : ''}
                                      </div>
                                    )}
                                    {src.uncertainFields && src.uncertainFields.length > 0 && (
                                      <div className="text-[11px] text-[var(--orbit-warning-accent)] leading-relaxed">
                                        {t.research.uncertainMetadataLabel}:{' '}
                                        {src.uncertainFields
                                          .map((f) => t.research.metadataFieldLabels[f])
                                          .join(', ')}
                                      </div>
                                    )}
                                    {src.missingFields && src.missingFields.length > 0 && (
                                      <div className="text-[11px] text-[var(--orbit-text-muted)] leading-relaxed">
                                        {t.research.missingMetadataLabel}:{' '}
                                        {src.missingFields
                                          .map((f) => t.research.metadataFieldLabels[f])
                                          .join(', ')}
                                      </div>
                                    )}
                                    {src.relevance && (
                                      <p
                                        dir="auto"
                                        className="text-xs leading-[1.65] text-[var(--orbit-text-muted)]"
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
                                          className="text-[11px] font-medium text-[var(--orbit-accent-soft)] hover:underline inline-flex items-center gap-1.5 max-w-full"
                                        >
                                          <span dir="ltr" className="truncate font-mono">
                                            DOI: {src.doi}
                                          </span>
                                          <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                        </a>
                                      ) : validUrl ? (
                                        <a
                                          href={validUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[11px] font-medium text-[var(--orbit-accent-soft)] hover:underline inline-flex items-center gap-1.5 max-w-full"
                                        >
                                          <span dir="ltr" className="truncate font-mono">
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
                                          className="text-[11px] font-medium text-[var(--orbit-accent-soft)] hover:underline inline-flex items-center gap-1"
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
                            <p className="mt-3 text-xs text-[var(--orbit-text-muted)]">
                              {t.research.verifiedSourcesNote}
                            </p>
                          )}
                        </>
                      )}
                      {activeBrief.sourceDiagnostics && (
                        <details className="mt-4 rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] group">
                          <summary className="px-4 py-2.5 text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] cursor-pointer select-none list-none flex items-center justify-between gap-2 orbit-focus-ring rounded-xl">
                            <span>{t.research.diagnosticsToggle}</span>
                            <span className="font-mono tabular-nums text-[11px] text-[var(--orbit-text-muted)]">
                              {activeBrief.sourceDiagnostics.accepted.total}/{activeBrief.sourceDiagnostics.found.total}
                            </span>
                          </summary>
                          <div
                            dir="auto"
                            className="px-4 pb-3 pt-2 border-t border-[var(--orbit-border)] text-[11px] text-[var(--orbit-text-muted)] leading-[1.6] space-y-1"
                          >
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span className="font-medium text-[var(--orbit-text-secondary)]">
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
                              <div className="text-[var(--orbit-warning-accent)]">
                                {activeBrief.sourceDiagnostics.providers
                                  .filter((p) => p.status === 'rate_limited')
                                  .map((p) => `${p.name} (${t.research.diagnostics.rateLimited})`)
                                  .join(' · ')}
                              </div>
                            )}
                          </div>
                        </details>
                      )}
                    </section>
                  )}

                  {/* Follow-Up Questions */}
                  {activeSection === 'all' && activeBrief.followUps.length > 0 && (
                    <section className="pt-6 border-t border-[var(--orbit-border)]">
                      <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-3">
                        {t.research.followUpsTitle}
                      </h3>
                      <div className="divide-y divide-[var(--orbit-border)] rounded-xl border border-[var(--orbit-border)] overflow-hidden">
                        {activeBrief.followUps.map((fq, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => handleRun(fq)}
                            disabled={isGenerating}
                            className="group w-full min-h-[46px] text-start py-3 px-4 bg-[var(--orbit-bg)] hover:bg-[var(--orbit-elevated)] disabled:opacity-50 text-sm text-[var(--orbit-text)] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                          >
                            <span>{fq}</span>
                            <ArrowRight
                              className={`w-4 h-4 text-[var(--orbit-text-muted)] group-hover:text-[var(--orbit-accent-soft)] shrink-0 ${
                                isRtl ? 'scale-x-[-1]' : ''
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </article>
            )}
          </div>
        </div>
      </div>

      <OrbitDialog
        open={isHistoryOpen}
        onClose={() => setIsHistoryOpen(false)}
        title={t.research.recentBriefs}
        closeLabel={t.common.close}
        variant="sheet"
      >
        <div className="min-h-[45dvh]">
          <ResearchHistoryPanel
            t={t}
            briefs={briefs}
            activeBriefId={activeBrief?.id ?? null}
            onSelectBrief={handleSelectBrief}
            onDeleteBrief={onDeleteBrief}
            onClose={() => setIsHistoryOpen(false)}
            hideHeader
          />
        </div>
      </OrbitDialog>
    </div>
  );
}
