import dotenv from 'dotenv';
import type { OrbitQuotaConfig } from './authAndQuota.ts';
import { resolveTimeoutConfig } from './geminiExecution.ts';

type TimeoutConfig = ReturnType<typeof resolveTimeoutConfig>;

dotenv.config();

function parsePositiveInt(raw: string | undefined, fallback: number, min = 1, max = 1_000_000): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}

export interface RateLimitConfig {
  windowMs: number;
  maxTrackedClients: number;
  globalApiMax: number;
  chatMax: number;
  researchMax: number;
  focusPlanMax: number;
}

export interface CacheConfig {
  crossrefMaxEntries: number;
  crossrefHitTtlMs: number;
  crossrefNotFoundTtlMs: number;
  doiRecoveryMaxEntries: number;
  doiRecoveryTtlMs: number;
  sourceRetrievalMaxEntries: number;
  sourceRetrievalTtlMs: number;
}

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  isProd: boolean;
  modelId: string;
  fallbackModelId: string;
  firebaseProjectId: string;
  requireAuthForAi: boolean;
  adminEmail: string;
  jsonBodyLimit: string;
  maxHistoryMessages: number;
  maxFileContextChars: number;
  maxWorkspaceFiles: number;
  maxTotalWorkspaceFileChars: number;
  maxMessageChars: number;
  maxResearchQueryChars: number;
  maxTasksInput: number;
  maxTaskTitleChars: number;
  rateLimitCooldownMs: number;
  primaryModelCooldownMs: number;
  crossrefTotalBudgetMs: number;
  timeouts: TimeoutConfig;
  rateLimits: RateLimitConfig;
  quotas: OrbitQuotaConfig;
  caches: CacheConfig;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const nodeEnv = env.NODE_ENV?.trim() || 'development';
  const windowMs = parsePositiveInt(env.RATE_LIMIT_WINDOW_MS, 60_000, 1000, 3_600_000);
  const maxTrackedClients = parsePositiveInt(env.RATE_LIMIT_MAX_CLIENTS, 5000, 100, 50_000);
  return {
    port: parsePositiveInt(env.PORT, 3000, 1, 65535),
    nodeEnv,
    isProd: nodeEnv === 'production',
    modelId: env.GEMINI_MODEL?.trim() || 'gemini-helium',
    fallbackModelId: env.GEMINI_FALLBACK_MODEL?.trim() || 'gemini-3.5-flash-lite',
    firebaseProjectId:
      env.FIREBASE_PROJECT_ID?.trim() || env.VITE_FIREBASE_PROJECT_ID?.trim() || 'orbit-a9652',
    requireAuthForAi: env.REQUIRE_AUTH_FOR_AI?.trim().toLowerCase() === 'true',
    adminEmail: env.ADMIN_EMAIL?.trim().toLowerCase() || 'yasserawm2@gmail.com',
    jsonBodyLimit: '1mb',
    maxHistoryMessages: 24,
    maxFileContextChars: 16000,
    maxWorkspaceFiles: 6,
    maxTotalWorkspaceFileChars: 24000,
    maxMessageChars: 8000,
    maxResearchQueryChars: 500,
    maxTasksInput: 12,
    maxTaskTitleChars: 140,
    rateLimitCooldownMs: 15000,
    primaryModelCooldownMs: 60000,
    crossrefTotalBudgetMs: 12_000,
    timeouts: resolveTimeoutConfig(env),
    rateLimits: {
      windowMs,
      maxTrackedClients,
      globalApiMax: parsePositiveInt(env.RATE_LIMIT_GLOBAL_API_MAX, 120, 10, 10_000),
      chatMax: parsePositiveInt(env.RATE_LIMIT_CHAT_MAX, 30, 1, 1000),
      researchMax: parsePositiveInt(env.RATE_LIMIT_RESEARCH_MAX, 12, 1, 500),
      focusPlanMax: parsePositiveInt(env.RATE_LIMIT_FOCUS_MAX, 20, 1, 500),
    },
    quotas: {
      minuteWindowMs: windowMs,
      maxTrackedKeys: maxTrackedClients * 4,
      guest: {
        chat: {
          perMinute: parsePositiveInt(env.QUOTA_GUEST_CHAT_PER_MIN, 8, 1, 200),
          perDay: parsePositiveInt(env.QUOTA_GUEST_CHAT_PER_DAY, 30, 1, 5000),
        },
        research: {
          perMinute: parsePositiveInt(env.QUOTA_GUEST_RESEARCH_PER_MIN, 3, 1, 100),
          perDay: parsePositiveInt(env.QUOTA_GUEST_RESEARCH_PER_DAY, 10, 1, 2000),
        },
        focusPlan: {
          perMinute: parsePositiveInt(env.QUOTA_GUEST_FOCUS_PER_MIN, 5, 1, 100),
          perDay: parsePositiveInt(env.QUOTA_GUEST_FOCUS_PER_DAY, 20, 1, 2000),
        },
      },
      user: {
        chat: {
          perMinute: parsePositiveInt(env.QUOTA_USER_CHAT_PER_MIN, 25, 1, 500),
          perDay: parsePositiveInt(env.QUOTA_USER_CHAT_PER_DAY, 200, 1, 20_000),
        },
        research: {
          perMinute: parsePositiveInt(env.QUOTA_USER_RESEARCH_PER_MIN, 10, 1, 200),
          perDay: parsePositiveInt(env.QUOTA_USER_RESEARCH_PER_DAY, 60, 1, 5000),
        },
        focusPlan: {
          perMinute: parsePositiveInt(env.QUOTA_USER_FOCUS_PER_MIN, 15, 1, 200),
          perDay: parsePositiveInt(env.QUOTA_USER_FOCUS_PER_DAY, 100, 1, 5000),
        },
      },
      ipCeiling: {
        chat: {
          perMinute: parsePositiveInt(env.QUOTA_IP_CHAT_PER_MIN, 45, 5, 1000),
          perDay: parsePositiveInt(env.QUOTA_IP_CHAT_PER_DAY, 400, 10, 50_000),
        },
        research: {
          perMinute: parsePositiveInt(env.QUOTA_IP_RESEARCH_PER_MIN, 18, 3, 500),
          perDay: parsePositiveInt(env.QUOTA_IP_RESEARCH_PER_DAY, 120, 10, 20_000),
        },
        focusPlan: {
          perMinute: parsePositiveInt(env.QUOTA_IP_FOCUS_PER_MIN, 25, 5, 500),
          perDay: parsePositiveInt(env.QUOTA_IP_FOCUS_PER_DAY, 200, 10, 20_000),
        },
      },
    },
    caches: {
      crossrefMaxEntries: parsePositiveInt(env.CACHE_CROSSREF_MAX_ENTRIES, 500, 10, 5000),
      crossrefHitTtlMs: parsePositiveInt(env.CACHE_CROSSREF_HIT_TTL_MS, 30 * 60_000, 1000, 86_400_000),
      crossrefNotFoundTtlMs: parsePositiveInt(env.CACHE_CROSSREF_NOT_FOUND_TTL_MS, 10 * 60_000, 1000, 86_400_000),
      doiRecoveryMaxEntries: parsePositiveInt(env.CACHE_DOI_RECOVERY_MAX_ENTRIES, 500, 10, 5000),
      doiRecoveryTtlMs: parsePositiveInt(env.CACHE_DOI_RECOVERY_TTL_MS, 30 * 60_000, 1000, 86_400_000),
      sourceRetrievalMaxEntries: parsePositiveInt(env.CACHE_SOURCE_RETRIEVAL_MAX_ENTRIES, 60, 5, 500),
      sourceRetrievalTtlMs: parsePositiveInt(env.CACHE_SOURCE_RETRIEVAL_TTL_MS, 5 * 60_000, 1000, 3_600_000),
    },
  };
}

