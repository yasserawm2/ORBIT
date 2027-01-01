import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {
  UpstashRedisStateStore,
  createAsyncStateStoreFromEnv,
} from '../server/upstashRedisStore.ts';
import { createAuthAndQuotaController } from '../server/authAndQuota.ts';
import { SERVER_CONFIG } from '../server/config.ts';
import { scrubSecret } from '../server/security.ts';
import { REDIS_ATOMIC_LEASE_LUA, REDIS_ATOMIC_QUOTA_LUA } from '../server/distributedStore.ts';

interface MockRedisServer {
  url: string;
  token: string;
  setSimulateError: (status: number | null) => void;
  setSimulateDelayMs: (delayMs: number) => void;
  setForeignKey: (key: string, value: string) => void;
  hasForeignKey: (key: string) => boolean;
  getCommandsSeen: () => string[];
  close: () => Promise<void>;
}

/**
 * Minimal in-process HTTP mock implementing the Upstash Redis REST API protocol
 * (Bearer auth, PING, EVAL atomic quota & lease Lua scripts, GET/SET/DEL/SCAN/ZREM/DBSIZE).
 */
async function startMockUpstashServer(): Promise<MockRedisServer> {
  const token = 'mock-upstash-secret-token-12345';
  const counters = new Map<string, { value: number; expiresAtMs: number }>();
  const strings = new Map<string, { value: string; expiresAtMs: number }>();
  const sortedSets = new Map<string, Map<string, number>>();
  const commandsSeen: string[] = [];
  let simulateError: number | null = null;
  let simulateDelayMs = 0;

  const server = http.createServer((req, res) => {
    const respond = () => {
      if (req.headers.authorization !== `Bearer ${token}`) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'WRONGPASS invalid credentials' }));
        return;
      }
      if (simulateError !== null) {
        res.writeHead(simulateError, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Simulated Redis outage' }));
        return;
      }

      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        const cmd = JSON.parse(body || '[]') as Array<string | number>;
        const op = String(cmd[0] || '').toUpperCase();
        commandsSeen.push(op);
        const now = Date.now();

        const reply = (result: unknown) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ result }));
        };

        if (op === 'PING') {
          reply('PONG');
          return;
        }

        if (op === 'EVAL') {
          const script = String(cmd[1]);
          const keyCount = Number(cmd[2]);
          const keys = cmd.slice(3, 3 + keyCount).map(String);
          const args = cmd.slice(3 + keyCount);

          if (script === REDIS_ATOMIC_QUOTA_LUA) {
            // Pass 1: check all limits before mutating any key (atomic inside single event loop)
            for (let i = 0; i < keys.length; i++) {
              const limit = Number(args[i * 2 + 1]);
              const win = Number(args[i * 2]);
              const existing = counters.get(keys[i]);
              const cur = existing && existing.expiresAtMs > now ? existing.value : 0;
              if (cur >= limit) {
                const pttl = existing && existing.expiresAtMs > now ? existing.expiresAtMs - now : win;
                reply([0, i + 1, cur, pttl]);
                return;
              }
            }
            // Pass 2: increment all keys atomically
            let primaryCount = 0;
            let primaryPttl = Number(args[0]);
            const primaryLimit = Number(args[1]);
            for (let i = 0; i < keys.length; i++) {
              const win = Number(args[i * 2]);
              let entry = counters.get(keys[i]);
              if (!entry || entry.expiresAtMs <= now) {
                entry = { value: 0, expiresAtMs: now + win };
                counters.set(keys[i], entry);
              }
              entry.value += 1;
              if (i === 0) {
                primaryCount = entry.value;
                primaryPttl = Math.max(1, entry.expiresAtMs - now);
              }
            }
            reply([1, primaryCount, primaryPttl, primaryLimit]);
            return;
          }

          if (script === REDIS_ATOMIC_LEASE_LUA) {
            const key = keys[0];
            const nowMs = Number(args[0]);
            const maxConcurrent = Number(args[1]);
            const ttlMs = Number(args[2]);
            const leaseToken = String(args[3]);
            let set = sortedSets.get(key);
            if (!set) {
              set = new Map<string, number>();
              sortedSets.set(key, set);
            }
            for (const [member, score] of set.entries()) {
              if (score <= nowMs) set.delete(member);
            }
            if (set.size >= maxConcurrent) {
              reply([0, set.size]);
              return;
            }
            set.set(leaseToken, nowMs + ttlMs);
            reply([1, set.size]);
            return;
          }
        }

        if (op === 'GET') {
          const key = String(cmd[1]);
          const entry = strings.get(key);
          if (!entry || entry.expiresAtMs <= now) {
            strings.delete(key);
            reply(null);
            return;
          }
          reply(entry.value);
          return;
        }

        if (op === 'SET') {
          const key = String(cmd[1]);
          const value = String(cmd[2]);
          const pxIdx = cmd.findIndex((c) => String(c).toUpperCase() === 'PX');
          const ttlMs = pxIdx !== -1 ? Number(cmd[pxIdx + 1]) : 60_000;
          strings.set(key, { value, expiresAtMs: now + ttlMs });
          reply('OK');
          return;
        }

        if (op === 'DEL') {
          let deleted = 0;
          for (const rawKey of cmd.slice(1)) {
            const k = String(rawKey);
            if (strings.delete(k)) deleted += 1;
            if (counters.delete(k)) deleted += 1;
            if (sortedSets.delete(k)) deleted += 1;
          }
          reply(deleted);
          return;
        }

        if (op === 'SCAN') {
          const matchIdx = cmd.findIndex((c) => String(c).toUpperCase() === 'MATCH');
          const pattern = matchIdx !== -1 ? String(cmd[matchIdx + 1]) : '*';
          const prefix = pattern.endsWith('*') ? pattern.slice(0, -1) : pattern;
          const allKeys = new Set<string>([
            ...strings.keys(),
            ...counters.keys(),
            ...sortedSets.keys(),
          ]);
          const matched = Array.from(allKeys).filter((k) => k.startsWith(prefix));
          reply(['0', matched]);
          return;
        }

        if (op === 'ZREM') {
          const set = sortedSets.get(String(cmd[1]));
          reply(set?.delete(String(cmd[2])) ? 1 : 0);
          return;
        }

        if (op === 'DBSIZE') {
          reply(counters.size + strings.size + sortedSets.size);
          return;
        }

        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Unsupported op: ${op}` }));
      });
    };

    if (simulateDelayMs > 0) {
      const timer = setTimeout(respond, simulateDelayMs);
      req.on('close', () => clearTimeout(timer));
    } else {
      respond();
    }
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  return {
    url: `http://127.0.0.1:${addr.port}`,
    token,
    setSimulateError: (status) => {
      simulateError = status;
    },
    setSimulateDelayMs: (delayMs) => {
      simulateDelayMs = delayMs;
    },
    setForeignKey: (key, value) => {
      strings.set(key, { value, expiresAtMs: Date.now() + 60_000 });
    },
    hasForeignKey: (key) => strings.has(key),
    getCommandsSeen: () => [...commandsSeen],
    close: async () => {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

describe('UpstashRedisStateStore security & multi-instance atomic enforcement', () => {
  it('rejects insecure remote http:// URLs, embedded URL credentials, and missing tokens', () => {
    assert.throws(
      () =>
        new UpstashRedisStateStore({
          restUrl: 'http://redis.example.com',
          restToken: 'token-123',
        }),
      /INSECURE_REDIS_REST_URL/
    );
    assert.throws(
      () =>
        new UpstashRedisStateStore({
          restUrl: 'https://user:pass@redis.example.com',
          restToken: 'token-123',
        }),
      /REDIS_URL_EMBEDDED_CREDENTIALS/
    );
    assert.throws(
      () =>
        new UpstashRedisStateStore({
          restUrl: 'https://redis.example.com',
          restToken: '   ',
        }),
      /MISSING_REDIS_REST_TOKEN/
    );
  });

  it('enforces exact global quota, cooldowns, and expiring leases across 2 replica stores', async () => {
    const mock = await startMockUpstashServer();
    try {
      const replicaA = new UpstashRedisStateStore({
        restUrl: mock.url,
        restToken: mock.token,
        allowInsecureLocalhost: true,
      });
      const replicaB = new UpstashRedisStateStore({
        restUrl: mock.url,
        restToken: mock.token,
        allowInsecureLocalhost: true,
      });

      const pingRes = await replicaA.ping();
      assert.equal(pingRes.ok, true);
      assert.equal(pingRes.errorCode, null);

      const spec = [
        { key: 'shared:user:1:min', windowMs: 60_000, limit: 10, scope: 'minute' as const },
        { key: 'shared:user:1:day', windowMs: 86_400_000, limit: 5, scope: 'day' as const },
      ];

      const calls = Array.from({ length: 20 }, (_, i) =>
        (i % 2 === 0 ? replicaA : replicaB).checkAndConsumeQuotas(spec)
      );
      const results = await Promise.all(calls);
      const allowed = results.filter((r) => r.allowed).length;
      const denied = results.filter((r) => !r.allowed).length;
      assert.equal(allowed, 5);
      assert.equal(denied, 15);
      assert.ok(results.find((r) => !r.allowed)?.failedCheck?.scope === 'day');

      // Cooldown synced across replicas
      const until = Date.now() + 20_000;
      await replicaA.setCooldown('gemini:primary', until, 'RATE_LIMIT');
      assert.equal(await replicaB.getCooldownUntil('gemini:primary'), Math.floor(until));
      await replicaB.clearCooldown('gemini:primary');
      assert.equal(await replicaA.getCooldownUntil('gemini:primary'), 0);

      // Expiring concurrency leases synced across replicas
      const l1 = await replicaA.acquireConcurrencySlot('research', 2, 10_000);
      const l2 = await replicaB.acquireConcurrencySlot('research', 2, 10_000);
      const l3 = await replicaA.acquireConcurrencySlot('research', 2, 10_000);
      assert.equal(l1.acquired, true);
      assert.equal(l2.acquired, true);
      assert.equal(l3.acquired, false);
      await replicaB.releaseConcurrencySlot('research', l1.token!);
      const l4 = await replicaA.acquireConcurrencySlot('research', 2, 10_000);
      assert.equal(l4.acquired, true);
      assert.ok((await replicaA.getTrackedKeyCount()) >= 2);
    } finally {
      await mock.close();
    }
  });

  it('recovers after quota window expiration and resets only prefixed keys (never FLUSHDB)', async () => {
    const mock = await startMockUpstashServer();
    try {
      mock.setForeignKey('other-app:session:abc', 'keep-me');
      const store = new UpstashRedisStateStore({
        restUrl: mock.url,
        restToken: mock.token,
        keyPrefix: 'orbit:test:',
        allowInsecureLocalhost: true,
      });

      const shortSpec = [
        { key: 'expiry:u1', windowMs: 1000, limit: 1, scope: 'minute' as const },
      ];
      const r1 = await store.checkAndConsumeQuotas(shortSpec);
      const r2 = await store.checkAndConsumeQuotas(shortSpec);
      assert.equal(r1.allowed, true);
      assert.equal(r2.allowed, false);

      // Wait just past the 1000ms TTL window and confirm automatic recovery
      await new Promise((r) => setTimeout(r, 1080));
      const r3 = await store.checkAndConsumeQuotas(shortSpec);
      assert.equal(r3.allowed, true);

      await store.reset();
      assert.equal(mock.hasForeignKey('other-app:session:abc'), true);
      assert.equal(mock.getCommandsSeen().includes('FLUSHDB'), false);
      assert.equal(mock.getCommandsSeen().includes('SCAN'), true);
    } finally {
      await mock.close();
    }
  });

  it('handles wrong token, timeouts, degraded recovery, bounded fallback, and fail_closed cooldown preservation', async () => {
    const mock = await startMockUpstashServer();
    const origWarn = console.warn;
    const warnings: string[] = [];
    console.warn = (msg?: unknown) => warnings.push(String(msg ?? ''));

    try {
      // Wrong Bearer token must fail closed with REDIS_HTTP_401 and zero token leakage
      const wrongAuthStore = new UpstashRedisStateStore({
        restUrl: mock.url,
        restToken: 'wrong-secret-token-xyz',
        allowInsecureLocalhost: true,
        failureMode: 'fail_closed',
      });
      const badPing = await wrongAuthStore.ping();
      assert.equal(badPing.ok, false);
      assert.equal(badPing.errorCode, 'REDIS_HTTP_401');
      assert.equal(wrongAuthStore.getHealthStatus().degraded, true);

      // Active cooldown cached before outage must remain enforced during fail_closed outage
      const closedStore = new UpstashRedisStateStore({
        restUrl: mock.url,
        restToken: mock.token,
        allowInsecureLocalhost: true,
        failureMode: 'fail_closed',
        timeoutMs: 250,
      });
      const cdUntil = Date.now() + 20_000;
      await closedStore.setCooldown('gemini:primary', cdUntil, 'RATE_LIMIT');
      assert.equal(await closedStore.getCooldownUntil('gemini:primary'), Math.floor(cdUntil));

      // Simulate hard HTTP 500 outage
      mock.setSimulateError(500);
      const denied = await closedStore.checkAndConsumeQuotas([
        { key: 'outage:1', windowMs: 60_000, limit: 5, scope: 'minute' },
      ]);
      assert.equal(denied.allowed, false);
      assert.equal(denied.storeUnavailable, true);
      assert.equal(closedStore.getHealthStatus().degraded, true);
      assert.equal(closedStore.getHealthStatus().lastErrorCode, 'REDIS_HTTP_500');
      // Cached cooldown is still active during outage (never fails open)
      assert.ok((await closedStore.getCooldownUntil('gemini:primary')) > Date.now());

      // local_fallback must remain strictly bounded (never unlimited)
      const fallbackStore = new UpstashRedisStateStore({
        restUrl: mock.url,
        restToken: mock.token,
        allowInsecureLocalhost: true,
        failureMode: 'local_fallback',
      });
      const fallbackResults = await Promise.all(
        Array.from({ length: 10 }, () =>
          fallbackStore.checkAndConsumeQuotas([
            { key: 'outage:bounded', windowMs: 60_000, limit: 3, scope: 'minute' },
          ])
        )
      );
      assert.equal(fallbackResults.filter((r) => r.allowed).length, 3);
      assert.equal(fallbackResults.filter((r) => !r.allowed).length, 7);

      // Timeout (slow server exceeding 250ms AbortController budget) triggers REDIS_TIMEOUT
      mock.setSimulateError(null);
      mock.setSimulateDelayMs(450);
      const timeoutRes = await closedStore.checkAndConsumeQuotas([
        { key: 'outage:timeout', windowMs: 60_000, limit: 5, scope: 'minute' },
      ]);
      assert.equal(timeoutRes.allowed, false);
      assert.equal(timeoutRes.storeUnavailable, true);
      assert.equal(closedStore.getHealthStatus().lastErrorCode, 'REDIS_TIMEOUT');

      // Recovery once latency normalizes clears degraded flag
      mock.setSimulateDelayMs(0);
      const recovered = await closedStore.ping();
      assert.equal(recovered.ok, true);
      assert.equal(closedStore.getHealthStatus().degraded, false);
      assert.ok(closedStore.getHealthStatus().lastSuccessAtMs !== null);

      assert.equal(
        warnings.some((w) => w.includes(mock.token) || w.includes('wrong-secret-token-xyz')),
        false,
        'Redis tokens must never appear in logs'
      );
    } finally {
      console.warn = origWarn;
      await mock.close();
    }
  });

  it('enforces shared distributed quotas and returns 503 on fail_closed outage across 2 Express replicas', async () => {
    const mock = await startMockUpstashServer();
    const makeReplica = async (failureMode: 'local_fallback' | 'fail_closed') => {
      const store = new UpstashRedisStateStore({
        restUrl: mock.url,
        restToken: mock.token,
        allowInsecureLocalhost: true,
        failureMode,
      });
      const quotas = {
        ...SERVER_CONFIG.quotas,
        user: {
          ...SERVER_CONFIG.quotas.user,
          chat: { perMinute: 3, perDay: 10 },
        },
      };
      const ctrl = createAuthAndQuotaController({
        firebaseProjectId: 'orbit-a9652',
        requireAuthForAi: false,
        isProd: false,
        guestCookieSecret: 'shared-secret-at-least-32-characters!!',
        quotas,
        asyncStateStore: store,
        verifyToken: async () => ({
          ok: true,
          user: { uid: 'uid-shared', email: 'u@example.com', emailVerified: true },
        }),
      });
      const app = express();
      app.post('/api/ai/chat', ctrl.middleware('chat'), (_req, res) => {
        res.json({ ok: true });
      });
      const server = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
      });
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      return {
        url: `http://127.0.0.1:${addr.port}/api/ai/chat`,
        close: async () => {
          server.closeAllConnections?.();
          await new Promise<void>((resolve) => server.close(() => resolve()));
        },
      };
    };

    const app1 = await makeReplica('fail_closed');
    const app2 = await makeReplica('fail_closed');
    try {
      const responses = await Promise.all(
        Array.from({ length: 8 }, (_, i) =>
          fetch(i % 2 === 0 ? app1.url : app2.url, {
            method: 'POST',
            headers: { Authorization: 'Bearer valid-mock-token' },
          })
        )
      );
      assert.equal(responses.filter((r) => r.status === 200).length, 3);
      assert.equal(responses.filter((r) => r.status === 429).length, 5);

      // During outage in fail_closed mode, Express returns 503 SERVICE_UNAVAILABLE with Retry-After (never bypasses)
      mock.setSimulateError(503);
      const outageRes = await fetch(app1.url, {
        method: 'POST',
        headers: { Authorization: 'Bearer valid-mock-token' },
      });
      assert.equal(outageRes.status, 503);
      assert.ok(outageRes.headers.get('retry-after'));
      const body = (await outageRes.json()) as { code?: string };
      assert.equal(body.code, 'SERVICE_UNAVAILABLE');
    } finally {
      await app1.close();
      await app2.close();
      await mock.close();
    }
  });

  it('activates upstash-redis automatically via createAsyncStateStoreFromEnv and scrubs secrets in logs', () => {
    const local = createAsyncStateStoreFromEnv({});
    assert.equal(local.info.activeBackend, 'in-memory');
    assert.equal(local.info.isDistributed, false);

    const distributed = createAsyncStateStoreFromEnv({
      UPSTASH_REDIS_REST_URL: 'https://test-db.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'test-token-value',
      REDIS_FAILURE_MODE: 'fail_closed',
    });
    assert.equal(distributed.info.activeBackend, 'upstash-redis');
    assert.equal(distributed.info.isDistributed, true);
    assert.equal(distributed.info.failureMode, 'fail_closed');

    // Verify scrubSecret redacts Redis URLs and secret env vars
    const origRedisTok = process.env.UPSTASH_REDIS_REST_TOKEN;
    const origSession = process.env.ORBIT_SESSION_SECRET;
    process.env.UPSTASH_REDIS_REST_TOKEN = 'upstash_secret_987654';
    process.env.ORBIT_SESSION_SECRET = 'session_secret_123456';
    try {
      const scrubbed = scrubSecret(
        'err rediss://default:pw@host:6379 tok=upstash_secret_987654 sess=session_secret_123456'
      );
      assert.equal(scrubbed.includes('upstash_secret_987654'), false);
      assert.equal(scrubbed.includes('session_secret_123456'), false);
      assert.equal(scrubbed.includes('rediss://'), false);
      assert.ok(scrubbed.includes('[REDACTED_REDIS_URL]'));
    } finally {
      if (origRedisTok === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
      else process.env.UPSTASH_REDIS_REST_TOKEN = origRedisTok;
      if (origSession === undefined) delete process.env.ORBIT_SESSION_SECRET;
      else process.env.ORBIT_SESSION_SECRET = origSession;
    }
  });
});
