import { SERVER_CONFIG } from './config.ts';

/**
 * Tracks transient upstream API cooldown state and last observed model metadata
 * across route handlers without exposing secrets.
 */
class RuntimeState {
  rateLimitCooldownUntil = 0;
  primaryModelCooldownUntil = 0;
  primaryFailureStreak = 0;
  lastFallbackCode: string | null = null;
  lastErrorStatus: number | null = null;
  lastModelUsed: string | null = null;
  private readonly modelCooldowns = new Map<string, { until: number; reason: string | null; streak: number }>();

  isCooldownActive(): boolean {
    return Date.now() < this.rateLimitCooldownUntil;
  }

  getCooldownRemainingMs(): number {
    return Math.max(0, this.rateLimitCooldownUntil - Date.now());
  }

  isPrimaryCooldownActive(): boolean {
    return Date.now() < this.primaryModelCooldownUntil;
  }

  isModelCooldownActive(model: string): boolean {
    const entry = this.modelCooldowns.get(model);
    if (!entry) return false;
    return Date.now() < entry.until;
  }

  getModelCooldownReason(model: string): string | null {
    const entry = this.modelCooldowns.get(model);
    if (!entry || Date.now() >= entry.until) return null;
    return entry.reason;
  }

  getCandidateModels(): string[] {
    return this.isPrimaryCooldownActive()
      ? [SERVER_CONFIG.fallbackModelId]
      : [SERVER_CONFIG.modelId, SERVER_CONFIG.fallbackModelId];
  }

  /**
   * Orders candidate models for Deep Research so a transient 503 on flash-lite can still
   * try gemini-helium as a tightly-capped backup (unless gemini-helium itself recently
   * returned MODEL_NOT_FOUND, SERVICE_UNAVAILABLE, or RATE_LIMIT).
   */
  getResearchCandidateModels(): string[] {
    const fast = SERVER_CONFIG.fallbackModelId;
    const backup = SERVER_CONFIG.modelId;
    if (fast === backup) return [fast];

    const fastCooling = this.isModelCooldownActive(fast);
    const backupCooling = this.isModelCooldownActive(backup);
    const backupReason = this.getModelCooldownReason(backup);
    const backupHardUnavailable =
      backupReason === 'MODEL_NOT_FOUND' ||
      (backupCooling &&
        (backupReason === 'SERVICE_UNAVAILABLE' ||
          backupReason === 'RATE_LIMIT' ||
          backupReason === 'QUOTA_EXHAUSTED'));

    if (backupHardUnavailable) return [fast];
    if (fastCooling) return [backup, fast];
    return [fast, backup];
  }

  recordSuccess(model: string): void {
    this.rateLimitCooldownUntil = 0;
    this.modelCooldowns.delete(model);
    if (model === SERVER_CONFIG.modelId) {
      this.primaryModelCooldownUntil = 0;
      this.primaryFailureStreak = 0;
    }
    this.lastFallbackCode = null;
    this.lastErrorStatus = null;
    this.lastModelUsed = model;
  }

  triggerRateLimitCooldown(retryAfterMs?: number | null): void {
    const baseMs = SERVER_CONFIG.rateLimitCooldownMs;
    const boundedMs =
      typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs > 0
        ? Math.min(Math.max(Math.round(retryAfterMs), 5000), 120_000)
        : baseMs;
    this.rateLimitCooldownUntil = Math.max(this.rateLimitCooldownUntil, Date.now() + boundedMs);
  }

  triggerModelCooldown(model: string, reason?: string, retryAfterMs?: number | null): void {
    const prev = this.modelCooldowns.get(model);
    const streak = Math.min((prev?.streak ?? 0) + 1, 5);
    const baseMs =
      reason === 'SERVICE_UNAVAILABLE'
        ? 30_000
        : SERVER_CONFIG.primaryModelCooldownMs;
    const multiplier =
      reason === 'MODEL_NOT_FOUND'
        ? 5
        : streak >= 3
          ? 5
          : streak === 2
            ? 3
            : 1;
    const computedMs = Math.min(baseMs * multiplier, 300_000);
    const boundedMs =
      typeof retryAfterMs === 'number' && Number.isFinite(retryAfterMs) && retryAfterMs > 0
        ? Math.min(Math.max(Math.round(retryAfterMs), 5000), 300_000)
        : computedMs;
    this.modelCooldowns.set(model, {
      until: Math.max(prev?.until ?? 0, Date.now() + boundedMs),
      reason: reason ?? prev?.reason ?? null,
      streak,
    });
  }

  triggerPrimaryCooldown(reason?: string): void {
    this.primaryFailureStreak = Math.min(this.primaryFailureStreak + 1, 5);
    const baseMs = SERVER_CONFIG.primaryModelCooldownMs;
    // Escalate backoff on consecutive primary stalls/503s (1x -> 3x -> 5x, capped at 5 min)
    // so users do not keep paying repeated pre-token timeouts during upstream congestion.
    const multiplier =
      reason === 'MODEL_NOT_FOUND'
        ? 5
        : this.primaryFailureStreak >= 3
          ? 5
          : this.primaryFailureStreak === 2
            ? 3
            : 1;
    const cooldownMs = Math.min(baseMs * multiplier, 300_000);
    this.primaryModelCooldownUntil = Math.max(
      this.primaryModelCooldownUntil,
      Date.now() + cooldownMs
    );
    this.triggerModelCooldown(SERVER_CONFIG.modelId, reason);
  }

  resetForTests(): void {
    this.rateLimitCooldownUntil = 0;
    this.primaryModelCooldownUntil = 0;
    this.primaryFailureStreak = 0;
    this.lastFallbackCode = null;
    this.lastErrorStatus = null;
    this.lastModelUsed = null;
    this.modelCooldowns.clear();
  }
}

export const runtimeState = new RuntimeState();
