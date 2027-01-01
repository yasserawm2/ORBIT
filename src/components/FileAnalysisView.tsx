import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CheckSquare,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageSquare,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { TranslationSchema } from '../data/translations';
import { AnalyzedFile, Language } from '../types/orbit';
import { analyzeFileContent, formatBytes } from '../utils/fileAnalysis';
import { OrbitDialog } from './OrbitDialog';

interface FileAnalysisViewProps {
  t: TranslationSchema;
  language: Language;
  files: AnalyzedFile[];
  onAddFile: (file: AnalyzedFile) => void;
  onDeleteFile: (id: string) => void;
  onLoadSamples: () => void;
  onExtractTasks: (items: string[], source: string) => void;
  onAskAboutFile: (fileId: string, prompt?: string) => void;
}

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'csv', 'json', 'js', 'ts', 'tsx', 'jsx', 'html', 'css', 'xml', 'yaml', 'yml', 'sql', 'py',
]);

const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

export function FileAnalysisView({
  t,
  language,
  files,
  onAddFile,
  onDeleteFile,
  onLoadSamples,
  onExtractTasks,
  onAskAboutFile,
}: FileAnalysisViewProps) {
  const [selectedId, setSelectedId] = useState<string | null>(files[0]?.id ?? null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [pendingDeleteFileId, setPendingDeleteFileId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activeFile = files.find((f) => f.id === selectedId) ?? files[0] ?? null;

  const confirmDelete = () => {
    if (!pendingDeleteFileId) return;
    const fileId = pendingDeleteFileId;
    if (selectedId === fileId) {
      const remaining = files.filter((f) => f.id !== fileId);
      setSelectedId(remaining[0]?.id ?? null);
    }
    onDeleteFile(fileId);
    setPendingDeleteFileId(null);
  };

  const processFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadNotice(null);
    const items = Array.from(fileList);
    let pending = items.length;
    let hadError = false;
    let succeededCount = 0;

    setIsAnalyzing(true);
    const finishOne = (ok: boolean, errText?: string) => {
      pending -= 1;
      if (ok) succeededCount += 1;
      else hadError = true;
      if (errText) {
        setUploadNotice({ kind: 'error', text: errText });
      }
      if (pending <= 0) {
        setIsAnalyzing(false);
        if (!hadError && succeededCount > 0) {
          setUploadNotice({ kind: 'success', text: t.files.uploadSuccess });
        }
      }
    };

    items.forEach((file) => {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      const isText =
        file.type.startsWith('text/') ||
        TEXT_EXTENSIONS.has(ext) ||
        file.type === 'application/json';
      if (isText) {
        if (file.size > MAX_TEXT_FILE_BYTES) {
          finishOne(false, t.files.uploadErrorSize);
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          const text = typeof reader.result === 'string' ? reader.result : '';
          const analyzed = analyzeFileContent(file.name, file.size, text, language);
          onAddFile(analyzed);
          setSelectedId(analyzed.id);
          finishOne(true);
        };
        reader.onerror = () => {
          finishOne(false, t.files.uploadErrorRead);
        };
        reader.readAsText(file);
      } else {
        const analyzed = analyzeFileContent(file.name, file.size, null, language);
        onAddFile(analyzed);
        setSelectedId(analyzed.id);
        finishOne(true);
      }
    });
  };

  const renderIcon = (ext: string) => {
    if (ext === 'csv') return <FileSpreadsheet className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />;
    if (['json', 'js', 'ts', 'tsx', 'html', 'css', 'py'].includes(ext)) {
      return <FileCode2 className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />;
    }
    return <FileText className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />;
  };

  return (
    <div className="w-full min-w-0 animate-fade-up">
      {/* Phase 2 Full-Width Workbench Header Band */}
      <section className="orbit-section-band">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <span className="hidden sm:flex w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] items-center justify-center shrink-0 mt-0.5">
                <FileText className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
              </span>
              <div className="min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--orbit-text)]">
                  {t.files.title}
                </h1>
                <p className="mt-1 text-sm text-[var(--orbit-text-secondary)]">{t.files.subtitle}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onLoadSamples}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium whitespace-nowrap self-start sm:self-auto cursor-pointer orbit-focus-ring"
            >
              {t.files.loadSamples}
            </button>
          </div>

          {/* Calm Inline Privacy Strip */}
          <div className="flex items-start gap-2.5 text-xs text-[var(--orbit-text-secondary)] leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0 mt-0.5" />
            <span>{t.files.localOnlyNotice}</span>
          </div>

          {/* Refined Drop Zone Banner */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              processFiles(e.dataTransfer.files);
            }}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className={`p-5 sm:p-6 rounded-2xl border border-dashed transition-colors cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 orbit-focus-ring ${
              isDragging
                ? 'bg-[var(--orbit-accent-tint)] border-[var(--orbit-accent)]'
                : 'bg-[var(--orbit-surface)] border-[var(--orbit-border-strong)] hover:border-[var(--orbit-accent)] hover:bg-[var(--orbit-elevated)]'
            }`}
          >
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[var(--orbit-accent-tint)] flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
              </div>
              <div>
                <div className="text-sm sm:text-[15px] font-semibold text-[var(--orbit-text)]">
                  {t.files.uploadTitle}
                </div>
                <p className="mt-1 text-xs text-[var(--orbit-text-muted)]">{t.files.uploadHint}</p>
              </div>
            </div>
            <span className="min-h-[40px] px-4 py-2 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center whitespace-nowrap shrink-0">
              {t.files.browseFiles}
            </span>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                processFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {/* Upload Loading / Success / Error Feedback */}
          {isAnalyzing && (
            <div
              role="status"
              className="rounded-xl bg-[var(--orbit-info-bg)] border border-[var(--orbit-info-border)] px-4 py-3 text-sm text-[var(--orbit-info-text)] flex items-center gap-2.5"
            >
              <Loader2 className="w-4 h-4 animate-spin text-[var(--orbit-info-accent)] shrink-0" />
              <span>{t.files.analyzing}</span>
            </div>
          )}
          {!isAnalyzing && uploadNotice && (
            <div
              role={uploadNotice.kind === 'error' ? 'alert' : 'status'}
              className={`rounded-xl border px-4 py-3 text-sm flex items-start justify-between gap-3 ${
                uploadNotice.kind === 'error'
                  ? 'bg-[var(--orbit-danger-bg)] border-[var(--orbit-danger-border)] text-[var(--orbit-danger-text)]'
                  : 'bg-[var(--orbit-success-bg)] border-[var(--orbit-success-border)] text-[var(--orbit-success-text)]'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {uploadNotice.kind === 'error' ? (
                  <AlertCircle className="w-4 h-4 text-[var(--orbit-danger)] shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-[var(--orbit-success)] shrink-0 mt-0.5" />
                )}
                <span>{uploadNotice.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setUploadNotice(null)}
                className="p-0.5 opacity-75 hover:opacity-100 shrink-0 cursor-pointer"
                aria-label={t.common.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 2-Pane Library & Inspector Workspace */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-7 sm:py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-start">
          {/* Left Sticky Library Rail */}
          <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-6 min-w-0">
            <div className="rounded-2xl orbit-surface overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[var(--orbit-border)] flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--orbit-text)]">
                  {t.files.libraryTitle}
                </span>
                <span className="text-xs font-mono tabular-nums text-[var(--orbit-text-muted)]">
                  {files.length}
                </span>
              </div>

              {files.length === 0 ? (
                <div className="p-5 text-xs leading-relaxed text-[var(--orbit-text-muted)]">
                  {t.files.emptyLibrary}
                </div>
              ) : (
                <div className="divide-y divide-[var(--orbit-border)] max-h-[540px] overflow-y-auto orbit-scrollbar">
                  {files.map((file) => {
                    const selected = activeFile?.id === file.id;
                    return (
                      <div
                        key={file.id}
                        className={`relative px-4 py-3 transition-colors flex items-center justify-between gap-2 ${
                          selected ? 'bg-[var(--orbit-accent-tint)]' : 'hover:bg-[var(--orbit-elevated)]'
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
                          onClick={() => setSelectedId(file.id)}
                          className="flex-1 flex items-center gap-3 text-start min-w-0 cursor-pointer py-0.5 orbit-focus-ring rounded-md"
                        >
                          {renderIcon(file.extension)}
                          <div className="min-w-0">
                            <div className="text-[13.5px] font-medium text-[var(--orbit-text)] truncate">
                              {file.name}
                            </div>
                            <div className="text-[11px] text-[var(--orbit-text-muted)] font-mono tabular-nums mt-0.5">
                              {file.extension.toUpperCase()} · {formatBytes(file.sizeBytes)}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteFileId(file.id)}
                          className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] hover:bg-[var(--orbit-hover)] shrink-0 cursor-pointer orbit-focus-ring"
                          aria-label={t.files.deleteFile}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>

          {/* Right Architectural File Inspector */}
          <div className="lg:col-span-8 xl:col-span-9 min-w-0">
            {!activeFile ? (
              <div className="p-8 sm:p-12 rounded-2xl orbit-surface text-start space-y-4">
                <div className="w-11 h-11 rounded-2xl bg-[var(--orbit-accent-tint)] flex items-center justify-center">
                  <FileText className="w-5 h-5 text-[var(--orbit-accent-soft)]" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-xl font-semibold text-[var(--orbit-text)]">
                    {t.files.emptyInspectorTitle}
                  </h2>
                  <p className="text-sm text-[var(--orbit-text-muted)] max-w-lg leading-relaxed">
                    {t.files.emptyLibrary}
                  </p>
                </div>
                <p className="font-mono text-[11px] text-[var(--orbit-text-muted)] tracking-wide" dir="ltr">
                  {t.files.supportedFormats}
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="min-h-[40px] px-4 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center gap-2 cursor-pointer orbit-focus-ring"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{t.files.browseFiles}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLoadSamples}
                    className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-2 cursor-pointer orbit-focus-ring"
                  >
                    <span>{t.files.loadSamples}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl orbit-surface overflow-hidden">
                {/* Inspector Header */}
                <div className="px-5 py-5 sm:px-7 sm:py-6 bg-[var(--orbit-surface-subtle)] border-b border-[var(--orbit-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <span className="w-10 h-10 rounded-xl bg-[var(--orbit-accent-tint)] flex items-center justify-center shrink-0">
                      {renderIcon(activeFile.extension)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-[var(--orbit-text-muted)] tabular-nums">
                        {activeFile.extension.toUpperCase()} · {formatBytes(activeFile.sizeBytes)} ·{' '}
                        {activeFile.uploadedAt.split('T')[0]}
                      </div>
                      <h2 className="mt-1 font-display text-lg sm:text-xl font-semibold text-[var(--orbit-text)] break-words">
                        {activeFile.name}
                      </h2>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onAskAboutFile(activeFile.id)}
                      className="min-h-[38px] px-4 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer orbit-focus-ring"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>{t.files.askAboutFile}</span>
                    </button>
                  </div>
                </div>

                {!activeFile.isReadableText ? (
                  <div className="p-6 sm:p-8">
                    <p className="text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
                      {t.files.binaryNotice}
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Hairline-divided 4-Metric KPI Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--orbit-border)] border-b border-[var(--orbit-border)]">
                      <div className="bg-[var(--orbit-surface)] px-5 py-4">
                        <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[var(--orbit-text)] leading-none">
                          {activeFile.wordCount.toLocaleString()}
                        </div>
                        <div className="text-xs text-[var(--orbit-text-muted)] mt-1.5">
                          {t.files.words}
                        </div>
                      </div>
                      <div className="bg-[var(--orbit-surface)] px-5 py-4">
                        <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[var(--orbit-text)] leading-none">
                          {activeFile.lineCount.toLocaleString()}
                        </div>
                        <div className="text-xs text-[var(--orbit-text-muted)] mt-1.5">
                          {t.files.lines}
                        </div>
                      </div>
                      <div className="bg-[var(--orbit-surface)] px-5 py-4">
                        <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[var(--orbit-text)] leading-none">
                          {activeFile.charCount.toLocaleString()}
                        </div>
                        <div className="text-xs text-[var(--orbit-text-muted)] mt-1.5">
                          {t.files.characters}
                        </div>
                      </div>
                      <div className="bg-[var(--orbit-surface)] px-5 py-4">
                        <div className="font-display text-2xl sm:text-[28px] font-semibold tabular-nums text-[var(--orbit-text)] leading-none">
                          {activeFile.readingMinutes} {t.files.minShort}
                        </div>
                        <div className="text-xs text-[var(--orbit-text-muted)] mt-1.5">
                          {t.files.readTime}
                        </div>
                      </div>
                    </div>

                    <div className="p-5 sm:p-7 space-y-7">
                      {/* Summary Highlights */}
                      <section>
                        <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-3">
                          {t.files.summaryTitle}
                        </h3>
                        <ul className="space-y-2.5 ps-5 list-disc marker:text-[var(--orbit-accent-soft)] text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
                          {activeFile.summaryBullets.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      </section>

                      {/* CSV Profile Table */}
                      {activeFile.csvStats && (
                        <section className="pt-6 border-t border-[var(--orbit-border)]">
                          <div className="flex items-center justify-between gap-2 mb-3">
                            <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)]">
                              {t.files.tableStatsTitle}
                            </h3>
                            <span className="text-xs font-mono tabular-nums text-[var(--orbit-text-muted)]">
                              {activeFile.csvStats.rowCount} {t.files.rowsLabel} ·{' '}
                              {activeFile.csvStats.columnCount} {t.files.columnsLabel}
                            </span>
                          </div>

                          <div className="sm:hidden space-y-2.5">
                            {activeFile.csvStats.columns.map((col) => (
                              <div
                                key={col.name}
                                className="p-3.5 rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] space-y-1.5 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-sm font-medium text-[var(--orbit-text)] truncate">
                                    {col.name}
                                  </span>
                                  <span className="text-[var(--orbit-text-muted)] shrink-0">
                                    {col.type === 'numeric' ? t.files.numericType : t.files.textType}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--orbit-text-secondary)] font-mono tabular-nums">
                                  <span>
                                    {t.files.uniqueHeader}: {col.uniqueCount}
                                  </span>
                                  {col.type === 'numeric' && (
                                    <>
                                      <span>
                                        {t.files.rangeHeader}: {col.min}–{col.max}
                                      </span>
                                      <span className="text-[var(--orbit-accent-soft)]">
                                        {t.files.avgHeader}: {col.avg}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="hidden sm:block overflow-x-auto rounded-xl border border-[var(--orbit-border)]">
                            <table className="w-full text-start border-collapse">
                              <thead>
                                <tr className="border-b border-[var(--orbit-border-strong)] bg-[var(--orbit-surface-subtle)] text-xs text-[var(--orbit-text-muted)]">
                                  <th className="py-2.5 px-4 font-semibold text-start">{t.files.colHeader}</th>
                                  <th className="py-2.5 px-4 font-semibold text-start">{t.files.typeHeader}</th>
                                  <th className="py-2.5 px-4 font-semibold text-end">{t.files.uniqueHeader}</th>
                                  <th className="py-2.5 px-4 font-semibold text-end">{t.files.rangeHeader}</th>
                                  <th className="py-2.5 px-4 font-semibold text-end">{t.files.avgHeader}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--orbit-border)] text-sm bg-[var(--orbit-bg)]">
                                {activeFile.csvStats.columns.map((col) => (
                                  <tr key={col.name} className="hover:bg-[var(--orbit-hover)]/40 transition-colors">
                                    <td className="py-3 px-4 font-medium text-[var(--orbit-text)]">
                                      {col.name}
                                    </td>
                                    <td className="py-3 px-4 text-xs text-[var(--orbit-text-muted)]">
                                      {col.type === 'numeric' ? t.files.numericType : t.files.textType}
                                    </td>
                                    <td className="py-3 px-4 font-mono tabular-nums text-end text-[var(--orbit-text-secondary)]">
                                      {col.uniqueCount}
                                    </td>
                                    <td className="py-3 px-4 font-mono tabular-nums text-end text-[var(--orbit-text-secondary)]">
                                      {col.type === 'numeric' ? `${col.min}–${col.max}` : '—'}
                                    </td>
                                    <td className="py-3 px-4 font-mono tabular-nums text-end text-[var(--orbit-accent-soft)]">
                                      {col.type === 'numeric' ? col.avg : '—'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </section>
                      )}

                      {/* JSON Schema */}
                      {activeFile.jsonStats && (
                        <section className="pt-6 border-t border-[var(--orbit-border)]">
                          <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-2">
                            {t.files.jsonSchemaTitle}
                          </h3>
                          <p className="text-xs text-[var(--orbit-text-muted)] mb-2.5">
                            {activeFile.jsonStats.topLevelType} · {activeFile.jsonStats.keyCount}{' '}
                            {t.files.keysLabel}
                          </p>
                          <div
                            className="flex flex-wrap gap-2 font-mono text-xs text-[var(--orbit-accent-soft)]"
                            dir="ltr"
                          >
                            {activeFile.jsonStats.keys.map((k) => (
                              <span
                                key={k}
                                className="px-2.5 py-1 rounded-lg bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)]"
                              >
                                {k}
                              </span>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* Keywords */}
                      {activeFile.topKeywords.length > 0 && (
                        <section className="pt-6 border-t border-[var(--orbit-border)]">
                          <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-2.5">
                            {t.files.keywordsTitle}
                          </h3>
                          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-[var(--orbit-text-secondary)]">
                            {activeFile.topKeywords.map((kw) => (
                              <span key={kw.term}>
                                {kw.term}{' '}
                                <span className="font-mono text-xs tabular-nums text-[var(--orbit-text-muted)]">
                                  ({kw.count})
                                </span>
                              </span>
                            ))}
                          </div>
                        </section>
                      )}

                      {/* Action Items */}
                      <section className="pt-6 border-t border-[var(--orbit-border)]">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)]">
                            {t.files.actionItemsTitle}
                          </h3>
                          <button
                            type="button"
                            onClick={() => onExtractTasks(activeFile.actionItems, activeFile.name)}
                            className="min-h-[36px] px-3.5 rounded-xl orbit-btn-secondary text-xs font-medium text-[var(--orbit-accent-soft)] inline-flex items-center gap-1.5 cursor-pointer orbit-focus-ring"
                          >
                            <CheckSquare className="w-3.5 h-3.5" />
                            <span>{t.files.extractTasks}</span>
                          </button>
                        </div>
                        <ul className="divide-y divide-[var(--orbit-border)] rounded-xl border border-[var(--orbit-border)] bg-[var(--orbit-surface-subtle)] text-sm text-[var(--orbit-text-secondary)] overflow-hidden">
                          {activeFile.actionItems.map((item, i) => (
                            <li key={i} className="py-3 px-4 flex items-start gap-3">
                              <span className="font-mono tabular-nums text-xs font-semibold text-[var(--orbit-accent-soft)] pt-0.5 shrink-0">
                                0{i + 1}
                              </span>
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </section>

                      {/* Suggested Prompts */}
                      <section className="pt-6 border-t border-[var(--orbit-border)]">
                        <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-2.5">
                          {t.files.suggestedQuestions}
                        </h3>
                        <div className="flex flex-wrap gap-2">
                          {activeFile.suggestedQuestions.map((q) => (
                            <button
                              key={q}
                              type="button"
                              onClick={() => onAskAboutFile(activeFile.id, q)}
                              className="min-h-[36px] px-3.5 py-1.5 rounded-xl orbit-btn-secondary text-xs font-medium text-[var(--orbit-text)] transition-colors cursor-pointer text-start"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      </section>

                      {/* Content Preview */}
                      <section className="pt-6 border-t border-[var(--orbit-border)]">
                        <h3 className="font-display text-sm font-semibold text-[var(--orbit-text)] mb-2.5">
                          {t.files.previewTitle}
                        </h3>
                        <pre
                          dir="ltr"
                          className="p-4 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] text-xs font-mono leading-relaxed text-[var(--orbit-text-secondary)] overflow-x-auto max-h-64 orbit-scrollbar whitespace-pre-wrap break-words"
                        >
                          {activeFile.previewText}
                        </pre>
                      </section>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <OrbitDialog
        open={Boolean(pendingDeleteFileId)}
        onClose={() => setPendingDeleteFileId(null)}
        title={t.files.deleteFileConfirmTitle}
        description={t.files.deleteFileConfirmBody}
        closeLabel={t.common.close}
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingDeleteFileId(null)}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              className="min-h-[40px] px-4 rounded-xl orbit-btn-danger text-xs font-medium cursor-pointer orbit-focus-ring"
            >
              {t.tasks.confirmDelete}
            </button>
          </>
        }
      />
    </div>
  );
}
