import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {
  InMemoryStateStore,
  createStateStoreFromEnv,
  type QuotaCheckSpec,
} from '../server/distributedStore.ts';
import {
  getSystemObservabilitySnapshot,
  logStructuredEvent,
  resetPerfSummaryForTests,
} from '../server/telemetry.ts';
import { registerHealthRoute } from '../server/routes/health.ts';

describe('InMemoryStateStore atomic quotas, cooldowns, and concurrency leases', () => {
  it('enforces multi-dimension quotas atomically without charging rejected buckets', () => {
    const store = new InMemoryStateStore(100);
    const t0 = 1_700_000_000_000;
    const checks: QuotaCheckSpec[] = [
      { key: 'user:1:min', windowMs: 60_000, limit: 5, scope: 'minute' },
      { key: 'user:1:day', windowMs: 86_400_000, limit: 2, scope: 'day' },
    ];

    assert.equal(store.checkAndConsumeQuotas(checks, t0).allowed, true);
    assert.equal(store.checkAndConsumeQuotas(checks, t0 + 10).allowed, true);

    const rejected = store.checkAndConsumeQuotas(checks, t0 + 20);
    assert.equal(rejected.allowed, false);
    assert.equal(rejected.failedCheck?.scope, 'day');
    assert.ok(rejected.retryAfterSec >= 1);

    // Day bucket resets at t0 + 86_400_000; minute bucket must NOT have been overcharged (2 used < 5 limit).
    const afterDayReset = store.checkAndConsumeQuotas(checks, t0 + 86_400_001);
    assert.equal(afterDayReset.allowed, true);
    assert.equal(afterDayReset.count, 1);
  });

  it('enforces exact limit across 25 concurrent quota checks', async () => {
    const store = new InMemoryStateStore(200);
    const now = Date.now();
    const spec: QuotaCheckSpec[] = [
      { key: 'burst:guest:1', windowMs: 60_000, limit: 6, scope: 'minute' },
    ];
    const results = await Promise.all(
      Array.from({ length: 25 }, () => Promise.resolve(store.checkAndConsumeQuotas(spec, now)))
    );
    const allowedCount = results.filter((r) => r.allowed).length;
    const deniedCount = results.filter((r) => !r.allowed).length;
    assert.equal(allowedCount, 6);
    assert.equal(deniedCount, 19);
  });

  it('tracks cooldown expiry and clear safely', () => {
    const store = new InMemoryStateStore(100);
    const t0 = 1_700_000_000_000;
    assert.equal(store.getCooldownUntil('gemini:primary', t0), 0);

    store.setCooldown('gemini:primary', t0 + 30_000, 'RATE_LIMIT');
    assert.equal(store.getCooldownUntil('gemini:primary', t0 + 5_000), t0 + 30_000);
    assert.equal(store.getCooldownUntil('gemini:primary', t0 + 30_001), 0);

    store.setCooldown('gemini:backup', t0 + 60_000, 'SERVICE_UNAVAILABLE');
    store.clearCooldown('gemini:backup');
    assert.equal(store.getCooldownUntil('gemini:backup', t0 + 1_000), 0);
  });

  it('acquires, limits, releases, and auto-reclaims expired concurrency leases', () => {
    const store = new InMemoryStateStore(100);
    const t0 = 1_700_000_000_000;

    const l1 = store.acquireConcurrencySlot('route:research', 2, 10_000, t0);
    const l2 = store.acquireConcurrencySlot('route:research', 2, 10_000, t0 + 500);
    const l3 = store.acquireConcurrencySlot('route:research', 2, 10_000, t0 + 600);

    assert.equal(l1.acquired, true);
    assert.equal(l2.acquired, true);
    assert.equal(l3.acquired, false);
    assert.equal(l3.activeCount, 2);

    // Release one slot cleanly
    store.releaseConcurrencySlot('route:research', l1.token!);
    const l4 = store.acquireConcurrencySlot('route:research', 2, 10_000, t0 + 700);
    assert.equal(l4.acquired, true);

    // After TTL passes, expired leases are automatically reclaimed
    const l5 = store.acquireConcurrencySlot('route:research', 2, 10_000, t0 + 12_000);
    assert.equal(l5.acquired, true);
    assert.equal(l5.activeCount, 1);
  });

  it('reports zero-cost default and pending Redis migration evaluation without failing', () => {
    const local = createStateStoreFromEnv({});
    assert.equal(local.info.activeBackend, 'in-memory');
    assert.equal(local.info.isDistributed, false);
    assert.equal(local.info.redisUrlConfigured, false);
    assert.ok(local.info.freeTierOptions.length >= 2);

    const pending = createStateStoreFromEnv({ REDIS_URL: 'rediss://default:secret@example:6379' });
    assert.equal(pending.info.activeBackend, 'redis-configured-adapter-pending');
    assert.equal(pending.info.isDistributed, false);
    assert.equal(pending.info.redisUrlConfigured, true);
  });
});

