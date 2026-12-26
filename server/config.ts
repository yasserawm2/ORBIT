import dotenv from 'dotenv';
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
  caches: CacheConfig;
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const nodeEnv = env.NODE_ENV?.trim() || 'development';
  return {
    port: parsePositiveInt(env.PORT, 3000, 1, 65535),
    nodeEnv,
    isProd: nodeEnv === 'production',
    modelId: env.GEMINI_MODEL?.trim() || 'gemini-helium',
    fallbackModelId: env.GEMINI_FALLBACK_MODEL?.trim() || 'gemini-3.5-flash-lite',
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
      windowMs: parsePositiveInt(env.RATE_LIMIT_WINDOW_MS, 60_000, 1000, 3_600_000),
      maxTrackedClients: parsePositiveInt(env.RATE_LIMIT_MAX_CLIENTS, 5000, 100, 50_000),
      globalApiMax: parsePositiveInt(env.RATE_LIMIT_GLOBAL_API_MAX, 120, 10, 10_000),
      chatMax: parsePositiveInt(env.RATE_LIMIT_CHAT_MAX, 30, 1, 1000),
      researchMax: parsePositiveInt(env.RATE_LIMIT_RESEARCH_MAX, 12, 1, 500),
      focusPlanMax: parsePositiveInt(env.RATE_LIMIT_FOCUS_MAX, 20, 1, 500),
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

export const SERVER_CONFIG = loadServerConfig(process.env);