export interface EnvReadinessReport {
  isProd: boolean;
  readyForStaging: boolean;
  readyForProduction: boolean;
  missingRequired: string[];
  warnings: string[];
}

/**
 * Evaluates server environment variable readiness using names/lengths ONLY
 * (never returns or logs any credential values).
 */
export function evaluateProductionEnvReadiness(
  env: NodeJS.ProcessEnv = process.env
): EnvReadinessReport {
  const isProd = (env.NODE_ENV?.trim() || 'development') === 'production';
  const missingRequired: string[] = [];
  const warnings: string[] = [];

  if (!(env.GEMINI_API_KEY || '').trim()) {
    missingRequired.push('GEMINI_API_KEY');
  }

  const sessionSecret = (env.ORBIT_SESSION_SECRET || '').trim();
  if (sessionSecret.length === 0) {
    if (isProd) missingRequired.push('ORBIT_SESSION_SECRET');
    else warnings.push('ORBIT_SESSION_SECRET unset (ephemeral per-restart secret active in dev).');
  } else if (sessionSecret.length < 16) {
    warnings.push('ORBIT_SESSION_SECRET is shorter than 16 characters.');
  }

  const adminToken = (env.HEALTH_ADMIN_TOKEN || '').trim();
  if (adminToken.length === 0) {
    warnings.push('HEALTH_ADMIN_TOKEN unset (admin diagnostics rely on verified ADMIN_EMAIL JWT).');
  } else if (adminToken.length < 16) {
    warnings.push('HEALTH_ADMIN_TOKEN is shorter than 16 characters and will be ignored.');
  }

  const fbApiKey = (env.VITE_FIREBASE_API_KEY || '').trim();
  const isMalformedFbKey = Boolean(fbApiKey) && /[{};:'"`,\s]/.test(fbApiKey);
  if (!fbApiKey) {
    warnings.push('VITE_FIREBASE_API_KEY unset (Google/Email Auth UI runs in local guest fallback).');
  } else if (isMalformedFbKey) {
    warnings.push(
      'VITE_FIREBASE_API_KEY appears malformed (set only the raw Web API key string, not the full firebaseConfig object).'
    );
  }

  const restUrl = (env.UPSTASH_REDIS_REST_URL || '').trim();
  const restToken = (env.UPSTASH_REDIS_REST_TOKEN || '').trim();
  if (Boolean(restUrl) !== Boolean(restToken)) {
    warnings.push('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set.');
  } else if (!restUrl && !restToken) {
    warnings.push('Distributed Redis unset (single-instance InMemoryStateStore active).');
  }

  const rawFailureMode = (env.REDIS_FAILURE_MODE || '').trim().toLowerCase();
  if (rawFailureMode && rawFailureMode !== 'local_fallback' && rawFailureMode !== 'fail_closed') {
    warnings.push('REDIS_FAILURE_MODE must be "local_fallback" or "fail_closed".');
  }

  const cloudSyncOn = (env.CLOUD_SYNC_ENABLED || '').trim().toLowerCase() === 'true';
  if (cloudSyncOn && (!fbApiKey || isMalformedFbKey)) {
    missingRequired.push('VITE_FIREBASE_API_KEY');
  }

  return {
    isProd,
    readyForStaging: missingRequired.length === 0,
    readyForProduction:
      missingRequired.length === 0 &&
      Boolean(fbApiKey) &&
      !isMalformedFbKey &&
      Boolean(restUrl && restToken),
    missingRequired,
    warnings,
  };
}

export const SERVER_CONFIG = loadServerConfig(process.env);
