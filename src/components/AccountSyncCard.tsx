import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  HardDrive,
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useOrbitAuth } from '../contexts/OrbitAuthContext';
import {
  sendAccountPasswordReset,
  signInWithEmail,
  signOutAccountSafely,
  signUpWithEmail,
} from '../firebase/auth';
import type { CloudSyncStatus } from '../firebase/sync';
import type { ChatThread, Language, ResearchBrief, SmartTask, WorkspaceNote } from '../types/orbit';
import { MigrationModal } from './MigrationModal';

interface AccountSyncCardProps {
  language: Language;
  threads: ChatThread[];
  briefs: ResearchBrief[];
  tasks: SmartTask[];
  notes: WorkspaceNote[];
  onNotify: (message: string) => void;
}

type AuthModalMode = 'signin' | 'signup' | 'reset';

const SYNC_STATUS_LABELS: Record<CloudSyncStatus, { en: string; ar: string }> = {
  local_only: { en: 'Local only', ar: 'محلي فقط' },
  cloud_connected: { en: 'Cloud connected', ar: 'متصل بالسحابة' },
  syncing: { en: 'Syncing', ar: 'جاري المزامنة' },
  offline: { en: 'Offline', ar: 'غير متصل' },
  sync_error: { en: 'Sync error', ar: 'خطأ في المزامنة' },
  config_missing: { en: 'Configuration missing', ar: 'الإعدادات غير مكتملة' },
  permission_denied: { en: 'Permission denied', ar: 'تم رفض الصلاحية' },
  quota_exceeded: { en: 'Quota exceeded', ar: 'تجاوز الحصة اليومية' },
};

