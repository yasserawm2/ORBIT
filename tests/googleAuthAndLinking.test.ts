import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthCredential } from 'firebase/auth';
import {
  canUnlinkProvider,
  clearPendingGoogleLink,
  createOrbitGoogleProvider,
  evaluateAccountLinkSafety,
  extractSafeAuthErrorCode,
  getPendingGoogleLinkEmail,
  getUserProviderIds,
  logSafeAuthDiagnostic,
  mapFirebaseAuthError,
  setPendingGoogleLinkForTests,
  subscribePendingGoogleLink,
  validateEmailFormat,
  validatePasswordStrength,
} from '../src/firebase/auth.ts';

describe('Google OAuth provider configuration & scope discipline', () => {
  it('uses account chooser and requests zero Gmail inbox, Drive, Contacts, or Calendar scopes', () => {
    const provider = createOrbitGoogleProvider();
    assert.equal(provider.providerId, 'google.com');
    const customParams = (provider as unknown as { getCustomParameters?: () => Record<string, string> })
      .getCustomParameters?.();
    assert.equal(customParams?.prompt, 'select_account');

    const scopes = (provider as unknown as { getScopes?: () => string[] }).getScopes?.() ?? [];
    // Firebase GoogleAuthProvider includes at most the default basic identity scope (`profile`).
    for (const scope of scopes) {
      assert.equal(/gmail|mail\.google\.com|drive|contacts|calendar/i.test(scope), false);
    }

    const authSource = fs.readFileSync(path.resolve(process.cwd(), 'src/firebase/auth.ts'), 'utf8');
    assert.equal(/googleapis\.com\/auth\/(gmail|drive|contacts|calendar)/i.test(authSource), false);
    assert.equal(/addScope\s*\(/i.test(authSource), false);
  });
});

describe('Safe ownership-verified account linking policy', () => {
  it('permits linking Google to an unlinked Email/Password account with matching email', () => {
    const result = evaluateAccountLinkSafety({
      currentUserEmail: 'user@example.com',
      currentProviders: ['password'],
      incomingEmail: 'USER@example.com',
      incomingProviderId: 'google.com',
    });
    assert.deepEqual(result, { allowed: true });
  });

  it('blocks linking when email differs so two separate accounts are never auto-merged', () => {
    const result = evaluateAccountLinkSafety({
      currentUserEmail: 'alice@example.com',
      currentProviders: ['password'],
      incomingEmail: 'bob@example.com',
      incomingProviderId: 'google.com',
    });
    assert.deepEqual(result, { allowed: false, reason: 'email_mismatch' });
  });

  it('blocks duplicate linking and credential collisions', () => {
    assert.deepEqual(
      evaluateAccountLinkSafety({
        currentUserEmail: 'user@example.com',
        currentProviders: ['password', 'google.com'],
        incomingProviderId: 'google.com',
      }),
      { allowed: false, reason: 'already_linked' }
    );
    assert.deepEqual(
      evaluateAccountLinkSafety({
        currentUserEmail: 'user@example.com',
        currentProviders: ['password'],
        incomingProviderId: 'google.com',
        errorCode: 'auth/credential-already-in-use',
      }),
      { allowed: false, reason: 'credential_already_in_use' }
    );
    assert.deepEqual(
      evaluateAccountLinkSafety({
        currentUserEmail: 'user@example.com',
        currentProviders: ['password'],
        incomingProviderId: 'google.com',
        errorCode: 'auth/account-exists-with-different-credential',
      }),
      { allowed: false, reason: 'account_exists_with_different_credential' }
    );
  });

  it('prevents unlinking the user’s last remaining sign-in method', () => {
    assert.equal(canUnlinkProvider(['password', 'google.com'], 'google.com'), true);
    assert.equal(canUnlinkProvider(['google.com'], 'google.com'), false);
    assert.equal(canUnlinkProvider(['password'], 'password'), false);
  });

  it('deduplicates provider IDs cleanly', () => {
    const providers = getUserProviderIds({
      providerData: [
        { providerId: 'password' },
        { providerId: 'google.com' },
        { providerId: 'google.com' },
      ] as never,
    });
    assert.deepEqual(providers, ['password', 'google.com']);
    assert.deepEqual(getUserProviderIds(null), []);
  });
});

describe('Pending Google link in-memory lifecycle & TTL', () => {
  it('notifies subscribers, expires after 10 minutes, and clears safely', () => {
    const observed: Array<string | null> = [];
    const unsubscribe = subscribePendingGoogleLink((email) => observed.push(email));
    try {
      const t0 = Date.now();
      setPendingGoogleLinkForTests({
        email: 'member@example.com',
        credential: {} as AuthCredential,
        createdAtMs: t0,
      });
      assert.equal(getPendingGoogleLinkEmail(t0 + 60_000), 'member@example.com');
      assert.equal(getPendingGoogleLinkEmail(t0 + 10 * 60 * 1000 + 1), null);

      clearPendingGoogleLink();
      assert.equal(getPendingGoogleLinkEmail(), null);
      assert.ok(observed.includes(null));
    } finally {
      unsubscribe();
      clearPendingGoogleLink();
    }
  });
});

describe('EN/AR error messages & input validation', () => {
  it('returns calm localized messages for Google OAuth and account linking error codes', () => {
    const codes = [
      'auth/account-exists-with-different-credential',
      'auth/credential-already-in-use',
      'auth/provider-already-linked',
      'auth/popup-blocked',
      'auth/popup-closed-by-user',
      'auth/unauthorized-domain',
    ];
    for (const code of codes) {
      const en = mapFirebaseAuthError({ code }, 'en');
      const ar = mapFirebaseAuthError({ code }, 'ar');
      assert.ok(en.length > 10, `expected EN message for ${code}`);
      assert.ok(ar.length > 10, `expected AR message for ${code}`);
      assert.ok(/[\u0600-\u06FF]/.test(ar), `expected Arabic script for ${code}`);
      assert.equal(en.includes(code), false, `must not leak raw SDK code ${code}`);
      assert.equal(ar.includes(code), false, `must not leak raw SDK code ${code}`);
    }
  });

  it('validates email format and minimum password strength', () => {
    assert.equal(validateEmailFormat('valid.user@example.com', 'en').valid, true);
    assert.equal(validateEmailFormat('not-an-email', 'en').valid, false);
    assert.equal(validateEmailFormat('', 'ar').valid, false);

    assert.equal(validatePasswordStrength('1234567', 'en').valid, false);
    assert.equal(validatePasswordStrength('12345678', 'en').valid, true);
    assert.equal(validatePasswordStrength('a'.repeat(129), 'ar').valid, false);
  });

  it('classifies API key, config, and referrer errors without falling back to the generic message', () => {
    const genericEn = mapFirebaseAuthError({ code: 'auth/unknown-future-code' }, 'en');
    const genericAr = mapFirebaseAuthError({ code: 'auth/unknown-future-code' }, 'ar');
    const specificCodes = [
      'auth/invalid-api-key',
      'auth/api-key-not-valid.-please-pass-a-valid-api-key.',
      'auth/configuration-not-found',
      'auth/admin-restricted-operation',
      'auth/project-not-found',
      'auth/app-not-authorized',
      'auth/requests-from-referer-https://orbit-g0cn.onrender.com-are-blocked.',
    ];
    for (const code of specificCodes) {
      assert.notEqual(mapFirebaseAuthError({ code }, 'en'), genericEn, code);
      assert.notEqual(mapFirebaseAuthError({ code }, 'ar'), genericAr, code);
    }

    assert.equal(
      extractSafeAuthErrorCode({
        code: 'auth/requests-from-referer-https://secret.example-are-blocked.',
      }),
      'auth/requests-from-referer-blocked'
    );
    assert.equal(extractSafeAuthErrorCode({ message: 'AIzaSecretPasswordLeak' }), 'non_auth_error');

    const warnings: string[] = [];
    const origWarn = console.warn;
    console.warn = (msg?: unknown) => warnings.push(String(msg ?? ''));
    try {
      const code = logSafeAuthDiagnostic('sign_up_email', {
        code: 'auth/invalid-api-key',
        message: 'email=private@example.com password=MyPassword123 key=AIzaSecret12345',
      });
      assert.equal(code, 'auth/invalid-api-key');
      assert.equal(warnings.length, 1);
      assert.ok(warnings[0].includes('auth/invalid-api-key'));
      assert.equal(warnings[0].includes('private@example.com'), false);
      assert.equal(warnings[0].includes('MyPassword123'), false);
      assert.equal(warnings[0].includes('AIzaSecret12345'), false);
    } finally {
      console.warn = origWarn;
    }
  });
});
