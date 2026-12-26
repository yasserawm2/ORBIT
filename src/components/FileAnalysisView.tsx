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
  const inputRef = useRef<HTMLInputElement>(null);

  const activeFile = files.find((f) => f.id === selectedId) ?? files[0] ?? null;

  const handleDelete = (fileId: string) => {
    if (selectedId === fileId) {
      const remaining = files.filter((f) => f.id !== fileId);
      setSelectedId(remaining[0]?.id ?? null);
    }
    onDeleteFile(fileId);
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
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--orbit-text)]">
            {t.files.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--orbit-text-muted)]">{t.files.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onLoadSamples}
          className="min-h-[40px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium whitespace-nowrap self-start sm:self-auto cursor-pointer orbit-focus-ring"
        >
          {t.files.loadSamples}
        </button>
      </div>

      {/* Explicit Local-Only Privacy Notice */}
      <div className="mb-5 rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] px-4 py-3 text-xs text-[var(--orbit-text-secondary)] flex items-start gap-2.5 leading-relaxed">
        <ShieldCheck className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0 mt-0.5" />
        <span>{t.files.localOnlyNotice}</span>
      </div>

      {/* Drop Zone */}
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
        className={`p-6 sm:p-8 rounded-2xl border border-dashed transition-all cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 orbit-focus-ring ${
          isDragging
            ? 'bg-[var(--orbit-accent-tint)] border-[var(--orbit-accent)]'
            : 'bg-[var(--orbit-surface)] border-[var(--orbit-border-strong)] hover:border-[var(--orbit-accent)] hover:bg-[var(--orbit-elevated)]'
        }`}
      >
        <div className="flex items-start gap-4">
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
          className="mt-4 rounded-xl bg-[var(--orbit-info-bg)] border border-[var(--orbit-info-border)] px-4 py-3 text-sm text-[var(--orbit-info-text)] flex items-center gap-2.5"
        >
          <Loader2 className="w-4 h-4 animate-spin text-[var(--orbit-info-accent)] shrink-0" />
          <span>{t.files.analyzing}</span>
        </div>
      )}
      {!isAnalyzing && uploadNotice && (
        <div
          role={uploadNotice.kind === 'error' ? 'alert' : 'status'}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm flex items-start justify-between gap-3 ${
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

      {/* Library + Inspector Split */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-2">
          <div className="text-xs font-medium text-[var(--orbit-text-muted)] px-1 mb-2">
            {t.files.libraryTitle} · <span className="font-mono tabular-nums">{files.length}</span>
          </div>
          {files.length === 0 ? (
            <div className="p-5 rounded-2xl orbit-surface text-sm text-[var(--orbit-text-muted)]">
              {t.files.emptyLibrary}
            </div>
          ) : (
            files.map((file) => {
              const selected = activeFile?.id === file.id;
              return (
                <div
                  key={file.id}
                  className={`p-3.5 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                    selected
                      ? 'bg-[var(--orbit-accent-tint)] border-[var(--orbit-accent)]'
                      : 'bg-[var(--orbit-surface)] border-[var(--orbit-border)] hover:bg-[var(--orbit-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(file.id)}
                    className="flex-1 flex items-center gap-3 text-start min-w-0 cursor-pointer"
                  >
                    {renderIcon(file.extension)}
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[var(--orbit-text)] truncate">
                        {file.name}
                      </div>
                      <div className="text-xs text-[var(--orbit-text-muted)] font-mono tabular-nums mt-0.5">
                        {file.extension.toUpperCase()} · {formatBytes(file.sizeBytes)}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(file.id)}
                    className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--orbit-text-muted)] hover:text-[var(--orbit-danger)] hover:bg-[var(--orbit-hover)] shrink-0 cursor-pointer"
                    aria-label={t.files.deleteFile}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-8">
          {!activeFile ? (
            <div className="p-8 rounded-2xl orbit-surface text-sm text-[var(--orbit-text-muted)]">
              {t.files.emptyLibrary}
            </div>
          ) : (
            <div className="p-5 sm:p-7 rounded-2xl orbit-surface space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[var(--orbit-border)]">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-[var(--orbit-text-muted)] tabular-nums">
                    {activeFile.extension.toUpperCase()} · {formatBytes(activeFile.sizeBytes)} ·{' '}
                    {activeFile.uploadedAt.split('T')[0]}
                  </div>
                  <h2 className="mt-1 font-display text-xl font-semibold text-[var(--orbit-text)] break-all">
                    {activeFile.name}
                  </h2>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onAskAboutFile(activeFile.id)}
                    className="min-h-[38px] px-3.5 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer orbit-focus-ring"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{t.files.askAboutFile}</span>
                  </button>
                </div>
              </div>

              {!activeFile.isReadableText ? (
                <p className="text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
                  {t.files.binaryNotice}
                </p>
              ) : (
                <>
                  {/* Computed File Metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[var(--orbit-border)]">
                    <div>
                      <div className="font-display text-2xl font-semibold tabular-nums text-[var(--orbit-text)]">
                        {activeFile.wordCount.toLocaleString()}
                      </div>
                      <div className="text-xs text-[var(--orbit-text-muted)] mt-0.5">
                        {t.files.words}
                      </div>
                    </div>
                    <div>
                      <div className="font-display text-2xl font-semibold tabular-nums text-[var(--orbit-text)]">
                        {activeFile.lineCount.toLocaleString()}
                      </div>
                      <div className="text-xs text-[var(--orbit-text-muted)] mt-0.5">
                        {t.files.lines}
                      </div>
                    </div>
                    <div>
                      <div className="font-display text-2xl font-semibold tabular-nums text-[var(--orbit-text)]">
                        {activeFile.charCount.toLocaleString()}
                      </div>
                      <div className="text-xs text-[var(--orbit-text-muted)] mt-0.5">
                        {t.files.characters}
                      </div>
                    </div>
                    <div>
                      <div className="font-display text-2xl font-semibold tabular-nums text-[var(--orbit-text)]">
                        {activeFile.readingMinutes} {t.files.minShort}
                      </div>
                      <div className="text-xs text-[var(--orbit-text-muted)] mt-0.5">
                        {t.files.readTime}
                      </div>
                    </div>
                  </div>

                  {/* Summary Highlights */}
                  <section>
                    <h3 className="text-sm font-semibold text-[var(--orbit-text)] mb-2.5">
                      {t.files.summaryTitle}
                    </h3>
                    <ul className="space-y-2 ps-5 list-disc marker:text-[var(--orbit-accent-soft)] text-sm text-[var(--orbit-text-secondary)] leading-relaxed">
                      {activeFile.summaryBullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  </section>

                  {/* CSV Profile Table */}
                  {activeFile.csvStats && (
                    <section>
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <h3 className="text-sm font-semibold text-[var(--orbit-text)]">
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
                            className="p-3.5 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] space-y-1.5 text-xs"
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

                      <div className="hidden sm:block overflow-x-auto">
                        <table className="w-full text-start border-collapse">
                          <thead>
                            <tr className="border-b border-[var(--orbit-border-strong)] text-xs text-[var(--orbit-text-muted)]">
                              <th className="py-2 pe-3 font-medium text-start">{t.files.colHeader}</th>
                              <th className="py-2 pe-3 font-medium text-start">{t.files.typeHeader}</th>
                              <th className="py-2 pe-3 font-medium text-end">{t.files.uniqueHeader}</th>
                              <th className="py-2 pe-3 font-medium text-end">{t.files.rangeHeader}</th>
                              <th className="py-2 font-medium text-end">{t.files.avgHeader}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--orbit-border)] text-sm">
                            {activeFile.csvStats.columns.map((col) => (
                              <tr key={col.name}>
                                <td className="py-2.5 pe-3 font-medium text-[var(--orbit-text)]">
                                  {col.name}
                                </td>
                                <td className="py-2.5 pe-3 text-xs text-[var(--orbit-text-muted)]">
                                  {col.type === 'numeric' ? t.files.numericType : t.files.textType}
                                </td>
                                <td className="py-2.5 pe-3 font-mono tabular-nums text-end text-[var(--orbit-text-secondary)]">
                                  {col.uniqueCount}
                                </td>
                                <td className="py-2.5 pe-3 font-mono tabular-nums text-end text-[var(--orbit-text-secondary)]">
                                  {col.type === 'numeric' ? `${col.min}–${col.max}` : '—'}
                                </td>
                                <td className="py-2.5 font-mono tabular-nums text-end text-[var(--orbit-accent-soft)]">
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
                    <section>
                      <h3 className="text-sm font-semibold text-[var(--orbit-text)] mb-2">
                        {t.files.jsonSchemaTitle}
                      </h3>
                      <p className="text-xs text-[var(--orbit-text-muted)] mb-2">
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
                            className="px-2 py-1 rounded-lg bg-[var(--orbit-elevated)] border border-[var(--orbit-border)]"
                          >
                            {k}
                          </span>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Keywords */}
                  {activeFile.topKeywords.length > 0 && (
                    <section>
                      <h3 className="text-sm font-semibold text-[var(--orbit-text)] mb-2.5">
                        {t.files.keywordsTitle}
                      </h3>
                      <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm text-[var(--orbit-text-secondary)]">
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
                  <section>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="text-sm font-semibold text-[var(--orbit-text)]">
                        {t.files.actionItemsTitle}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onExtractTasks(activeFile.actionItems, activeFile.name)}
                        className="min-h-[36px] px-3 rounded-xl orbit-btn-secondary text-xs font-medium text-[var(--orbit-accent-soft)] inline-flex items-center gap-1.5 cursor-pointer orbit-focus-ring"
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                        <span>{t.files.extractTasks}</span>
                      </button>
                    </div>
                    <ul className="space-y-2 text-sm text-[var(--orbit-text-secondary)]">
                      {activeFile.actionItems.map((item, i) => (
                        <li
                          key={i}
                          className="py-2.5 px-3.5 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)]"
                        >
                          {item}
                        </li>
                      ))}
                    </ul>
                  </section>

                  {/* Suggested Prompts */}
                  <section>
                    <h3 className="text-sm font-semibold text-[var(--orbit-text)] mb-2.5">
                      {t.files.suggestedQuestions}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {activeFile.suggestedQuestions.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => onAskAboutFile(activeFile.id, q)}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[var(--orbit-elevated)] hover:bg-[var(--orbit-hover)] border border-[var(--orbit-border)] text-xs text-[var(--orbit-text)] transition-colors cursor-pointer text-start"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </section>

                  {/* Content Preview */}
                  <section>
                    <h3 className="text-sm font-semibold text-[var(--orbit-text)] mb-2.5">
                      {t.files.previewTitle}
                    </h3>
                    <pre
                      dir="ltr"
                      className="p-4 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] text-xs font-mono leading-relaxed text-[var(--orbit-text-secondary)] overflow-x-auto max-h-64 orbit-scrollbar whitespace-pre-wrap break-words"
                    >
                      {activeFile.previewText}
                    </pre>
                  </section>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