describe('Structured PII-free observability & admin-gated health details', () => {
  it('strips sensitive PII keys and scrubs embedded emails/secrets from structured logs', () => {
    const emitted: string[] = [];
    const record = logStructuredEvent(
      'info',
      'auth_event',
      {
        route: '/api/ai/chat',
        status: 200,
        email: 'private@example.com',
        password: 'super-secret-password',
        token: 'eyJhbGciOiJSUzI1NiJ9.payload.sig',
        cookie: 'orbit_gid=v2.abc',
        prompt: 'My private prompt',
        uid: 'firebase-uid-123',
        note: 'Contact private@example.com or Bearer eyJhbGciOiJSUzI1NiJ9.abc.def',
      },
      (line) => emitted.push(line)
    );

    assert.equal(emitted.length, 1);
    const parsed = JSON.parse(emitted[0]) as Record<string, unknown>;
    assert.equal(record.event, 'auth_event');
    assert.equal(parsed.route, '/api/ai/chat');
    assert.equal('email' in parsed, false);
    assert.equal('password' in parsed, false);
    assert.equal('token' in parsed, false);
    assert.equal('cookie' in parsed, false);
    assert.equal('prompt' in parsed, false);
    assert.equal('uid' in parsed, false);
    assert.equal(String(parsed.note).includes('private@example.com'), false);
    assert.equal(String(parsed.note).includes('eyJhbGciOiJSUzI1NiJ9'), false);
  });

  it('exposes bounded numeric memory/uptime snapshot with zero secrets', () => {
    resetPerfSummaryForTests();
    const snap = getSystemObservabilitySnapshot();
    assert.ok(snap.uptimeSec >= 0);
    assert.ok(snap.memoryMb.rss > 0);
    assert.ok(snap.memoryMb.heapUsed > 0);
    assert.ok(snap.nodeMajor >= 20);
    assert.equal(typeof snap.perf.sampleSize, 'number');
  });

  it('keeps public /api/health minimal and serves observability/scalability only on /api/health/details', async () => {
    const app = express();
    registerHealthRoute(app, {
      adminGuard: (req, res, next) => {
        if (req.headers['x-test-admin'] === '1') {
          next();
          return;
        }
        res.status(401).json({ code: 'UNAUTHORIZED' });
      },
    });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      const pubRes = await fetch(`${base}/api/health`);
      assert.equal(pubRes.status, 200);
      const pubBody = (await pubRes.json()) as Record<string, unknown>;
      assert.equal('observability' in pubBody, false);
      assert.equal('scalability' in pubBody, false);
      assert.equal('model' in pubBody, false);

      const unauthRes = await fetch(`${base}/api/health/details`);
      assert.equal(unauthRes.status, 401);

      const adminRes = await fetch(`${base}/api/health/details`, {
        headers: { 'x-test-admin': '1' },
      });
      assert.equal(adminRes.status, 200);
      const adminBody = (await adminRes.json()) as Record<string, unknown>;
      assert.ok(adminBody.observability);
      assert.ok(adminBody.scalability);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
