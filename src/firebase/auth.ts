import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getRedirectResult,
  linkWithCredential,
  linkWithPopup,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  unlink,
  updateProfile,
  type AuthCredential,
  type User,
} from 'firebase/auth';
import type { Language } from '../types/orbit';
import {
  getLastCloudUid,
  setLastCloudUid,
  teardownFirestoreCacheSafely,
  type CacheTeardownResult,
  type TeardownReason,
} from './cacheIsolation';
import { initOrbitFirebase, resetCachedFirebaseServicesRef } from './client';
import { isFirebaseConfigured, validateFirebaseConfig } from './config';

export interface AuthValidationResult {
  valid: boolean;
  message?: string;
}

export type AuthActionCode =
  | 'ACCOUNT_LINK_REQUIRED'
  | 'CREDENTIAL_IN_USE'
  | 'ALREADY_LINKED'
  | 'EMAIL_MISMATCH'
  | 'POPUP_BLOCKED'
  | 'POPUP_CLOSED'
  | 'UNAUTHORIZED_DOMAIN'
  | 'CANNOT_UNLINK_LAST'
  | 'CONFIG_MISSING';

export interface AuthActionResult<T = void> {
  ok: boolean;
  data?: T;
  code?: AuthActionCode;
  pendingEmail?: string;
  message?: string;
}

export interface PendingGoogleLink {
  email: string;
  credential: AuthCredential;
  createdAtMs: number;
}

const PENDING_LINK_TTL_MS = 10 * 60 * 1000; // 10 minutes in-memory only
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Stored strictly in JS memory — never persisted to localStorage, sessionStorage, or cookies.
let pendingGoogleLink: PendingGoogleLink | null = null;
const pendingLinkListeners = new Set<(email: string | null) => void>();

function notifyPendingLinkListeners(): void {
  const email = getPendingGoogleLinkEmail();
  for (const listener of pendingLinkListeners) {
    listener(email);
  }
}

export function subscribePendingGoogleLink(listener: (email: string | null) => void): () => void {
  pendingLinkListeners.add(listener);
  return () => {
    pendingLinkListeners.delete(listener);
  };
}

export function getPendingGoogleLinkEmail(nowMs: number = Date.now()): string | null {
  if (!pendingGoogleLink) return null;
  if (nowMs - pendingGoogleLink.createdAtMs > PENDING_LINK_TTL_MS) {
    pendingGoogleLink = null;
    return null;
  }
  return pendingGoogleLink.email;
}

export function clearPendingGoogleLink(): void {
  pendingGoogleLink = null;
  notifyPendingLinkListeners();
}

export function setPendingGoogleLinkForTests(link: PendingGoogleLink | null): void {
  pendingGoogleLink = link;
  notifyPendingLinkListeners();
}

/**
 * Pure policy check enforcing safe, ownership-verified account linking.
 * Never merges two separate accounts automatically and never unlinks a user's last sign-in method.
 */
export function evaluateAccountLinkSafety(params: {
  currentUserEmail: string | null | undefined;
  currentProviders: readonly string[];
  incomingEmail?: string | null;
  incomingProviderId: 'google.com';
  errorCode?: string | null;
}): {
  allowed: boolean;
  reason?:
    | 'already_linked'
    | 'credential_already_in_use'
    | 'email_mismatch'
    | 'account_exists_with_different_credential';
} {
  const normalizedCode = (params.errorCode ?? '').trim().toLowerCase();
  if (normalizedCode === 'auth/account-exists-with-different-credential') {
    return { allowed: false, reason: 'account_exists_with_different_credential' };
  }
  if (normalizedCode === 'auth/credential-already-in-use') {
    return { allowed: false, reason: 'credential_already_in_use' };
  }
  if (
    normalizedCode === 'auth/provider-already-linked' ||
    params.currentProviders.includes(params.incomingProviderId)
  ) {
    return { allowed: false, reason: 'already_linked' };
  }

  const currentNorm = (params.currentUserEmail ?? '').trim().toLowerCase();
  const incomingNorm = (params.incomingEmail ?? '').trim().toLowerCase();
  if (currentNorm && incomingNorm && currentNorm !== incomingNorm) {
    return { allowed: false, reason: 'email_mismatch' };
  }

  return { allowed: true };
}

