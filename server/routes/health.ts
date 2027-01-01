import type { Express, RequestHandler } from 'express';
import { createAdminHealthGuard } from '../authAndQuota.ts';
import { SERVER_CONFIG, evaluateProductionEnvReadiness } from '../config.ts';
import {
  createAsyncStateStoreFromEnv,
  type AsyncStoreBundle,
  type RedisStoreHealthStatus,
} from '../upstashRedisStore.ts';
import { runtimeState } from '../runtimeState.ts';
import { getPerfSummary, getSystemObservabilitySnapshot } from '../telemetry.ts';

/**
 * Registers:
 *  - Public GET /api/health: minimal liveness response free of model names, internal timeouts,
 *    error diagnostics, memory metrics, or traffic statistics.
 *  - Protected GET /api/health/details: operational diagnostics gated by HEALTH_ADMIN_TOKEN
 *    or a verified administrator Firebase ID token.
 */
export function registerHealthRoute(
  app: Express,
  options?: {
    adminGuard?: RequestHandler;
    scalabilityInfo?: AsyncStoreBundle['info'];
    getStoreStatus?: () => RedisStoreHealthStatus | null;
  }
): void {
  const adminGuard =
    options?.adminGuard ??
    createAdminHealthGuard({
      firebaseProjectId: SERVER_CONFIG.firebaseProjectId,
      adminEmail: SERVER_CONFIG.adminEmail,
    });

  app.get('/api/health', (_req, res) => {
    const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
    res.json({
      status: 'ok',
      service: 'orbit',
      ready: true,
      configured,
      cooldownActive: runtimeState.isCooldownActive(),
    });
  });

  app.get('/api/health/details', adminGuard, (_req, res) => {
    const scalability = options?.scalabilityInfo ?? createAsyncStateStoreFromEnv(process.env).info;
    res.json({
      status: 'ok',
      model: SERVER_CONFIG.modelId,
      fallbackModel: SERVER_CONFIG.fallbackModelId,
      configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
      authMode: SERVER_CONFIG.requireAuthForAi ? 'auth_required' : 'guest_and_auth',
      fallbackAvailable: true,
      cooldownActive: runtimeState.isCooldownActive(),
      primaryCooldownActive: runtimeState.isPrimaryCooldownActive(),
      cooldownRemainingMs: runtimeState.getCooldownRemainingMs(),
      lastFallbackCode: runtimeState.lastFallbackCode,
      lastErrorStatus: runtimeState.lastErrorStatus,
      lastModelUsed: runtimeState.lastModelUsed,
      timeouts: {
        chatMs: SERVER_CONFIG.timeouts.chatTimeoutMs,
        chatDeepMs: SERVER_CONFIG.timeouts.chatDeepTimeoutMs,
        researchMs: SERVER_CONFIG.timeouts.researchTimeoutMs,
        deepResearchMs: SERVER_CONFIG.timeouts.deepResearchTimeoutMs,
        jsonMs: SERVER_CONFIG.timeouts.jsonTimeoutMs,
        maxContinuationHops: SERVER_CONFIG.timeouts.maxContinuationHops,
        chatMaxRetries: SERVER_CONFIG.timeouts.chatMaxRetries,
      },
      perf: getPerfSummary(),
      observability: getSystemObservabilitySnapshot(),
      scalability: {
        ...scalability,
        ...(options?.getStoreStatus ? { liveStatus: options.getStoreStatus() } : {}),
      },
      envReadiness: evaluateProductionEnvReadiness(process.env),
    });
  });
}
