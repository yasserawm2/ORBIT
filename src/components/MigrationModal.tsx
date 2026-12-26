import { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { buildMigrationManifest, type MigrationManifest } from '../firebase/migration';
import type { ChatThread, Language, ResearchBrief, SmartTask, WorkspaceNote } from '../types/orbit';
import { getActiveOrbitSession } from '../utils/orbitSession';

interface MigrationModalProps {
  language: Language;
  threads: ChatThread[];
  briefs: ResearchBrief[];
  tasks: SmartTask[];
  notes: WorkspaceNote[];
  cloudSyncEnabled: boolean;
  onClose: () => void;
}

export function MigrationModal({
  language,
  threads,
  briefs,
  tasks,
  notes,
  cloudSyncEnabled,
  onClose,
}: MigrationModalProps) {
  const ar = language === 'ar';
  const [manifest, setManifest] = useState<MigrationManifest | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const session = getActiveOrbitSession();
    void buildMigrationManifest({
      sessionMode: session.mode,
      deviceSessionId: session.sessionId,
      threads,
      briefs,
      tasks,
      notes,
    })
      .then((res) => {
        if (active) setManifest(res);
      })
      .catch(() => {
        if (active) {
          setError(
            ar
              ? 'تعذر إنشاء معاينة الترحيل.'
              : 'Could not prepare migration preview.'
          );
        }
      });
    return () => {
      active = false;
    };
  }, [threads, briefs, tasks, notes, ar]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="orbit-migration-title"
        className="w-full max-w-lg rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h3
            id="orbit-migration-title"
            className="font-display text-lg font-semibold text-[var(--orbit-text)]"
          >
            {ar ? 'معاينة الترحيل السحابي الآمن' : 'Safe Cloud Migration Preview'}
          </h3>
          <button
            type="button"
            aria-label={ar ? 'إغلاق' : 'Close'}
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-[var(--orbit-hover)] flex items-center justify-center text-[var(--orbit-text-muted)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[var(--orbit-text-muted)] leading-relaxed">
          {ar
            ? 'هذه معاينة للقراءة فقط. لا يتم تعديل أو حذف أي بيانات محلية، ولا يتم تضمين ملفات أو ملخصات تحليل الملفات إطلاقاً.'
            : 'This is a read-only preview. No local data is modified or deleted, and File Analysis files or summaries are never included.'}
        </p>

        {error && (
          <div className="p-3 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] text-xs text-[var(--orbit-text-secondary)]">
            {error}
          </div>
        )}

        {manifest && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {[
                { label: ar ? 'المحادثات' : 'Conversations', val: manifest.expectedCounts.conversations },
                { label: ar ? 'الرسائل' : 'Messages', val: manifest.expectedCounts.messages },
                { label: ar ? 'الأبحاث' : 'Research Briefs', val: manifest.expectedCounts.researchBriefs },
                { label: ar ? 'المصادر الممتدة' : 'Overflow Sources', val: manifest.expectedCounts.researchSources },
                { label: ar ? 'المهام' : 'Tasks', val: manifest.expectedCounts.tasks },
                { label: ar ? 'الملاحظات' : 'Notes', val: manifest.expectedCounts.notes },
              ].map((row) => (
                <div
                  key={row.label}
                  className="p-3 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)]"
                >
                  <div className="text-[11px] text-[var(--orbit-text-muted)]">{row.label}</div>
                  <div className="font-display text-lg font-semibold tabular-nums text-[var(--orbit-text)]">
                    {row.val}
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] space-y-1">
              <div className="text-[11px] text-[var(--orbit-text-muted)]">
                {ar ? 'بصمة التحقق SHA-256' : 'SHA-256 Manifest Checksum'}
              </div>
              <div className="font-mono text-[11px] break-all text-[var(--orbit-text-secondary)]">
                {manifest.manifestChecksum}
              </div>
            </div>

            <div className="text-xs text-[var(--orbit-text-muted)] flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0 mt-0.5" />
              <span>
                {cloudSyncEnabled
                  ? ar
                    ? 'اكتمل فحص المعاينة. لا تبدأ عملية الرفع إلا بعد تفعيل قواعد الأمان وموافقتك الصريحة.'
                    : 'Preview verified locally. Upload only starts after rules are verified and you explicitly confirm.'
                  : ar
                    ? 'الرفع السحابي معطّل حالياً عبر مفتاح التشغيل في الخادم حتى يتم نشر قواعد أمان Firestore والتحقق منها يدوياً.'
                    : 'Cloud upload is currently paused by the server runtime switch until Firestore Security Rules are manually deployed and verified.'}
              </span>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--orbit-elevated)] hover:bg-[var(--orbit-hover)] border border-[var(--orbit-border-strong)] text-xs font-medium text-[var(--orbit-text)] cursor-pointer"
          >
            {ar ? 'الاحتفاظ محلياً الآن' : 'Keep Local Only'}
          </button>
        </div>
      </div>
    </div>
  );
}
