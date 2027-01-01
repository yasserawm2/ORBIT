import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {
  InMemoryStateStore,
  REDIS_ATOMIC_LEASE_LUA,
  REDIS_ATOMIC_QUOTA_LUA,
  adaptSyncStoreToAsync,
} from '../server/distributedStore.ts';
import { createAdminHealthGuard } from '../server/authAndQuota.ts';
import { evaluateProductionEnvReadiness } from '../server/config.ts';

describe('Async distributed state-store contract & Lua reference scripts', () => {
  it('wraps InMemoryStateStore in AsyncDistributedStateStore preserving atomic quotas, cooldowns, and leases', async () => {
    const syncStore = new InMemoryStateStore(100);
    const asyncStore = adaptSyncStoreToAsync(syncStore);
    const t0 = Date.now();

    assert.equal(asyncStore.isDistributed, false);
    assert.equal(asyncStore.backendName, 'in-memory');

    const first = await asyncStore.checkAndConsumeQuotas(
      [{ key: 'async:u1:m', windowMs: 60_000, limit: 1, scope: 'minute' }],
      t0
    );
    const second = await asyncStore.checkAndConsumeQuotas(
      [{ key: 'async:u1:m', windowMs: 60_000, limit: 1, scope: 'minute' }],
      t0 + 10
    );
    assert.equal(first.allowed, true);
    assert.equal(second.allowed, false);

    await asyncStore.setCooldown('model:fast', t0 + 5_000, 'OVERLOADED');
    assert.equal(await asyncStore.getCooldownUntil('model:fast', t0 + 1_000), t0 + 5_000);
    await asyncStore.clearCooldown('model:fast');
    assert.equal(await asyncStore.getCooldownUntil('model:fast', t0 + 1_000), 0);

    const lease1 = await asyncStore.acquireConcurrencySlot('route:chat', 1, 5_000, t0);
    const lease2 = await asyncStore.acquireConcurrencySlot('route:chat', 1, 5_000, t0 + 100);
    assert.equal(lease1.acquired, true);
    assert.equal(lease2.acquired, false);
    await asyncStore.releaseConcurrencySlot('route:chat', lease1.token!);
    const lease3 = await asyncStore.acquireConcurrencySlot('route:chat', 1, 5_000, t0 + 200);
    assert.equal(lease3.acquired, true);
  });

  it('provides well-formed atomic Lua script blueprints for Redis/Valkey/Upstash migration', () => {
    assert.ok(REDIS_ATOMIC_QUOTA_LUA.includes("redis.call('GET'"));
    assert.ok(REDIS_ATOMIC_QUOTA_LUA.includes("redis.call('INCR'"));
    assert.ok(REDIS_ATOMIC_QUOTA_LUA.includes("redis.call('PEXPIRE'"));
    assert.ok(REDIS_ATOMIC_LEASE_LUA.includes("redis.call('ZREMRANGEBYSCORE'"));
    assert.ok(REDIS_ATOMIC_LEASE_LUA.includes("redis.call('ZADD'"));
  });
});