export function canUnlinkProvider(
  currentProviders: readonly string[],
  providerToRemove: string
): boolean {
  const remaining = currentProviders.filter((id) => id !== providerToRemove);
  return remaining.length >= 1;
}

export function getUserProviderIds(user: Pick<User, 'providerData'> | null | undefined): string[] {
  if (!user || !Array.isArray(user.providerData)) return [];
  return Array.from(
    new Set(user.providerData.map((p) => p?.providerId).filter((id): id is string => Boolean(id)))
  );
}

/**
 * Builds the official Firebase Google OAuth provider with minimal identity scopes ONLY.
 * Never requests Gmail inbox access, Drive, Contacts, or Calendar scopes.
 */
export function createOrbitGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

export function validateEmailFormat(email: string, language: Language): AuthValidationResult {
  const trimmed = email.trim();
  if (!trimmed) {
    return {
      valid: false,
      message: language === 'ar' ? 'يرجى إدخال البريد الإلكتروني.' : 'Please enter your email address.',
    };
  }
  if (trimmed.length > 254 || !EMAIL_PATTERN.test(trimmed)) {
    return {
      valid: false,
      message:
        language === 'ar'
          ? 'يرجى إدخال بريد إلكتروني صحيح.'
          : 'Please enter a valid email address.',
    };
  }
  return { valid: true };
}

export function validatePasswordStrength(password: string, language: Language): AuthValidationResult {
  if (!password || password.length < 8) {
    return {
      valid: false,
      message:
        language === 'ar'
          ? 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل.'
          : 'Password must be at least 8 characters long.',
    };
  }
  if (password.length > 128) {
    return {
      valid: false,
      message:
        language === 'ar'
          ? 'كلمة المرور طويلة جداً.'
          : 'Password is too long.',
    };
  }
  return { valid: true };
}

/**
 * Extracts only a strict allowlisted Firebase Auth error code (`auth/...`) so diagnostics
 * never expose raw SDK messages, API keys, emails, passwords, tokens, or stack traces.
 */
export function extractSafeAuthErrorCode(error: unknown): string {
  const raw =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.trim().toLowerCase()
      : '';
  if (!raw) return 'non_auth_error';
  if (raw.startsWith('auth/requests-from-referer-')) {
    return 'auth/requests-from-referer-blocked';
  }
  return /^auth\/[a-z0-9._-]{1,80}$/.test(raw) ? raw : 'non_auth_error';
}

export function logSafeAuthDiagnostic(action: string, error: unknown): string {
  const code = extractSafeAuthErrorCode(error);
  if (typeof console !== 'undefined' && typeof console.warn === 'function') {
    console.warn(`[ORBIT Auth] action=${action} code=${code}`);
  }
  return code;
}

function getConfigErrorMessage(language: Language): string {
  const validation = validateFirebaseConfig();
  const ar = language === 'ar';
  if (validation.configIssue === 'invalid_api_key_format') {
    return ar
      ? 'تنسيق مفتاح Firebase API غير صحيح. أضف قيمة المفتاح فقط في VITE_FIREBASE_API_KEY وليس كائن firebaseConfig كاملاً.'
      : 'Firebase API key format is invalid. Set only the raw key string in VITE_FIREBASE_API_KEY, not the full firebaseConfig object.';
  }
  return ar
    ? 'إعدادات Firebase غير مكتملة. يمكنك الاستمرار في الوضع المحلي.'
    : 'Firebase configuration is incomplete. You can continue using Guest Mode locally.';
}

/**
 * Maps Firebase Auth error codes to calm, non-enumerating EN/AR user messages.
 * Never exposes raw SDK stack traces, tokens, or internal configuration details.
 */
