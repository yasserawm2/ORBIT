import type { Express } from 'express';
import { SERVER_CONFIG } from '../config.ts';
import { runtimeState } from '../runtimeState.ts';

/**
 * Registers GET /api/health preserving the exact existing response schema.
 */
export function registerHealthRoute(app: Express): void {
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      model: SERVER_CONFIG.modelId,
      fallbackModel: SERVER_CONFIG.fallbackModelId,
      configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
      fallbackAvailable: true,
      cooldownActive: runtimeState.isCooldownActive(),
      primaryCooldownActive: runtimeState.isPrimaryCooldownActive(),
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
    });
  });
}