describe('Admin health guard & AI route protection audit', () => {
  it('enforces verified ADMIN_EMAIL, rejects short tokens (<16 chars), and accepts valid bearer token', async () => {
    const app = express();
    const origWarn = console.warn;
    console.warn = () => {};
    let guard;
    try {
      guard = createAdminHealthGuard({
        firebaseProjectId: 'orbit-a9652',
        adminEmail: 'owner@example.com',
        adminToken: 'valid-admin-token-at-least-24-chars',
        verifyToken: async (token) => {
          if (token === 'verified-admin') {
            return { ok: true, user: { uid: 'a1', email: 'owner@example.com', emailVerified: true } };
          }
          if (token === 'unverified-admin') {
            return { ok: true, user: { uid: 'a1', email: 'owner@example.com', emailVerified: false } };
          }
          if (token === 'other-user') {
            return { ok: true, user: { uid: 'u2', email: 'other@example.com', emailVerified: true } };
          }
          return { ok: false, code: 'AUTH_INVALID', reason: 'invalid' };
        },
      });
    } finally {
      console.warn = origWarn;
    }

    app.get('/details', guard, (_req, res) => res.json({ ok: true }));
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const url = `http://127.0.0.1:${addr.port}/details`;

    try {
      assert.equal((await fetch(url)).status, 401);
      assert.equal(
        (await fetch(url, { headers: { Authorization: 'Bearer unverified-admin' } })).status,
        403
      );
      assert.equal(
        (await fetch(url, { headers: { Authorization: 'Bearer other-user' } })).status,
        403
      );
      assert.equal(
        (await fetch(url, { headers: { Authorization: 'Bearer verified-admin' } })).status,
        200
      );
      assert.equal(
        (
          await fetch(url, {
            headers: { Authorization: 'Bearer valid-admin-token-at-least-24-chars' },
          })
        ).status,
        200
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('confirms all three AI routes mount originGuard + authAndQuota.middleware and aiClient uses same-origin credentials', () => {
    const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    for (const bucket of ['chat', 'research', 'focusPlan']) {
      assert.ok(
        serverSource.includes(`authAndQuota.middleware('${bucket}')`),
        `expected authAndQuota.middleware('${bucket}') in server.ts`
      );
    }
    const originMatches = serverSource.match(/originGuard,/g) ?? [];
    assert.ok(originMatches.length >= 3, 'expected originGuard on all 3 AI routes');

    const clientSource = fs.readFileSync(path.resolve(process.cwd(), 'src/services/aiClient.ts'), 'utf8');
    const credMatches = clientSource.match(/credentials:\s*'same-origin'/g) ?? [];
    assert.equal(credMatches.length, 3);
    assert.equal(/localStorage|sessionStorage/.test(clientSource), false);
  });

  it('validates production env readiness without exposing secret values and keeps ORBIT branding clean', () => {
    const devReport = evaluateProductionEnvReadiness({
      NODE_ENV: 'development',
      GEMINI_API_KEY: 'super-secret-gemini-key-value',
    });
    assert.equal(devReport.readyForStaging, true);
    assert.equal(devReport.readyForProduction, false);
    assert.equal(JSON.stringify(devReport).includes('super-secret-gemini-key-value'), false);

    const badProd = evaluateProductionEnvReadiness({
      NODE_ENV: 'production',
      CLOUD_SYNC_ENABLED: 'true',
      UPSTASH_REDIS_REST_URL: 'https://db.upstash.io',
      REDIS_FAILURE_MODE: 'invalid_mode',
    });
    assert.equal(badProd.readyForStaging, false);
    assert.ok(badProd.missingRequired.includes('GEMINI_API_KEY'));
    assert.ok(badProd.missingRequired.includes('ORBIT_SESSION_SECRET'));
    assert.ok(badProd.missingRequired.includes('VITE_FIREBASE_API_KEY'));
    assert.ok(badProd.warnings.some((w) => w.includes('REDIS_FAILURE_MODE')));

    const fullProd = evaluateProductionEnvReadiness({
      NODE_ENV: 'production',
      GEMINI_API_KEY: 'g-key-placeholder',
      ORBIT_SESSION_SECRET: 's-secret-at-least-16-chars',
      HEALTH_ADMIN_TOKEN: 'h-token-at-least-16-chars',
      VITE_FIREBASE_API_KEY: 'fb-key-placeholder',
      UPSTASH_REDIS_REST_URL: 'https://db.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'upstash-token-placeholder',
      REDIS_FAILURE_MODE: 'fail_closed',
    });
    assert.equal(fullProd.readyForStaging, true);
    assert.equal(fullProd.readyForProduction, true);
    assert.equal(fullProd.missingRequired.length, 0);
    assert.equal(fullProd.warnings.length, 0);

    const malformedFb = evaluateProductionEnvReadiness({
      NODE_ENV: 'production',
      GEMINI_API_KEY: 'g-key-placeholder',
      ORBIT_SESSION_SECRET: 's-secret-at-least-16-chars',
      HEALTH_ADMIN_TOKEN: 'h-token-at-least-16-chars',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'r-token-placeholder',
      VITE_FIREBASE_API_KEY: 'const firebaseConfig = { apiKey: "AIzaFakeSecretSnippet" };',
    });
    assert.equal(malformedFb.readyForProduction, false);
    assert.ok(malformedFb.warnings.some((w) => w.includes('malformed')));
    assert.equal(JSON.stringify(malformedFb).includes('AIzaFakeSecretSnippet'), false);

    const commaListFb = evaluateProductionEnvReadiness({
      NODE_ENV: 'production',
      GEMINI_API_KEY: 'g-key-placeholder',
      ORBIT_SESSION_SECRET: 's-secret-at-least-16-chars',
      HEALTH_ADMIN_TOKEN: 'h-token-at-least-16-chars',
      UPSTASH_REDIS_REST_URL: 'https://example.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'r-token-placeholder',
      VITE_FIREBASE_API_KEY: '"AIzaFakeCommaKey","orbit-a9652.firebaseapp.com","orbit-a9652"',
    });
    assert.equal(commaListFb.readyForProduction, false);
    assert.ok(commaListFb.warnings.some((w) => w.includes('malformed')));
    assert.equal(JSON.stringify(commaListFb).includes('AIzaFakeCommaKey'), false);

    const metadata = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'metadata.json'), 'utf8')) as {
      name: string;
    };
    const renderYaml = fs.readFileSync(path.resolve(process.cwd(), 'render.yaml'), 'utf8');
    assert.equal(metadata.name, 'ORBIT');
    assert.equal(/orbit-ai-workspace/i.test(renderYaml), false);
    assert.ok(renderYaml.includes('name: orbit-workspace'));
  });
});