export function mapFirebaseAuthError(error: unknown, language: Language): string {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.trim().toLowerCase()
      : '';

  const ar = language === 'ar';
  if (code.startsWith('auth/requests-from-referer-')) {
    return ar
      ? 'تم حظر هذا النطاق بواسطة قيود مفتاح API في Google Cloud Console. أضف النطاق الحالي ضمن HTTP Referrers المسموح بها.'
      : 'This domain is blocked by API key referrer restrictions in Google Cloud Console. Add the current origin to allowed HTTP referrers.';
  }

  switch (code) {
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
      return ar
        ? 'مفتاح Firebase API غير صالح. تأكد من إدخال قيمة المفتاح فقط في VITE_FIREBASE_API_KEY (وليس كود firebaseConfig كاملاً) ثم أعد النشر.'
        : 'Firebase API key is invalid. Set only the raw key string in VITE_FIREBASE_API_KEY (not the full firebaseConfig snippet) and redeploy.';
    case 'auth/configuration-not-found':
      return ar
        ? 'لم يتم العثور على إعدادات Firebase Authentication لهذا المشروع. تأكد من تفعيل المصادقة ومطابقة projectId.'
        : 'Firebase Authentication configuration was not found for this project. Verify Authentication is initialized and projectId matches.';
    case 'auth/admin-restricted-operation':
      return ar
        ? 'إنشاء الحسابات أو هذه العملية مقيدة حالياً في إعدادات Firebase Authentication.'
        : 'This sign-in or signup operation is currently restricted in Firebase Authentication settings.';
    case 'auth/project-not-found':
    case 'auth/app-not-authorized':
      return ar
        ? 'هذا التطبيق غير مصرح به لمشروع Firebase المحدد. تحقق من مطابقة إعدادات المشروع.'
        : 'This app is not authorized for the configured Firebase project. Verify project settings match.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      return ar
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        : 'Invalid email or password.';
    case 'auth/invalid-email':
      return ar ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'The email address format is invalid.';
    case 'auth/missing-email':
      return ar ? 'يرجى إدخال البريد الإلكتروني.' : 'Please enter your email address.';
    case 'auth/missing-password':
      return ar ? 'يرجى إدخال كلمة المرور.' : 'Please enter your password.';
    case 'auth/email-already-in-use':
    case 'auth/email-already-exists':
      return ar
        ? 'هذا البريد الإلكتروني مسجل بالفعل. حاول تسجيل الدخول.'
        : 'This email is already registered. Try signing in instead.';
    case 'auth/account-exists-with-different-credential':
      return ar
        ? 'يوجد حساب مسجل بهذا البريد الإلكتروني بطريقة دخول أخرى. سجّل الدخول أولاً ببريدك الإلكتروني وكلمة المرور لربط حساب Google بأمان دون فقدان بياناتك.'
        : 'An account already exists with this email using a different sign-in method. Sign in with your email and password first to securely link your Google account without losing your data.';
    case 'auth/credential-already-in-use':
      return ar
        ? 'حساب Google هذا مرتبط بالفعل بحساب آخر. لا يمكن دمج حسابين مختلفين تلقائياً.'
        : 'This Google account is already linked to a different user account. Separate accounts cannot be merged automatically.';
    case 'auth/provider-already-linked':
      return ar
        ? 'حساب Google مرتبط بالفعل بحسابك الحالي.'
        : 'A Google account is already linked to your account.';
    case 'auth/popup-blocked':
      return ar
        ? 'قام المتصفح بحظر نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة لهذا الموقع ثم المحاولة مجدداً.'
        : 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return ar
        ? 'تم إلغاء تسجيل الدخول عبر Google قبل اكتماله.'
        : 'Google sign-in was cancelled before finishing.';
    case 'auth/unauthorized-domain':
      return ar
        ? 'هذا النطاق غير مضاف بعد ضمن النطاقات المصرح بها في إعدادات Firebase Authentication.'
        : 'This domain is not yet listed under Authorized Domains in Firebase Authentication settings.';
    case 'auth/web-storage-unsupported':
      return ar
        ? 'المتصفح يمنع تخزين الجلسة في هذا الوضع. جرّب فتح ORBIT في علامة تبويب عادية.'
        : 'Session storage is blocked in this browser mode. Try opening ORBIT in a standard tab.';
    case 'auth/weak-password':
      return ar
        ? 'كلمة المرور ضعيفة جداً. اختر 8 أحرف على الأقل.'
        : 'Password is too weak. Use at least 8 characters.';
    case 'auth/too-many-requests':
      return ar
        ? 'محاولات كثيرة متتالية. يرجى الانتظار قليلاً ثم إعادة المحاولة.'
        : 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return ar
        ? 'تعذر الاتصال بالشبكة. تحقق من اتصالك وحاول مجدداً.'
        : 'Network connection failed. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return ar
        ? 'طريقة تسجيل الدخول هذه غير مفعّلة بعد في إعدادات Firebase Console.'
        : 'This sign-in provider is not yet enabled in Firebase Console.';
    case 'auth/requires-recent-login':
      return ar
        ? 'لحماية حسابك، يرجى إعادة تسجيل الدخول ثم المحاولة مرة أخرى.'
        : 'For your security, please sign in again and retry.';
    case 'auth/user-disabled':
      return ar ? 'تم تعطيل هذا الحساب.' : 'This account has been disabled.';
    default:
      return ar
        ? 'حدث خطأ أثناء المصادقة. يرجى المحاولة مجدداً.'
        : 'Authentication could not be completed. Please try again.';
  }
}

