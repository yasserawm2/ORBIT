import type { Auth } from 'firebase/auth';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export type FirestoreErrorCategory =
  | 'daily_quota_exhausted'
  | 'rate_limit_temporary'
  | 'permission_denied'
  | 'offline'
  | 'failed_precondition'
  | 'unauthenticated'
  | 'unknown';

export function classifyFirestoreError(error: unknown): FirestoreErrorCategory {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code.toLowerCase()
      : '';
  const message = (
    error instanceof Error
      ? error.message
      : error &&
          typeof error === 'object' &&
          'message' in error &&
          typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : String(error ?? '')
  ).toLowerCase();

  if (code === 'resource-exhausted' || message.includes('resource-exhausted')) {
    if (
      message.includes('quota exceeded') ||
      message.includes('free daily') ||
      message.includes('daily limit') ||
      message.includes('spark')
    ) {
      return 'daily_quota_exhausted';
    }
    return 'rate_limit_temporary';
  }

  if (
    code === 'permission-denied' ||
    message.includes('missing or insufficient permissions') ||
    message.includes('permission_denied')
  ) {
    return 'permission_denied';
  }

  if (code === 'unauthenticated' || message.includes('unauthenticated')) {
    return 'unauthenticated';
  }

  if (code === 'failed-precondition' || message.includes('failed-precondition')) {
    return 'failed_precondition';
  }

  if (
    code === 'unavailable' ||
    message.includes('the client is offline') ||
    message.includes('offline') ||
    message.includes('network-request-failed')
  ) {
    return 'offline';
  }

  return 'unknown';
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  auth?: Auth | null
): FirestoreErrorInfo {
  const user = auth?.currentUser ?? null;
  return {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId ?? null,
          email: provider.email ?? null,
        })) ?? [],
    },
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
  auth?: Auth | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path, auth);
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
