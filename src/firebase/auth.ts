import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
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
import { isFirebaseConfigured } from './config';

export interface AuthValidationResult {
  valid: boolean;
  message?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
 * Maps Firebase Auth error codes to calm, non-enumerating EN/AR user messages.
 * Never exposes raw SDK stack traces or internal configuration details.
 */
export function mapFirebaseAuthError(error: unknown, language: Language): string {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';

  const ar = language === 'ar';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-login-credentials':
      return ar
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        : 'Invalid email or password.';
    case 'auth/invalid-email':
      return ar ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'The email address format is invalid.';
    case 'auth/email-already-in-use':
      return ar
        ? 'هذا البريد الإلكتروني مسجل بالفعل. حاول تسجيل الدخول.'
        : 'This email is already registered. Try signing in instead.';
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
        ? 'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور غير مفعّل بعد في إعدادات Firebase.'
        : 'Email/Password sign-in is not yet enabled in Firebase Console.';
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

export interface AuthActionResult<T = void> {
  ok: boolean;
  data?: T;
  message?: string;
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
      message:
        language === 'ar'
          ? 'إعدادات Firebase غير مكتملة. يمكنك الاستمرار في الوضع المحلي.'
          : 'Firebase configuration is incomplete. You can continue using Guest Mode locally.',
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
    return { ok: true, data: credential.user };
  } catch (error: unknown) {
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
      message:
        language === 'ar'
          ? 'إعدادات Firebase غير مكتملة. يمكنك الاستمرار في الوضع المحلي.'
          : 'Firebase configuration is incomplete. You can continue using Guest Mode locally.',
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
      message:
        language === 'ar'
          ? 'إعدادات Firebase غير مكتملة حالياً.'
          : 'Firebase configuration is incomplete right now.',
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
    return { ok: false, message: mapFirebaseAuthError(error, language) };
  }
}

export async function signOutAccountSafely(
  reason: TeardownReason = 'sign_out'
): Promise<{ ok: boolean; cache?: CacheTeardownResult }> {
  if (!isFirebaseConfigured()) {
    return { ok: true };
  }
  const services = initOrbitFirebase();
  const cache = await teardownFirestoreCacheSafely(services.db, reason);
  await signOut(services.auth);
  resetCachedFirebaseServicesRef();
  return { ok: true, cache };
}
