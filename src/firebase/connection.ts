import { doc, getDocFromServer } from 'firebase/firestore';
import { initOrbitFirebase } from './client';
import { ORBIT_FIRESTORE_DATABASE_ID, validateFirebaseConfig } from './config';
import { classifyFirestoreError } from './errors';

export type ConnectionCheckStatus =
  | 'ok'
  | 'permission_denied'
  | 'offline'
  | 'unconfigured'
  | 'quota_exceeded'
  | 'error';

export interface ConnectionCheckResult {
  status: ConnectionCheckStatus;
  databaseId: string;
  message: string;
  cacheMode?: string;
}

/**
 * Non-destructive, read-only connectivity diagnostic for Firebase Firestore.
 * Intentionally NOT executed automatically during Guest Mode boot.
 * A 'permission_denied' response confirms the client reached Firestore while
 * default-deny security rules are protecting the database.
 */
export async function testFirestoreConnection(): Promise<ConnectionCheckResult> {
  const validation = validateFirebaseConfig();
  if (!validation.configured) {
    return {
      status: 'unconfigured',
      databaseId: ORBIT_FIRESTORE_DATABASE_ID,
      message: `Missing Firebase configuration fields: ${validation.missingFields.join(', ')}.`,
    };
  }

  try {
    const services = initOrbitFirebase();
    await getDocFromServer(doc(services.db, 'test', 'connection'));
    return {
      status: 'ok',
      databaseId: ORBIT_FIRESTORE_DATABASE_ID,
      message: 'Connected to Firestore successfully.',
      cacheMode: services.cacheMode,
    };
  } catch (error: unknown) {
    const category = classifyFirestoreError(error);
    if (category === 'permission_denied') {
      return {
        status: 'permission_denied',
        databaseId: ORBIT_FIRESTORE_DATABASE_ID,
        message: 'Reached Firestore; access blocked by security rules (expected before rules allow reads).',
      };
    }
    if (category === 'offline') {
      return {
        status: 'offline',
        databaseId: ORBIT_FIRESTORE_DATABASE_ID,
        message: 'Client is offline or unable to reach Firestore. Check network and Firebase config.',
      };
    }
    if (category === 'daily_quota_exhausted') {
      return {
        status: 'quota_exceeded',
        databaseId: ORBIT_FIRESTORE_DATABASE_ID,
        message: 'Daily Firestore quota exceeded. Try again after midnight Pacific.',
      };
    }
    return {
      status: 'error',
      databaseId: ORBIT_FIRESTORE_DATABASE_ID,
      message: error instanceof Error ? error.message : 'Unknown Firestore connection error.',
    };
  }
}
