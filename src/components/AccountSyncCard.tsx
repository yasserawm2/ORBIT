import React, { useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  HardDrive,
  KeyRound,
  Link2,
  LogIn,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Unlink,
  UserPlus,
  X,
} from 'lucide-react';
import { useOrbitAuth } from '../contexts/OrbitAuthContext';
import {
  canUnlinkProvider,
  completePendingGoogleLink,
  getUserProviderIds,
  linkGoogleToCurrentAccount,
  reloadCurrentUserVerification,
  sendAccountEmailVerification,
  sendAccountPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signOutAccountSafely,
  signUpWithEmail,
  unlinkGoogleFromCurrentAccount,
} from '../firebase/auth';
import { validateFirebaseConfig } from '../firebase/config';
import type { CloudSyncStatus } from '../firebase/sync';
import type { ChatThread, Language, ResearchBrief, SmartTask, WorkspaceNote } from '../types/orbit';
import { MigrationModal } from './MigrationModal';
import { OrbitDialog } from './OrbitDialog';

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

function GoogleMark({ className = 'w-4 h-4 shrink-0' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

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
  const [googleBusy, setGoogleBusy] = useState(false);
  const [accountActionBusy, setAccountActionBusy] = useState<
    null | 'verify' | 'refresh' | 'link' | 'unlink' | 'complete_link'
  >(null);
  const [inlineNotice, setInlineNotice] = useState<{
    tone: 'error' | 'success';
    text: string;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const authInteractive = auth.firebaseConfigured && auth.runtimeConfig.authEnabled;
  const connectedProviders = getUserProviderIds(auth.user);
  const hasPasswordProvider = connectedProviders.includes('password');
  const hasGoogleProvider = connectedProviders.includes('google.com');
  const allowUnlinkGoogle = canUnlinkProvider(connectedProviders, 'google.com');
  const pendingMatchesSignedInUser = Boolean(
    auth.user?.email &&
      auth.pendingLinkEmail &&
      auth.user.email.trim().toLowerCase() === auth.pendingLinkEmail.trim().toLowerCase()
  );

  const openModal = (mode: AuthModalMode, prefillEmail?: string) => {
    setFormError(null);
    setFormSuccess(null);
    setInlineNotice(null);
    setPassword('');
    if (prefillEmail) {
      setEmail(prefillEmail);
    }
    setModalMode(mode);
  };

  const handleGoogleSignIn = async (fromModal = false) => {
    if (googleBusy || submitting || !authInteractive) return;
    if (fromModal) {
      setFormError(null);
      setFormSuccess(null);
    } else {
      setInlineNotice(null);
    }
    setGoogleBusy(true);
    try {
      const res = await signInWithGoogle({ language });
      if (!res.ok) {
        const message =
          res.message || (ar ? 'تعذر تسجيل الدخول عبر Google.' : 'Could not sign in with Google.');
        if (res.code === 'ACCOUNT_LINK_REQUIRED') {
          if (res.pendingEmail) {
            setEmail(res.pendingEmail);
          }
          if (fromModal) {
            setModalMode('signin');
            setFormError(message);
          } else {
            setInlineNotice({ tone: 'error', text: message });
          }
          return;
        }
        if (fromModal) {
          setFormError(message);
        } else {
          setInlineNotice({ tone: 'error', text: message });
        }
        return;
      }
      onNotify(ar ? 'تم تسجيل الدخول عبر Google بنجاح.' : 'Signed in with Google successfully.');
      setModalMode(null);
      setPassword('');
      setInlineNotice(null);
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || googleBusy) return;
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
        onNotify(
          res.message ||
            (ar
              ? 'تم إنشاء الحساب وإرسال رسالة تأكيد إلى بريدك الإلكتروني.'
              : 'Account created. A verification link has been sent to your email.')
        );
        setModalMode(null);
        setPassword('');
      } else if (modalMode === 'reset') {
        const res = await sendAccountPasswordReset({ email, language });
        if (!res.ok) {
          setFormError(
            res.message || (ar ? 'تعذر إرسال رابط إعادة التعيين.' : 'Could not send reset email.')
          );
          return;
        }
        setFormSuccess(res.message || (ar ? 'تم إرسال رابط إعادة التعيين.' : 'Reset link sent.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendVerification = async () => {
    if (!auth.user || accountActionBusy) return;
    setInlineNotice(null);
    setAccountActionBusy('verify');
    try {
      const res = await sendAccountEmailVerification({ user: auth.user, language });
      setInlineNotice({
        tone: res.ok ? 'success' : 'error',
        text:
          res.message ||
          (res.ok
            ? ar
              ? 'تم إرسال رسالة التأكيد.'
              : 'Verification email sent.'
            : ar
              ? 'تعذر إرسال رسالة التأكيد.'
              : 'Could not send verification email.'),
      });
    } finally {
      setAccountActionBusy(null);
    }
  };

  const handleRefreshVerification = async () => {
    if (!auth.user || accountActionBusy) return;
    setInlineNotice(null);
    setAccountActionBusy('refresh');
    try {
      const res = await reloadCurrentUserVerification({ user: auth.user, language });
      auth.refreshUserState();
      setInlineNotice({
        tone: res.ok && res.data?.emailVerified ? 'success' : 'error',
        text:
          res.message ||
          (ar ? 'تم تحديث حالة البريد الإلكتروني.' : 'Email verification status refreshed.'),
      });
    } finally {
      setAccountActionBusy(null);
    }
  };

  const handleLinkGoogle = async () => {
    if (!auth.user || accountActionBusy) return;
    setInlineNotice(null);
    setAccountActionBusy('link');
    try {
      const res = await linkGoogleToCurrentAccount({ user: auth.user, language });
      auth.refreshUserState();
      setInlineNotice({
        tone: res.ok ? 'success' : 'error',
        text:
          res.message ||
          (res.ok
            ? ar
              ? 'تم ربط حساب Google بنجاح.'
              : 'Google account linked securely.'
            : ar
              ? 'تعذر ربط حساب Google.'
              : 'Could not link Google account.'),
      });
    } finally {
      setAccountActionBusy(null);
    }
  };

  const handleCompletePendingLink = async () => {
    if (!auth.user || accountActionBusy) return;
    setInlineNotice(null);
    setAccountActionBusy('complete_link');
    try {
      const res = await completePendingGoogleLink({ user: auth.user, language });
      auth.refreshUserState();
      setInlineNotice({
        tone: res.ok ? 'success' : 'error',
        text:
          res.message ||
          (res.ok
            ? ar
              ? 'تم ربط حساب Google المعلّق بنجاح.'
              : 'Pending Google account linked securely.'
            : ar
              ? 'تعذر إكمال الربط.'
              : 'Could not complete account linking.'),
      });
    } finally {
      setAccountActionBusy(null);
    }
  };

  const handleUnlinkGoogle = async () => {
    if (!auth.user || accountActionBusy) return;
    setInlineNotice(null);
    setAccountActionBusy('unlink');
    try {
      const res = await unlinkGoogleFromCurrentAccount({ user: auth.user, language });
      auth.refreshUserState();
      setInlineNotice({
        tone: res.ok ? 'success' : 'error',
        text:
          res.message ||
          (res.ok
            ? ar
              ? 'تم فصل حساب Google.'
              : 'Google account unlinked.'
            : ar
              ? 'تعذر فصل حساب Google.'
              : 'Could not unlink Google account.'),
      });
    } finally {
      setAccountActionBusy(null);
    }
  };

  const handleSignOut = async () => {
    setInlineNotice(null);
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
      className="rounded-2xl orbit-surface overflow-hidden"
    >
      <div className="px-5 py-4 sm:px-6 bg-[var(--orbit-surface-subtle)] border-b border-[var(--orbit-border)] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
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
              ? 'يمكنك استخدام ORBIT بالكامل بدون حساب في الوضع المحلي. تسجيل الدخول الاختياري متاح عبر Google (للهوية الأساسية فقط، بدون الوصول إلى بريد Gmail) أو عبر البريد الإلكتروني وكلمة المرور دون حفظ أي كلمات مرور لدينا.'
              : 'Use ORBIT fully in local Guest Mode with no account required. Optional sign-in supports Google (basic identity only — never Gmail inbox access) or Email/Password via Firebase Authentication.'}
          </p>
        </div>

        <span className="inline-flex items-center px-3 py-1 rounded-lg bg-[var(--orbit-surface)] border border-[var(--orbit-border)] text-xs font-medium text-[var(--orbit-text-secondary)] whitespace-nowrap self-start shrink-0">
          {statusLabel}
        </span>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {/* Consolidated Calm Account / Guest / Local-First Summary */}
        {!auth.firebaseConfigured || !auth.runtimeConfig.cloudSyncEnabled ? (
          <div className="p-4 rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] text-xs sm:text-[13px] text-[var(--orbit-text-secondary)] leading-relaxed flex items-start gap-3">
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[var(--orbit-accent-soft)]" />
            <div className="space-y-1">
              <div className="font-medium text-[var(--orbit-text)]">
                {!auth.firebaseConfigured
                  ? validateFirebaseConfig().configIssue === 'invalid_api_key_format'
                    ? ar
                      ? 'الوضع المحلي فقط — تنسيق مفتاح Firebase غير صحيح'
                      : 'Local-only mode — invalid Firebase API key'
                    : ar
                      ? 'الوضع المحلي فقط — إعدادات Firebase غير مكتملة'
                      : 'Local-only mode — Firebase not configured'
                  : auth.user
                    ? ar
                      ? 'تم تسجيل الدخول — مساحة العمل محلية حالياً'
                      : 'Signed in — local workspace only'
                    : ar
                      ? 'أنت تعمل في الوضع المحلي الآمن'
                      : 'Working safely in local Guest Mode'}
              </div>
              <p className="text-xs text-[var(--orbit-text-muted)] leading-relaxed">
                {!auth.firebaseConfigured
                  ? validateFirebaseConfig().configIssue === 'invalid_api_key_format'
                    ? ar
                      ? 'تنسيق VITE_FIREBASE_API_KEY غير صحيح — يجب وضع قيمة المفتاح فقط (وليس كود firebaseConfig كاملاً). تستمر بياناتك المحلية وتحليل الملفات بالعمل محلياً 100%.'
                      : 'VITE_FIREBASE_API_KEY format is invalid — set only the raw Web API key string (not the full firebaseConfig object). Local workspace data and File Analysis continue working 100% locally.'
                    : ar
                      ? 'تُحفظ محادثاتك وأبحاثك ومهامك وملاحظاتك مباشرة على هذا الجهاز. تبقى ميزة تحليل الملفات محلية 100% ولا تُرفع أبداً إلى السحابة. ستتوفر حسابات Google والبريد الإلكتروني عند إضافة إعدادات Firebase.'
                      : 'Your chats, research briefs, tasks, and notes are stored directly on this device. File Analysis stays 100% local and is never uploaded. Optional Google and Email/Password sign-in activate once Firebase web configuration is added.'
                  : auth.user
                    ? pauseNotice ||
                      (ar
                        ? 'حسابك مسجل وموثّق بنجاح، لكن المزامنة السحابية الاختيارية متوقفة مؤقتاً عن قصد. تبقى بيانات مساحة العمل محفوظة على هذا الجهاز، ويبقى تحليل الملفات محلياً 100%.'
                        : 'Your account is authenticated and active, but optional cloud sync is intentionally paused. Workspace data stays safely on this device, and File Analysis remains 100% local.')
                    : pauseNotice ||
                      (ar
                        ? 'تُحفظ جميع بياناتك محلياً على هذا الجهاز بأمان، وتبقى ميزة تحليل الملفات محلية 100%. المزامنة السحابية الاختيارية متوقفة مؤقتاً حتى اكتمال مراجعة الأمان.'
                        : 'All workspace data stays safely on this device, and File Analysis remains 100% local. Optional cloud sync is paused until security review is complete.')}
              </p>
            </div>
          </div>
        ) : (
          <div className="text-xs text-[var(--orbit-text-muted)] flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)] shrink-0" />
            <span>
              {ar
                ? 'تحليل الملفات يبقى محلياً 100% على جهازك ولا يُرفع أبداً إلى السحابة.'
                : 'File Analysis stays 100% local on your device and is never uploaded to the cloud.'}
            </span>
          </div>
        )}

        {/* Pending Google Account Link Banner (in-memory only, never auto-merges separate accounts) */}
        {auth.pendingLinkEmail && (
          <div
            role="status"
            className="p-4 rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-accent)] text-xs space-y-3"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="font-medium text-[var(--orbit-text)] flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)] shrink-0" />
                  <span>
                    {ar
                      ? 'مطلوب تأكيد الملكية لربط حساب Google'
                      : 'Ownership verification required to link Google'}
                  </span>
                </div>
                <p className="text-[var(--orbit-text-muted)] leading-relaxed break-words">
                  {pendingMatchesSignedInUser
                    ? ar
                      ? `أنت مسجل الدخول الآن بالحساب (${auth.pendingLinkEmail}). اضغط أدناه لربط Google بأمان مع الاحتفاظ بجميع بياناتك دون دمج حسابات مختلفة.`
                      : `You are signed in as ${auth.pendingLinkEmail}. Confirm below to link Google to this account while keeping all existing data intact.`
                    : ar
                      ? `يوجد حساب مسجل بالبريد (${auth.pendingLinkEmail}). سجّل الدخول أولاً بالبريد الإلكتروني وكلمة المرور لإثبات الملكية وربط حساب Google بأمان دون فقدان أي بيانات.`
                      : `An account already exists for ${auth.pendingLinkEmail}. Sign in with your Email and Password first to verify ownership and link Google safely without losing data.`}
                </p>
              </div>
              <button
                type="button"
                onClick={auth.clearPendingLink}
                aria-label={ar ? 'إلغاء طلب الربط' : 'Dismiss pending link'}
                className="p-1.5 rounded-lg text-[var(--orbit-text-muted)] hover:text-[var(--orbit-text)] cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {pendingMatchesSignedInUser ? (
                <button
                  type="button"
                  disabled={accountActionBusy !== null}
                  onClick={handleCompletePendingLink}
                  className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 orbit-focus-ring"
                >
                  <GoogleMark className="w-4 h-4 shrink-0" />
                  <span>
                    {accountActionBusy === 'complete_link'
                      ? ar
                        ? 'جاري الربط...'
                        : 'Linking...'
                      : ar
                        ? 'ربط حساب Google المعلّق'
                        : 'Link Pending Google Account'}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openModal('signin', auth.pendingLinkEmail ?? undefined)}
                  className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center gap-2 cursor-pointer orbit-focus-ring"
                >
                  <LogIn className="w-4 h-4" />
                  <span>
                    {ar
                      ? 'تسجيل الدخول بالبريد لتأكيد الربط'
                      : 'Sign In with Email to Confirm Link'}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {inlineNotice && (
          <div
            role={inlineNotice.tone === 'error' ? 'alert' : 'status'}
            className={
              inlineNotice.tone === 'error'
                ? 'p-3 rounded-xl bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] text-xs text-[var(--orbit-danger-text)]'
                : 'p-3 rounded-xl bg-[var(--orbit-elevated)] border border-[var(--orbit-accent)] text-xs text-[var(--orbit-text)]'
            }
          >
            {inlineNotice.text}
          </div>
        )}

        {!auth.authReady ? (
          <div className="text-xs text-[var(--orbit-text-muted)]">
            {ar ? 'جاري التحقق من حالة الجلسة...' : 'Checking session status...'}
          </div>
        ) : auth.user ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="text-sm font-medium text-[var(--orbit-text)] truncate">
                  {auth.user.displayName || auth.user.email}
                </div>
                <div className="text-xs text-[var(--orbit-text-muted)] truncate flex flex-wrap items-center gap-2">
                  <span className="truncate">{auth.user.email}</span>
                  {auth.user.emailVerified ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--orbit-elevated)] border border-[var(--orbit-border)] text-[11px] text-[var(--orbit-text-secondary)]">
                      <CheckCircle2 className="w-3 h-3 text-[var(--orbit-accent-soft)] shrink-0" />
                      <span>{ar ? 'بريد مؤكد' : 'Verified'}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] text-[11px] text-[var(--orbit-danger-text)]">
                      <span>{ar ? 'بانتظار التأكيد' : 'Unverified'}</span>
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowMigrationModal(true)}
                  className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-xl orbit-btn-secondary text-xs font-medium cursor-pointer orbit-focus-ring"
                >
                  {ar ? 'معاينة الترحيل السحابي' : 'Preview Cloud Migration'}
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-xl border border-[var(--orbit-border-strong)] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-1.5 cursor-pointer orbit-focus-ring"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{ar ? 'تسجيل الخروج' : 'Sign Out'}</span>
                </button>
              </div>
            </div>

            {!auth.user.emailVerified && (
              <div className="p-3.5 rounded-xl bg-[var(--orbit-surface-subtle)] border border-[var(--orbit-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-[var(--orbit-text-secondary)] leading-relaxed">
                  {ar
                    ? 'لم يتم تأكيد بريدك الإلكتروني بعد. يُنصح بتأكيده لحماية الحساب وتفعيل ربط Google بأمان.'
                    : 'Your email is not verified yet. Confirm it to protect your account and support secure linking.'}
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={accountActionBusy !== null}
                    onClick={handleSendVerification}
                    className="min-h-[44px] sm:min-h-[38px] px-3 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 orbit-focus-ring"
                  >
                    <MailCheck className="w-3.5 h-3.5" />
                    <span>
                      {accountActionBusy === 'verify'
                        ? ar
                          ? 'جاري الإرسال...'
                          : 'Sending...'
                        : ar
                          ? 'إرسال رابط التأكيد'
                          : 'Send Verification Email'}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={accountActionBusy !== null}
                    onClick={handleRefreshVerification}
                    className="min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-[var(--orbit-border-strong)] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 orbit-focus-ring"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>
                      {accountActionBusy === 'refresh'
                        ? ar
                          ? 'جاري التحديث...'
                          : 'Checking...'
                        : ar
                          ? 'تحديث الحالة'
                          : 'Refresh Status'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Connected Sign-In Methods & Safe Account Linking */}
            <div className="p-4 rounded-xl bg-[var(--orbit-bg)] border border-[var(--orbit-border)] space-y-3">
              <div className="text-xs font-medium text-[var(--orbit-text)]">
                {ar ? 'طرق تسجيل الدخول المرتبطة' : 'Connected Sign-In Methods'}
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-[var(--orbit-border)]">
                <div className="text-xs text-[var(--orbit-text-secondary)] flex items-center gap-2">
                  <KeyRound className="w-3.5 h-3.5 text-[var(--orbit-accent-soft)] shrink-0" />
                  <span>{ar ? 'البريد الإلكتروني وكلمة المرور' : 'Email & Password'}</span>
                </div>
                <span className="text-[11px] font-medium text-[var(--orbit-text-muted)]">
                  {hasPasswordProvider
                    ? ar
                      ? 'متصل'
                      : 'Connected'
                    : ar
                      ? 'غير متصل'
                      : 'Not linked'}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="text-xs text-[var(--orbit-text-secondary)] flex items-center gap-2">
                  <GoogleMark className="w-4 h-4 shrink-0" />
                  <span>{ar ? 'حساب Google (هوية أساسية فقط)' : 'Google Account (identity only)'}</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {hasGoogleProvider ? (
                    <>
                      <span className="text-[11px] font-medium text-[var(--orbit-text-muted)]">
                        {ar ? 'متصل' : 'Connected'}
                      </span>
                      {allowUnlinkGoogle && (
                        <button
                          type="button"
                          disabled={accountActionBusy !== null}
                          onClick={handleUnlinkGoogle}
                          className="min-h-[40px] sm:min-h-[34px] px-3 rounded-lg border border-[var(--orbit-border-strong)] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 orbit-focus-ring"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          <span>
                            {accountActionBusy === 'unlink'
                              ? ar
                                ? 'جاري الفصل...'
                                : 'Unlinking...'
                              : ar
                                ? 'فصل Google'
                                : 'Unlink Google'}
                          </span>
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={accountActionBusy !== null || !authInteractive}
                      onClick={handleLinkGoogle}
                      className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl bg-[var(--orbit-surface)] border border-[var(--orbit-border-strong)] hover:bg-[var(--orbit-elevated)] text-xs font-medium text-[var(--orbit-text)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 orbit-focus-ring"
                    >
                      <GoogleMark className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {accountActionBusy === 'link'
                          ? ar
                            ? 'جاري الربط...'
                            : 'Linking...'
                          : ar
                            ? 'ربط حساب Google'
                            : 'Link Google Account'}
                      </span>
                    </button>
                  )}
                </div>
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
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!authInteractive || googleBusy}
                onClick={() => handleGoogleSignIn(false)}
                className="min-h-[44px] sm:min-h-[42px] px-4 rounded-xl bg-white text-[#1f1f1f] border border-[#dadce0] hover:bg-[#f8f9fa] active:bg-[#f1f3f4] text-xs sm:text-[13px] font-medium inline-flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed orbit-focus-ring"
              >
                <GoogleMark className="w-4 h-4 shrink-0" />
                <span>
                  {googleBusy
                    ? ar
                      ? 'جاري فتح Google...'
                      : 'Opening Google...'
                    : ar
                      ? 'المتابعة باستخدام Google'
                      : 'Continue with Google'}
                </span>
              </button>
              <button
                type="button"
                disabled={!authInteractive || googleBusy}
                onClick={() => openModal('signin')}
                className="min-h-[44px] sm:min-h-[42px] px-4 rounded-xl orbit-btn-primary text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed orbit-focus-ring"
              >
                <LogIn className="w-4 h-4" />
                <span>{ar ? 'تسجيل الدخول' : 'Sign In'}</span>
              </button>
              <button
                type="button"
                disabled={!authInteractive || googleBusy}
                onClick={() => openModal('signup')}
                className="min-h-[44px] sm:min-h-[42px] px-4 rounded-xl orbit-btn-secondary text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed orbit-focus-ring"
              >
                <UserPlus className="w-4 h-4" />
                <span>{ar ? 'إنشاء حساب' : 'Create Account'}</span>
              </button>
              <button
                type="button"
                disabled={!authInteractive || googleBusy}
                onClick={() => openModal('reset')}
                className="min-h-[44px] sm:min-h-[42px] px-4 rounded-xl border border-[var(--orbit-border)] text-xs font-medium text-[var(--orbit-text-secondary)] hover:text-[var(--orbit-text)] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed orbit-focus-ring"
              >
                <KeyRound className="w-4 h-4" />
                <span>{ar ? 'استعادة كلمة المرور' : 'Reset Password'}</span>
              </button>
            </div>
            <p className="text-[11px] text-[var(--orbit-text-muted)] leading-relaxed">
              {ar
                ? 'تسجيل الدخول عبر Google يطلب الاسم والبريد الإلكتروني الأساسي فقط ولا يمنح أي صلاحية للوصول إلى رسائل Gmail أو الملفات.'
                : 'Google Sign-In requests only basic profile identity and never accesses Gmail messages, Drive, Contacts, or Calendar.'}
            </p>
          </div>
        )}

        <OrbitDialog
          open={Boolean(modalMode)}
          onClose={() => setModalMode(null)}
          disableClose={submitting || googleBusy}
          closeLabel={ar ? 'إغلاق' : 'Close'}
          size="md"
          title={
            modalMode === 'signin'
              ? ar
                ? 'تسجيل الدخول إلى ORBIT'
                : 'Sign In to ORBIT'
              : modalMode === 'signup'
                ? ar
                  ? 'إنشاء حساب ORBIT'
                  : 'Create ORBIT Account'
                : ar
                  ? 'إعادة تعيين كلمة المرور'
                  : 'Reset Password'
          }
        >
          <div className="space-y-4">
            {modalMode !== 'reset' && (
              <>
                <button
                  type="button"
                  disabled={!authInteractive || googleBusy || submitting}
                  onClick={() => handleGoogleSignIn(true)}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-white text-[#1f1f1f] border border-[#dadce0] hover:bg-[#f8f9fa] active:bg-[#f1f3f4] text-sm font-medium inline-flex items-center justify-center gap-2.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed orbit-focus-ring"
                >
                  <GoogleMark className="w-4 h-4 shrink-0" />
                  <span>
                    {googleBusy
                      ? ar
                        ? 'جاري فتح Google...'
                        : 'Opening Google...'
                      : ar
                        ? 'المتابعة باستخدام Google'
                        : 'Continue with Google'}
                  </span>
                </button>
                <div className="flex items-center gap-3 text-[11px] text-[var(--orbit-text-muted)]">
                  <span className="h-px flex-1 bg-[var(--orbit-border)]" />
                  <span>{ar ? 'أو بالبريد الإلكتروني' : 'or with email'}</span>
                  <span className="h-px flex-1 bg-[var(--orbit-border)]" />
                </div>
              </>
            )}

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
                    className="w-full min-h-[44px] sm:min-h-[42px] px-3 rounded-xl orbit-input text-base sm:text-sm"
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
                  className="w-full min-h-[44px] sm:min-h-[42px] px-3 rounded-xl orbit-input text-base sm:text-sm"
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
                    className="w-full min-h-[44px] sm:min-h-[42px] px-3 rounded-xl orbit-input text-base sm:text-sm"
                  />
                </div>
              )}

              {formError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-[var(--orbit-danger-bg)] border border-[var(--orbit-danger-border)] text-xs text-[var(--orbit-danger-text)]"
                >
                  {formError}
                </div>
              )}

              {formSuccess && (
                <div
                  role="status"
                  className="p-3 rounded-xl bg-[var(--orbit-elevated)] border border-[var(--orbit-accent)] text-xs text-[var(--orbit-text)]"
                >
                  {formSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || googleBusy}
                className="w-full min-h-[44px] sm:min-h-[42px] rounded-xl orbit-btn-primary text-sm font-medium cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed orbit-focus-ring"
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
                    className="hover:text-[var(--orbit-text)] cursor-pointer min-h-[36px]"
                  >
                    {ar ? 'لديك حساب بالفعل؟ دخول' : 'Already have an account? Sign in'}
                  </button>
                )}
                {modalMode === 'signin' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openModal('signup')}
                      className="hover:text-[var(--orbit-text)] cursor-pointer min-h-[36px]"
                    >
                      {ar ? 'إنشاء حساب جديد' : 'Create new account'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openModal('reset')}
                      className="hover:text-[var(--orbit-text)] cursor-pointer min-h-[36px]"
                    >
                      {ar ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                    </button>
                  </>
                )}
              </div>
            </form>
          </div>
        </OrbitDialog>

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
      </div>
    </section>
  );
}