export function AccountSyncCard({
  language,
  threads,
  briefs,
  tasks,
  notes,
  onNotify,
}: AccountSyncCardProps) {
  const ar = language === 'ar';
  const auth = useOrbitAuth();
  const [modalMode, setModalMode] = useState<AuthModalMode | null>(null);
  const [showMigrationModal, setShowMigrationModal] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!modalMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        setModalMode(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalMode, submitting]);

  const openModal = (mode: AuthModalMode) => {
    setFormError(null);
    setFormSuccess(null);
    setPassword('');
    setModalMode(mode);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    setFormSuccess(null);
    setSubmitting(true);

    try {
      if (modalMode === 'signin') {
        const res = await signInWithEmail({ email, password, language });
        if (!res.ok) {
          setFormError(res.message || (ar ? 'تعذر تسجيل الدخول.' : 'Could not sign in.'));
          return;
        }
        onNotify(ar ? 'تم تسجيل الدخول بنجاح.' : 'Signed in successfully.');
        setModalMode(null);
        setPassword('');
      } else if (modalMode === 'signup') {
        const res = await signUpWithEmail({ email, password, displayName, language });
        if (!res.ok) {
          setFormError(res.message || (ar ? 'تعذر إنشاء الحساب.' : 'Could not create account.'));
          return;
        }
        onNotify(ar ? 'تم إنشاء الحساب بنجاح.' : 'Account created successfully.');
        setModalMode(null);
        setPassword('');
      } else if (modalMode === 'reset') {
        const res = await sendAccountPasswordReset({ email, language });
        if (!res.ok) {
          setFormError(res.message || (ar ? 'تعذر إرسال رابط إعادة التعيين.' : 'Could not send reset email.'));
          return;
        }
        setFormSuccess(res.message || (ar ? 'تم إرسال رابط إعادة التعيين.' : 'Reset link sent.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await signOutAccountSafely('sign_out');
    auth.setCloudSyncEnabledByUser(false);
    onNotify(
      ar
        ? 'تم تسجيل الخروج مع الاحتفاظ ببياناتك المحلية بأمان.'
        : 'Signed out. Your local workspace data remains safely intact.'
    );
  };

  const statusLabel = SYNC_STATUS_LABELS[auth.syncStatus][ar ? 'ar' : 'en'];
  const pauseNotice = ar ? auth.runtimeConfig.messageAr : auth.runtimeConfig.messageEn;

  return (
    <section
      aria-labelledby="orbit-account-heading"
      className="p-5 sm:p-6 rounded-2xl orbit-surface space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[var(--orbit-border)]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            {auth.syncStatus === 'cloud_connected' ? (
              <Cloud className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />
            ) : (
              <HardDrive className="w-4 h-4 text-[var(--orbit-accent-soft)] shrink-0" />
            )}
            <h2
              id="orbit-account-heading"
              className="font-display text-base font-semibold text-[var(--orbit-text)]"
            >
              {ar ? 'الحساب والمزامنة السحابية' : 'Account & Cloud Sync'}
            </h2>
          </div>
          <p className="text-xs text-[var(--orbit-text-muted)] max-w-xl leading-relaxed">
            {ar
              ? 'يمكنك استخدام ORBIT بالكامل بدون حساب في الوضع المحلي. تسجيل الدخول اختياري عبر البريد الإلكتروني وكلمة المرور فقط.'
              : 'Use ORBIT fully in local Guest Mode with no account required. Optional sign-in uses Email/Password only.'}
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--orbit-elevated)] border border-[var(--orbit-border)] text-xs font-medium text-[var(--orbit-text-secondary)] whitespace-nowrap self-start shrink-0">
          <span
            className={`w-2 h-2 rounded-full ${
              auth.syncStatus === 'cloud_connected'
                ? 'bg-[var(--orbit-accent)]'
                : 'bg-[var(--orbit-text-muted)]'
            }`}
            aria-hidden="true"
          />
          {statusLabel}
        </span>
      </div>

      {!auth.firebaseConfigured && (
        <div className="p-3.5 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] text-xs text-[var(--orbit-text-muted)] leading-relaxed flex items-start gap-2.5">
          <CloudOff className="w-4 h-4 shrink-0 mt-0.5 text-[var(--orbit-text-secondary)]" />
          <div>
            {ar
              ? 'إعدادات Firebase Web (VITE_FIREBASE_API_KEY) غير مضافة بعد في بيئة التشغيل. يستمر ORBIT في العمل بأمان في الوضع المحلي.'
              : 'Firebase Web config (VITE_FIREBASE_API_KEY) is not set in this environment yet. ORBIT continues safely in local Guest Mode.'}
          </div>
        </div>
      )}

      {!auth.runtimeConfig.cloudSyncEnabled && (
        <div className="p-3.5 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] text-xs text-[var(--orbit-text-muted)] leading-relaxed flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[var(--orbit-accent-soft)]" />
          <div>
            {pauseNotice ||
              (ar
                ? 'المزامنة السحابية متوقفة مؤقتاً من الخادم حتى اكتمال نشر ومراجعة قواعد الأمان. تبقى بياناتك المحلية محفوظة بالكامل.'
                : 'Cloud sync is paused by the server runtime switch until Firestore Security Rules are deployed and verified. All local data stays safe.')}
          </div>
        </div>
      )}

      <div className="text-xs text-[var(--orbit-text-muted)] flex items-center gap-2">
        <ShieldCheck className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)] shrink-0" />
        <span>
          {ar
            ? 'تحليل الملفات يبقى محلياً 100% على جهازك ولا يُرفع أبداً إلى السحابة.'
            : 'File Analysis stays 100% local on your device and is never uploaded to the cloud.'}
        </span>
      </div>

      {!auth.authReady ? (
        <div className="text-xs text-[var(--orbit-text-muted)]">
          {ar ? 'جاري التحقق من حالة الجلسة...' : 'Checking session status...'}
        </div>
      ) : auth.user ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[var(--orbit-text)] truncate">
                {auth.user.displayName || auth.user.email}
              </div>
              <div className="text-xs text-[var(--orbit-text-muted)] truncate">
                {auth.user.email}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowMigrationModal(true)}
                className="min-h-[38px] px-3.5 rounded-xl bg-[var(--orbit-elevated)] hover:bg-[var(--orbit-hover)] border border-[var(--orbit-border-strong)] text-xs font-medium text-[var(--orbit-text)] cursor-pointer"
              >
                {ar ? 'معاينة الترحيل السحابي' : 'Preview Cloud Migration'}
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[38px] px-3.5 rounded-xl border border-[var(--orbit-border-strong)] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{ar ? 'تسجيل الخروج' : 'Sign Out'}</span>
              </button>
            </div>
          </div>

          <label className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] cursor-pointer">
            <span className="text-xs text-[var(--orbit-text-secondary)]">
              {ar
                ? 'تفعيل المزامنة السحابية الاختيارية (عند السماح بها من الخادم)'
                : 'Enable optional cloud sync (when allowed by server runtime switch)'}
            </span>
            <input
              type="checkbox"
              checked={auth.cloudSyncEnabledByUser}
              onChange={(e) => auth.setCloudSyncEnabledByUser(e.target.checked)}
              disabled={!auth.runtimeConfig.cloudSyncEnabled}
              className="w-4 h-4 accent-[var(--orbit-accent)]"
            />
          </label>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={!auth.firebaseConfigured || !auth.runtimeConfig.authEnabled}
            onClick={() => openModal('signin')}
            className="min-h-[40px] px-4 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <LogIn className="w-4 h-4" />
            <span>{ar ? 'تسجيل الدخول' : 'Sign In'}</span>
          </button>
          <button
            type="button"
            disabled={!auth.firebaseConfigured || !auth.runtimeConfig.authEnabled}
            onClick={() => openModal('signup')}
            className="min-h-[40px] px-4 rounded-xl bg-[var(--orbit-elevated)] hover:bg-[var(--orbit-hover)] border border-[var(--orbit-border-strong)] text-xs font-medium text-[var(--orbit-text)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <UserPlus className="w-4 h-4" />
            <span>{ar ? 'إنشاء حساب' : 'Create Account'}</span>
          </button>
          <button
            type="button"
            disabled={!auth.firebaseConfigured || !auth.runtimeConfig.authEnabled}
            onClick={() => openModal('reset')}
            className="min-h-[40px] px-4 rounded-xl border border-[var(--orbit-border)] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <KeyRound className="w-4 h-4" />
            <span>{ar ? 'استعادة كلمة المرور' : 'Reset Password'}</span>
          </button>
        </div>
      )}

      {modalMode && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => !submitting && setModalMode(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="orbit-auth-modal-title"
            className="w-full max-w-md rounded-2xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3
                id="orbit-auth-modal-title"
                className="font-display text-lg font-semibold text-[var(--orbit-text)]"
              >
                {modalMode === 'signin'
                  ? ar
                    ? 'تسجيل الدخول إلى ORBIT'
                    : 'Sign In to ORBIT'
                  : modalMode === 'signup'
                    ? ar
                      ? 'إنشاء حساب ORBIT'
                      : 'Create ORBIT Account'
                    : ar
                      ? 'إعادة تعيين كلمة المرور'
                      : 'Reset Password'}
              </h3>
              <button
                type="button"
                aria-label={ar ? 'إغلاق' : 'Close'}
                disabled={submitting}
                onClick={() => setModalMode(null)}
                className="w-8 h-8 rounded-lg hover:bg-[var(--orbit-hover)] flex items-center justify-center text-[var(--orbit-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {modalMode === 'signup' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="orbit-auth-name"
                    className="block text-xs font-medium text-[var(--orbit-text-secondary)]"
                  >
                    {ar ? 'الاسم (اختياري)' : 'Display Name (optional)'}
                  </label>
                  <input
                    id="orbit-auth-name"
                    type="text"
                    autoComplete="name"
                    maxLength={100}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border-strong)] text-sm text-[var(--orbit-text)] focus:outline-none focus:ring-2 focus:ring-[var(--orbit-accent-ring)]"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="orbit-auth-email"
                  className="block text-xs font-medium text-[var(--orbit-text-secondary)]"
                >
                  {ar ? 'البريد الإلكتروني' : 'Email address'}
                </label>
                <input
                  id="orbit-auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border-strong)] text-sm text-[var(--orbit-text)] focus:outline-none focus:ring-2 focus:ring-[var(--orbit-accent-ring)]"
                />
              </div>

              {modalMode !== 'reset' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="orbit-auth-password"
                    className="block text-xs font-medium text-[var(--orbit-text-secondary)]"
                  >
                    {ar ? 'كلمة المرور' : 'Password'}
                  </label>
                  <input
                    id="orbit-auth-password"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    autoComplete={modalMode === 'signup' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border-strong)] text-sm text-[var(--orbit-text)] focus:outline-none focus:ring-2 focus:ring-[var(--orbit-accent-ring)]"
                  />
                </div>
              )}

              {formError && (
                <div role="alert" className="p-3 rounded-xl bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] text-xs text-[var(--orbit-danger-text)]">
                  {formError}
                </div>
              )}

              {formSuccess && (
                <div role="status" className="p-3 rounded-xl bg-[var(--orbit-elevated)] border border-[var(--orbit-accent)] text-xs text-[var(--orbit-text)]">
                  {formSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[42px] rounded-xl orbit-btn-primary text-sm font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submitting
                  ? ar
                    ? 'جاري المعالجة...'
                    : 'Please wait...'
                  : modalMode === 'signin'
                    ? ar
                      ? 'تسجيل الدخول'
                      : 'Sign In'
                    : modalMode === 'signup'
                      ? ar
                        ? 'إنشاء الحساب'
                        : 'Create Account'
                      : ar
                        ? 'إرسال رابط الاستعادة'
                        : 'Send Reset Link'}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[var(--orbit-text-muted)]">
                {modalMode !== 'signin' && (
                  <button
                    type="button"
                    onClick={() => openModal('signin')}
                    className="hover:text-[var(--orbit-text)] cursor-pointer"
                  >
                    {ar ? 'لديك حساب بالفعل؟ دخول' : 'Already have an account? Sign in'}
                  </button>
                )}
                {modalMode === 'signin' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openModal('signup')}
                      className="hover:text-[var(--orbit-text)] cursor-pointer"
                    >
                      {ar ? 'إنشاء حساب جديد' : 'Create new account'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal('reset')}
                      className="hover:text-[var(--orbit-text)] cursor-pointer"
                    >
                      {ar ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {showMigrationModal && (
        <MigrationModal
          language={language}
          threads={threads}
          briefs={briefs}
          tasks={tasks}
          notes={notes}
          cloudSyncEnabled={auth.runtimeConfig.cloudSyncEnabled}
          onClose={() => setShowMigrationModal(false)}
        />
      )}
    </section>
  );
}