function getErrorCode(error: unknown): string {
  return error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code.toLowerCase()
    : '';
}

function getErrorEmail(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'customData' in error &&
    typeof (error as { customData?: unknown }).customData === 'object' &&
    (error as { customData?: { email?: unknown } }).customData?.email
  ) {
    return String((error as { customData: { email: string } }).customData.email).trim();
  }
  return '';
}

export async function signUpWithEmail(params: {
  email: string;
  password: string;
  displayName?: string;
  language: Language;
}): Promise<AuthActionResult<User>> {
  const { email, password, displayName, language } = params;
  if (!isFirebaseConfigured()) {
    return {
      ok: false,
      code: 'CONFIG_MISSING',
      message: getConfigErrorMessage(language),
    };
  }
  const emailCheck = validateEmailFormat(email, language);
  if (!emailCheck.valid) return { ok: false, message: emailCheck.message };
  const passCheck = validatePasswordStrength(password, language);
  if (!passCheck.valid) return { ok: false, message: passCheck.message };

  try {
    const { auth, db } = initOrbitFirebase();
    auth.languageCode = language;
    const priorUid = getLastCloudUid();
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (priorUid && priorUid !== credential.user.uid) {
      await teardownFirestoreCacheSafely(db, 'account_switch');
      resetCachedFirebaseServicesRef();
    }
    setLastCloudUid(credential.user.uid);
    const cleanedName = displayName?.trim().slice(0, 100);
    if (cleanedName) {
      await updateProfile(credential.user, { displayName: cleanedName }).catch(() => {});
    }
    // Send verification email automatically on signup (non-blocking if throttled)
    await sendEmailVerification(credential.user).catch(() => {});
    return {
      ok: true,
      data: credential.user,
      message:
        language === 'ar'
          ? 'تم إنشاء الحساب وإرسال رسالة تأكيد إلى بريدك الإلكتروني.'
          : 'Account created. A verification link has been sent to your email.',
    };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('sign_up_email', error);
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

export async function signInWithEmail(params: {
  email: string;
  password: string;
  language: Language;
}): Promise<AuthActionResult<User>> {
  const { email, password, language } = params;
  if (!isFirebaseConfigured()) {
    return {
      ok: false,
      code: 'CONFIG_MISSING',
      message: getConfigErrorMessage(language),
    };
  }
  const emailCheck = validateEmailFormat(email, language);
  if (!emailCheck.valid) return { ok: false, message: emailCheck.message };
  if (!password) {
    return {
      ok: false,
      message: language === 'ar' ? 'يرجى إدخال كلمة المرور.' : 'Please enter your password.',
    };
  }

  try {
    const { auth, db } = initOrbitFirebase();
    auth.languageCode = language;
    const priorUid = getLastCloudUid();
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (priorUid && priorUid !== credential.user.uid) {
      await teardownFirestoreCacheSafely(db, 'account_switch');
      resetCachedFirebaseServicesRef();
    }
    setLastCloudUid(credential.user.uid);
    return { ok: true, data: credential.user };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('sign_in_email', error);
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

/**
 * Signs in with the official Firebase Google OAuth provider (popup-first for iframe safety).
 * On account collision (`auth/account-exists-with-different-credential`), stores the pending
 * Google credential strictly in JS memory and asks the user to verify ownership via their
 * existing Email/Password account before linking — never merging accounts automatically.
 */
export async function signInWithGoogle(params: {
  language: Language;
}): Promise<AuthActionResult<User>> {
  const { language } = params;
  if (!isFirebaseConfigured()) {
    return {
      ok: false,
      code: 'CONFIG_MISSING',
      message: getConfigErrorMessage(language),
    };
  }

  try {
    const { auth, db } = initOrbitFirebase();
    auth.languageCode = language;
    const priorUid = getLastCloudUid();
    const provider = createOrbitGoogleProvider();
    const result = await signInWithPopup(auth, provider);
    if (priorUid && priorUid !== result.user.uid) {
      await teardownFirestoreCacheSafely(db, 'account_switch');
      resetCachedFirebaseServicesRef();
    }
    setLastCloudUid(result.user.uid);
    clearPendingGoogleLink();
    return { ok: true, data: result.user };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('sign_in_google', error);
    const code = getErrorCode(error);
    if (code === 'auth/account-exists-with-different-credential') {
      const pendingCred = GoogleAuthProvider.credentialFromError(
        error as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]
      );
      const email = getErrorEmail(error);
      if (pendingCred && email) {
        pendingGoogleLink = { email, credential: pendingCred, createdAtMs: Date.now() };
        notifyPendingLinkListeners();
      }
      return {
        ok: false,
        code: 'ACCOUNT_LINK_REQUIRED',
        pendingEmail: email || undefined,
        message: mapFirebaseAuthError(error, language),
      };
    }
    if (code === 'auth/popup-blocked') {
      return { ok: false, code: 'POPUP_BLOCKED', message: mapFirebaseAuthError(error, language) };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, code: 'POPUP_CLOSED', message: mapFirebaseAuthError(error, language) };
    }
    if (code === 'auth/unauthorized-domain') {
      return { ok: false, code: 'UNAUTHORIZED_DOMAIN', message: mapFirebaseAuthError(error, language) };
    }
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

/**
 * Safely completes any redirect-based Google sign-in result if one occurred on mobile.
 * Never throws during normal page loads or Guest Mode.
 */
export async function completeGoogleRedirectSignIn(): Promise<AuthActionResult<User | null>> {
  if (!isFirebaseConfigured()) return { ok: true, data: null };
  try {
    const { auth, db } = initOrbitFirebase();
    const priorUid = getLastCloudUid();
    const result = await getRedirectResult(auth);
    if (!result) return { ok: true, data: null };
    if (priorUid && priorUid !== result.user.uid) {
      await teardownFirestoreCacheSafely(db, 'account_switch');
      resetCachedFirebaseServicesRef();
    }
    setLastCloudUid(result.user.uid);
    clearPendingGoogleLink();
    return { ok: true, data: result.user };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('redirect_google', error);
    const code = getErrorCode(error);
    if (code === 'auth/account-exists-with-different-credential') {
      const pendingCred = GoogleAuthProvider.credentialFromError(
        error as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]
      );
      const email = getErrorEmail(error);
      if (pendingCred && email) {
        pendingGoogleLink = { email, credential: pendingCred, createdAtMs: Date.now() };
        notifyPendingLinkListeners();
      }
      return { ok: false, code: 'ACCOUNT_LINK_REQUIRED', pendingEmail: email || undefined };
    }
    return { ok: false };
  }
}

/**
 * Links Google OAuth to an already signed-in Email/Password user so their UID,
 * conversations, research briefs, tasks, notes, files, and settings remain intact.
 */
export async function linkGoogleToCurrentAccount(params: {
  user: User;
  language: Language;
}): Promise<AuthActionResult<User>> {
  const { user, language } = params;
  if (!isFirebaseConfigured()) {
    return {
      ok: false,
      code: 'CONFIG_MISSING',
      message: getConfigErrorMessage(language),
    };
  }

  const safetyPrecheck = evaluateAccountLinkSafety({
    currentUserEmail: user.email,
    currentProviders: getUserProviderIds(user),
    incomingProviderId: 'google.com',
  });
  if (!safetyPrecheck.allowed && safetyPrecheck.reason === 'already_linked') {
    return {
      ok: false,
      code: 'ALREADY_LINKED',
      message: mapFirebaseAuthError({ code: 'auth/provider-already-linked' }, language),
    };
  }

  try {
    const provider = createOrbitGoogleProvider();
    if (user.email) {
      provider.setCustomParameters({ prompt: 'select_account', login_hint: user.email });
    }
    const result = await linkWithPopup(user, provider);
    clearPendingGoogleLink();
    return {
      ok: true,
      data: result.user,
      message:
        language === 'ar'
          ? 'تم ربط حساب Google بحسابك الحالي بنجاح مع الاحتفاظ بجميع بياناتك.'
          : 'Google account linked securely. All of your existing workspace data is preserved.',
    };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('link_google', error);
    const code = getErrorCode(error);
    if (code === 'auth/credential-already-in-use') {
      return { ok: false, code: 'CREDENTIAL_IN_USE', message: mapFirebaseAuthError(error, language) };
    }
    if (code === 'auth/provider-already-linked') {
      return { ok: false, code: 'ALREADY_LINKED', message: mapFirebaseAuthError(error, language) };
    }
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

/**
 * Links a pending in-memory Google credential after the user proves ownership by
 * signing in to their existing Email/Password account with the matching email.
 */
export async function completePendingGoogleLink(params: {
  user: User;
  language: Language;
}): Promise<AuthActionResult<User>> {
  const { user, language } = params;
  const pendingEmail = getPendingGoogleLinkEmail();
  if (!pendingGoogleLink || !pendingEmail) {
    return {
      ok: false,
      message:
        language === 'ar'
          ? 'انتهت صلاحية طلب ربط Google. يمكنك إعادة المحاولة من زر ربط Google.'
          : 'The pending Google link request expired. You can retry using Link Google Account.',
    };
  }

  const safety = evaluateAccountLinkSafety({
    currentUserEmail: user.email,
    currentProviders: getUserProviderIds(user),
    incomingEmail: pendingEmail,
    incomingProviderId: 'google.com',
  });
  if (!safety.allowed) {
    if (safety.reason === 'email_mismatch') {
      return {
        ok: false,
        code: 'EMAIL_MISMATCH',
        message:
          language === 'ar'
            ? 'لا يتطابق بريد حسابك الحالي مع بريد Google المطلوب ربطه. لا يمكن دمج حسابين مختلفين.'
            : 'Your signed-in email does not match the pending Google email. Separate accounts cannot be merged.',
      };
    }
    if (safety.reason === 'already_linked') {
      clearPendingGoogleLink();
      return {
        ok: false,
        code: 'ALREADY_LINKED',
        message: mapFirebaseAuthError({ code: 'auth/provider-already-linked' }, language),
      };
    }
  }

  try {
    const result = await linkWithCredential(user, pendingGoogleLink.credential);
    clearPendingGoogleLink();
    return {
      ok: true,
      data: result.user,
      message:
        language === 'ar'
          ? 'تم التحقق وربط حساب Google بحسابك الحالي بنجاح مع الاحتفاظ بجميع بياناتك.'
          : 'Verified and linked your Google account. All existing data is preserved.',
    };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('complete_pending_google_link', error);
    clearPendingGoogleLink();
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

export async function unlinkGoogleFromCurrentAccount(params: {
  user: User;
  language: Language;
}): Promise<AuthActionResult<User>> {
  const { user, language } = params;
  const providers = getUserProviderIds(user);
  if (!canUnlinkProvider(providers, 'google.com')) {
    return {
      ok: false,
      code: 'CANNOT_UNLINK_LAST',
      message:
        language === 'ar'
          ? 'لا يمكن فصل Google لأنه طريقة الدخول الوحيدة لحسابك.'
          : 'Cannot unlink Google because it is your only sign-in method.',
    };
  }
  try {
    const updated = await unlink(user, 'google.com');
    return {
      ok: true,
      data: updated,
      message:
        language === 'ar'
          ? 'تم فصل حساب Google مع إبقاء دخولك عبر البريد الإلكتروني وكلمة المرور.'
          : 'Google unlinked. You can still sign in with Email and Password.',
    };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('unlink_google', error);
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

export async function sendAccountEmailVerification(params: {
  user: User;
  language: Language;
}): Promise<AuthActionResult> {
  const { user, language } = params;
  if (user.emailVerified) {
    return {
      ok: true,
      message:
        language === 'ar' ? 'بريدك الإلكتروني مؤكد بالفعل.' : 'Your email is already verified.',
    };
  }
  try {
    const { auth } = initOrbitFirebase();
    auth.languageCode = language;
    await sendEmailVerification(user);
    return {
      ok: true,
      message:
        language === 'ar'
          ? 'تم إرسال رسالة تأكيد جديدة إلى بريدك الإلكتروني.'
          : 'Verification email sent. Please check your inbox.',
    };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('send_verification', error);
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

export async function reloadCurrentUserVerification(params: {
  user: User;
  language: Language;
}): Promise<AuthActionResult<{ emailVerified: boolean }>> {
  const { user, language } = params;
  try {
    await reload(user);
    await user.getIdToken(true).catch(() => {});
    return {
      ok: true,
      data: { emailVerified: user.emailVerified },
      message: user.emailVerified
        ? language === 'ar'
          ? 'تم تأكيد بريدك الإلكتروني بنجاح.'
          : 'Email verification confirmed.'
        : language === 'ar'
          ? 'لم يُؤكَّد البريد بعد. افتح الرابط في بريدك ثم أعد التحديث.'
          : 'Email is not verified yet. Open the link in your inbox and refresh again.',
    };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('reload_verification', error);
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

export async function sendAccountPasswordReset(params: {
  email: string;
  language: Language;
}): Promise<AuthActionResult> {
  const { email, language } = params;
  if (!isFirebaseConfigured()) {
    return {
      ok: false,
      code: 'CONFIG_MISSING',
      message: getConfigErrorMessage(language),
    };
  }
  const emailCheck = validateEmailFormat(email, language);
  if (!emailCheck.valid) return { ok: false, message: emailCheck.message };

  try {
    const { auth } = initOrbitFirebase();
    auth.languageCode = language;
    await sendPasswordResetEmail(auth, email.trim());
    return {
      ok: true,
      message:
        language === 'ar'
          ? 'إذا كان هذا البريد مسجلاً، فقد تم إرسال رابط إعادة تعيين كلمة المرور.'
          : 'If this email is registered, a password reset link has been sent.',
    };
  } catch (error: unknown) {
    logSafeAuthDiagnostic('password_reset', error);
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

export async function signOutAccountSafely(
  reason: TeardownReason = 'sign_out'
): Promise<{ ok: boolean; cache?: CacheTeardownResult }> {
  clearPendingGoogleLink();
  if (!isFirebaseConfigured()) {
    return { ok: true };
  }
  const services = initOrbitFirebase();
  const cache = await teardownFirestoreCacheSafely(services.db, reason);
  await signOut(services.auth);
  resetCachedFirebaseServicesRef();
  return { ok: true, cache };
}
