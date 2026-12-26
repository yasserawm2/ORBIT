import type { FirebaseOptions } from 'firebase/app';

export const ORBIT_FIREBASE_PROJECT_ID = 'orbit-a9652';
export const ORBIT_FIREBASE_AUTH_DOMAIN = 'orbit-a9652.firebaseapp.com';
export const ORBIT_FIREBASE_APP_ID = '1:454730526301:web:edbd0c5b1a44ab6eb1e7b4';
export const ORBIT_FIRESTORE_DATABASE_ID = '(default)';
export const ORBIT_FIRESTORE_EDITION = 'standard' as const;
export const ORBIT_FIRESTORE_REGION = 'nam5' as const;

/**
 * Email/Password is the only permitted authentication provider for ORBIT.
 * Google Sign-In and other providers are intentionally excluded.
 */
export const ALLOWED_AUTH_PROVIDERS = ['password'] as const;

export interface OrbitFirebaseMetadata {
  projectId: string;
  databaseId: string;
  edition: 'standard';
  region: 'nam5';
  authProviders: readonly ['password'];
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
  config: OrbitFirebaseConfig;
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
    apiKey,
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

  if (!config.apiKey || config.apiKey.includes('YOUR_')) {
    missingFields.push('apiKey');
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

  return {
    configured: missingFields.length === 0,
    missingFields,
    config,
  };
}

export function isFirebaseConfigured(overrides?: Partial<OrbitFirebaseConfig>): boolean {
  return validateFirebaseConfig(overrides).configured;
}
