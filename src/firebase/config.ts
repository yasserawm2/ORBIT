import type { FirebaseOptions } from 'firebase/app';

export const ORBIT_FIREBASE_PROJECT_ID = 'orbit-a9652';
export const ORBIT_FIREBASE_AUTH_DOMAIN = 'orbit-a9652.firebaseapp.com';
export const ORBIT_FIREBASE_APP_ID = '1:454730526301:web:edbd0c5b1a44ab6eb1e7b4';
export const ORBIT_FIRESTORE_DATABASE_ID = '(default)';
export const ORBIT_FIRESTORE_EDITION = 'standard' as const;
export const ORBIT_FIRESTORE_REGION = 'nam5' as const;

/**
 * Permitted Firebase Authentication providers for ORBIT:
 * Email/Password and official Google OAuth (basic identity only — never Gmail inbox access).
 */
export const ALLOWED_AUTH_PROVIDERS = ['password', 'google.com'] as const;

export interface OrbitFirebaseMetadata {
  projectId: string;
  databaseId: string;
  edition: 'standard';
  region: 'nam5';
  authProviders: readonly ['password', 'google.com'];
  fileAnalysisCloudSync: false;
}

export const ORBIT_FIREBASE_METADATA: OrbitFirebaseMetadata = {
  projectId: ORBIT_FIREBASE_PROJECT_ID,
  databaseId: ORBIT_FIRESTORE_DATABASE_ID,
  edition: ORBIT_FIRESTORE_EDITION,
  region: ORBIT_FIRESTORE_REGION,
  authProviders: ALLOWED_AUTH_PROVIDERS,
  fileAnalysisCloudSync: false,
};

function readEnvString(viteValue: string | undefined, fallbackEnvKey: string): string {
  if (typeof viteValue === 'string' && viteValue.trim().length > 0) {
    return viteValue.trim();
  }
  if (
    typeof process !== 'undefined' &&
    process.env &&
    typeof process.env[fallbackEnvKey] === 'string'
  ) {
    return process.env[fallbackEnvKey]!.trim();
  }
  return '';
}

export interface OrbitFirebaseConfig extends FirebaseOptions {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

export interface FirebaseConfigValidation {
  configured: boolean;
  missingFields: string[];
  invalidFields: string[];
  configIssue?: 'missing_fields' | 'invalid_api_key_format';
  config: OrbitFirebaseConfig;
}

const FIREBASE_WEB_API_KEY_PATTERN = /^AIza[0-9A-Za-z\-_]{30,45}$/;

/**
 * Checks that VITE_FIREBASE_API_KEY is a single raw Firebase Web API key string
 * rather than a pasted `const firebaseConfig = { ... }` snippet or placeholder.
 * Never logs or returns the key value.
 */
export function isValidFirebaseApiKeyFormat(rawValue: string): boolean {
  const trimmed = rawValue.trim();
  if (!trimmed || trimmed.includes('YOUR_')) return false;
  if (/[\s{};:'"`]/.test(trimmed)) return false;
  return FIREBASE_WEB_API_KEY_PATTERN.test(trimmed);
}

export function getFirebaseConfig(overrides?: Partial<OrbitFirebaseConfig>): OrbitFirebaseConfig {
  const apiKey =
    overrides?.apiKey ??
    readEnvString(
      typeof import.meta !== 'undefined' ? import.meta.env?.VITE_FIREBASE_API_KEY : undefined,
      'VITE_FIREBASE_API_KEY'
    );
  const authDomain =
    overrides?.authDomain ??
    (readEnvString(
      typeof import.meta !== 'undefined' ? import.meta.env?.VITE_FIREBASE_AUTH_DOMAIN : undefined,
      'VITE_FIREBASE_AUTH_DOMAIN'
    ) || ORBIT_FIREBASE_AUTH_DOMAIN);
  const projectId =
    overrides?.projectId ??
    (readEnvString(
      typeof import.meta !== 'undefined' ? import.meta.env?.VITE_FIREBASE_PROJECT_ID : undefined,
      'VITE_FIREBASE_PROJECT_ID'
    ) || ORBIT_FIREBASE_PROJECT_ID);
  const appId =
    overrides?.appId ??
    (readEnvString(
      typeof import.meta !== 'undefined' ? import.meta.env?.VITE_FIREBASE_APP_ID : undefined,
      'VITE_FIREBASE_APP_ID'
    ) || ORBIT_FIREBASE_APP_ID);
  const messagingSenderId =
    overrides?.messagingSenderId ??
    readEnvString(
      typeof import.meta !== 'undefined'
        ? import.meta.env?.VITE_FIREBASE_MESSAGING_SENDER_ID
        : undefined,
      'VITE_FIREBASE_MESSAGING_SENDER_ID'
    );
  const storageBucket =
    overrides?.storageBucket ??
    readEnvString(
      typeof import.meta !== 'undefined'
        ? import.meta.env?.VITE_FIREBASE_STORAGE_BUCKET
        : undefined,
      'VITE_FIREBASE_STORAGE_BUCKET'
    );

  const config: OrbitFirebaseConfig = {
    apiKey: apiKey.trim(),
    authDomain,
    projectId,
    appId,
  };

  if (messagingSenderId) {
    config.messagingSenderId = messagingSenderId;
  }
  if (storageBucket) {
    config.storageBucket = storageBucket;
  }

  return config;
}

export function validateFirebaseConfig(
  overrides?: Partial<OrbitFirebaseConfig>
): FirebaseConfigValidation {
  const config = getFirebaseConfig(overrides);
  const missingFields: string[] = [];
  const invalidFields: string[] = [];

  if (!config.apiKey || config.apiKey.includes('YOUR_')) {
    missingFields.push('apiKey');
  } else if (!isValidFirebaseApiKeyFormat(config.apiKey)) {
    invalidFields.push('apiKey');
  }
  if (!config.authDomain) {
    missingFields.push('authDomain');
  }
  if (!config.projectId) {
    missingFields.push('projectId');
  }
  if (!config.appId) {
    missingFields.push('appId');
  }

  const configured = missingFields.length === 0 && invalidFields.length === 0;
  const configIssue = invalidFields.includes('apiKey')
    ? 'invalid_api_key_format'
    : missingFields.length > 0
      ? 'missing_fields'
      : undefined;

  return {
    configured,
    missingFields,
    invalidFields,
    ...(configIssue ? { configIssue } : {}),
    config,
  };
}

export function isFirebaseConfigured(overrides?: Partial<OrbitFirebaseConfig>): boolean {
  return validateFirebaseConfig(overrides).configured;
}
