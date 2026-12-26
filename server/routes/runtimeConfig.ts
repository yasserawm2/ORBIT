import type { Express } from 'express';

export interface RuntimePublicConfig {
  cloudSyncEnabled: boolean;
  authEnabled: boolean;
  messageEn: string;
  messageAr: string;
  revision: string;
}

function parseBoolEnv(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

/**
 * Reads runtime kill-switch values directly from process.env on every request
 * so cloud sync can be disabled or paused without rebuilding or redeploying the frontend.
 * NOTE: This is an operational UX switch, NOT a replacement for Firestore Security Rules.
 */
export function getRuntimePublicConfig(env: NodeJS.ProcessEnv = process.env): RuntimePublicConfig {
  const cloudSyncEnabled = parseBoolEnv(env.CLOUD_SYNC_ENABLED, false);
  const authEnabled = parseBoolEnv(env.AUTH_ENABLED, true);
  const messageEn = (env.CLOUD_SYNC_MESSAGE_EN || '').trim().slice(0, 240);
  const messageAr = (env.CLOUD_SYNC_MESSAGE_AR || '').trim().slice(0, 240);
  const revision = (env.RUNTIME_CONFIG_REVISION || '1').trim().slice(0, 40);

  return {
    cloudSyncEnabled,
    authEnabled,
    messageEn,
    messageAr,
    revision,
  };
}

export function registerRuntimeConfigRoute(app: Express): void {
  app.get('/api/config/runtime', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('Pragma', 'no-cache');
    res.json(getRuntimePublicConfig(process.env));
  });
}
