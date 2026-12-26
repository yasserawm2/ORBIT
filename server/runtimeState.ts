import { SERVER_CONFIG } from './config.ts';

/**
 * Tracks transient upstream API cooldown state and last observed model metadata
 * across route handlers without exposing secrets.
 */
class RuntimeState {
  rateLimitCooldownUntil = 0;
  primaryModelCooldownUntil = 0;
  lastFallbackCode: string | null = null;
  lastErrorStatus: number | null = null;
  lastModelUsed: string | null = null;

  isCooldownActive(): boolean {
    return Date.now() < this.rateLimitCooldownUntil;
  }

  isPrimaryCooldownActive(): boolean {
    return Date.now() < this.primaryModelCooldownUntil;
  }

  getCandidateModels(): string[] {
    return this.isPrimaryCooldownActive()
      ? [SERVER_CONFIG.fallbackModelId]
      : [SERVER_CONFIG.modelId, SERVER_CONFIG.fallbackModelId];
  }

  recordSuccess(model: string): void {
    this.rateLimitCooldownUntil = 0;
    if (model === SERVER_CONFIG.modelId) {
      this.primaryModelCooldownUntil = 0;
    }
    this.lastFallbackCode = null;
    this.lastErrorStatus = null;
    this.lastModelUsed = model;
  }

  triggerRateLimitCooldown(): void {
    this.rateLimitCooldownUntil = Date.now() + SERVER_CONFIG.rateLimitCooldownMs;
  }

  triggerPrimaryCooldown(): void {
    this.primaryModelCooldownUntil = Date.now() + SERVER_CONFIG.primaryModelCooldownMs;
  }
}

export const runtimeState = new RuntimeState();
