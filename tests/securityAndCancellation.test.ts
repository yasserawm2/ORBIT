import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import {
  clearFirebaseCertCacheForTests,
  createAdminHealthGuard,
  createAuthAndQuotaController,
  createOriginGuard,
  verifyFirebaseIdToken,
  type OrbitQuotaConfig,
} from '../server/authAndQuota.ts';
import {
  buildChatSdkOptions,
  classifyGeminiError,
  createRequestDeadline,
  executeChatStreamWithDeadline,
  executeGeminiJsonWithDeadline,
  resolveTimeoutConfig,
} from '../server/geminiExecution.ts';
import { registerHealthRoute } from '../server/routes/health.ts';
import { runtimeState } from '../server/runtimeState.ts';
import { scrubSecret } from '../server/security.ts';
import { createRequestTrace, formatSafeTraceLog } from '../server/telemetry.ts';

const TEST_PROJECT_ID = 'orbit-test-project';
const TEST_ADMIN_EMAIL = 'admin@example.com';

const { publicKey: testPubKey, privateKey: testPrivKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const testPubPem = testPubKey.export({ type: 'spki', format: 'pem' }).toString();

const { privateKey: otherPrivKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});

function createSignedJwt(
  payloadOverrides: Record<string, unknown> = {},
  options?: {
    kid?: string;
    alg?: string;
    privateKey?: ReturnType<typeof generateKeyPairSync>['privateKey'];
    nowSec?: number;
  }
): string {
  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
  const header = {
    alg: options?.alg ?? 'RS256',
    typ: 'JWT',
    kid: options?.kid ?? 'test-kid-1',
  };
  const payload = {
    iss: `https://securetoken.google.com/${TEST_PROJECT_ID}`,
    aud: TEST_PROJECT_ID,
    auth_time: nowSec - 60,
    iat: nowSec - 60,
    exp: nowSec + 3600,
    sub: 'uid-alice-123',
    email: 'alice@example.com',
    email_verified: true,
    ...payloadOverrides,
  };
  const headerB64 = Buffer.from(JSON.stringify(header)).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  if (header.alg === 'none') {
    return `${signingInput}.`;
  }
  const sig = sign('RSA-SHA256', Buffer.from(signingInput), options?.privateKey ?? testPrivKey);
  return `${signingInput}.${sig.toString('base64url')}`;
}

function makeTestQuotas(overrides?: Partial<OrbitQuotaConfig>): OrbitQuotaConfig {
  return {
    minuteWindowMs: 60_000,
    maxTrackedKeys: 500,
    guest: {
      chat: { perMinute: 2, perDay: 3 },
      research: { perMinute: 1, perDay: 2 },
      focusPlan: { perMinute: 2, perDay: 4 },
    },
    user: {
      chat: { perMinute: 4, perDay: 6 },
      research: { perMinute: 3, perDay: 5 },
      focusPlan: { perMinute: 4, perDay: 6 },
    },
    ipCeiling: {
      chat: { perMinute: 5, perDay: 8 },
      research: { perMinute: 4, perDay: 6 },
      focusPlan: { perMinute: 5, perDay: 8 },
    },
    ...overrides,
  };
}

async function withTestServer<T>(
  app: express.Express,
  fn: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('verifyFirebaseIdToken validates RS256 signatures and rejects invalid/expired/tampered tokens', async () => {
  clearFirebaseCertCacheForTests();
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  let certFetchCount = 0;
  const fetchCerts = async () => {
    certFetchCount += 1;
    return { certs: { 'test-kid-1': testPubPem }, maxAgeSec: 3600 };
  };

  const valid = await verifyFirebaseIdToken(createSignedJwt({}, { nowSec }), {
    projectId: TEST_PROJECT_ID,
    now: () => nowMs,
    fetchCerts,
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.user.uid, 'uid-alice-123');
    assert.equal(valid.user.email, 'alice@example.com');
    assert.equal(valid.user.emailVerified, true);
  }
  assert.equal(certFetchCount, 1);

  const expired = await verifyFirebaseIdToken(
    createSignedJwt({ exp: nowSec - 10, iat: nowSec - 100 }, { nowSec }),
    { projectId: TEST_PROJECT_ID, now: () => nowMs, fetchCerts }
  );
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, 'AUTH_EXPIRED');

  const wrongAud = await verifyFirebaseIdToken(createSignedJwt({ aud: 'other-project' }, { nowSec }), {
    projectId: TEST_PROJECT_ID,
    now: () => nowMs,
    fetchCerts,
  });
  assert.equal(wrongAud.ok, false);

  const wrongIss = await verifyFirebaseIdToken(
    createSignedJwt({ iss: 'https://securetoken.google.com/other-project' }, { nowSec }),
    { projectId: TEST_PROJECT_ID, now: () => nowMs, fetchCerts }
  );
  assert.equal(wrongIss.ok, false);

  const badSig = await verifyFirebaseIdToken(
    createSignedJwt({}, { nowSec, privateKey: otherPrivKey }),
    { projectId: TEST_PROJECT_ID, now: () => nowMs, fetchCerts }
  );
  assert.equal(badSig.ok, false);

  const algNone = await verifyFirebaseIdToken(createSignedJwt({}, { nowSec, alg: 'none' }), {
    projectId: TEST_PROJECT_ID,
    now: () => nowMs,
    fetchCerts,
  });
  assert.equal(algNone.ok, false);

  // Cached cert reused without redundant network calls
  assert.equal(certFetchCount, 1);
});

test('Auth & Quota middleware enforces guest/user separation, blocks cookie-clear & header spoofing bypass, and never downgrades forged tokens', async () => {
  clearFirebaseCertCacheForTests();
  let clockMs = Date.now();
  const fetchCerts = async () => ({ certs: { 'test-kid-1': testPubPem }, maxAgeSec: 3600 });

  const controller = createAuthAndQuotaController({
    firebaseProjectId: TEST_PROJECT_ID,
    requireAuthForAi: false,
    isProd: false,
    guestCookieSecret: 'test-guest-secret-0123456789abcdef',
    quotas: makeTestQuotas(),
    now: () => clockMs,
    verifyToken: (token) =>
      verifyFirebaseIdToken(token, { projectId: TEST_PROJECT_ID, now: () => clockMs, fetchCerts }),
  });

  const app = express();
  app.use(express.json());
  app.post('/api/ai/chat', createOriginGuard({ isProd: true }), controller.middleware('chat'), (req, res) => {
    res.json({ ok: true, caller: req.orbitCaller });
  });

  await withTestServer(app, async (baseUrl) => {
    // 1. Cross-origin browser request blocked with 403
    const crossOrigin = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(crossOrigin.status, 403);

    // 2. Forged Bearer token MUST return 401 and NEVER fall back to guest mode
    const forged = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer forged.jwt.token',
      },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(forged.status, 401);

    // 3. Legitimate guest access works, issues signed HttpOnly cookie, and enforces per-minute limit (2)
    const g1 = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-user-id': 'spoofed-vip', 'x-forwarded-for': '1.2.3.4' },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(g1.status, 200);
    assert.equal(g1.headers.get('x-quota-scope'), 'guest');
    const cookie = g1.headers.get('set-cookie');
    assert.ok(cookie && cookie.includes('orbit_gid=') && cookie.includes('HttpOnly'));

    // 4. Clearing cookie AND spoofing x-forwarded-for CANNOT bypass IP-bound guest quota
    const g2 = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '9.9.9.9' },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(g2.status, 200);

    const g3Blocked = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '8.8.8.8' },
      body: JSON.stringify({ language: 'ar' }),
    });
    assert.equal(g3Blocked.status, 429);
    assert.ok(Number(g3Blocked.headers.get('retry-after')) >= 1);
    const g3Body = (await g3Blocked.json()) as { code: string; scope: string; window: string };
    assert.equal(g3Body.code, 'RATE_LIMIT');
    assert.equal(g3Body.scope, 'guest');
    assert.equal(g3Body.window, 'minute');

    // 5. Advance 61s: guest daily cap (3) triggers on 4th request of the day
    clockMs += 61_000;
    const g4 = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(g4.status, 200);

    const g5Daily = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(g5Daily.status, 429);
    const g5Body = (await g5Daily.json()) as { code: string; window: string };
    assert.equal(g5Body.code, 'QUOTA_EXHAUSTED');
    assert.equal(g5Body.window, 'day');

    // 6. Authenticated users get their own higher quota scope AND share an IP ceiling (5/min)
    const nowSec = Math.floor(clockMs / 1000);
    const aliceToken = createSignedJwt({ sub: 'uid-alice' }, { nowSec });
    const bobToken = createSignedJwt({ sub: 'uid-bob', email: 'bob@example.com' }, { nowSec });

    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
        body: JSON.stringify({ language: 'en' }),
      });
      assert.equal(r.status, 200);
      assert.equal(r.headers.get('x-quota-scope'), 'user');
    }

    // Alice's 5th request in the same minute hits user per-minute limit (4)
    const alice5 = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(alice5.status, 429);

    // Bob can make 1 request (reaching IP ceiling = 5/min), then Bob's 2nd is blocked by IP ceiling!
    const bob1 = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bobToken}` },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(bob1.status, 200);

    const bob2IpCeiling = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bobToken}` },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(bob2IpCeiling.status, 429);
  });
});

test('REQUIRE_AUTH_FOR_AI=true rejects anonymous guests with 401', async () => {
  const controller = createAuthAndQuotaController({
    firebaseProjectId: TEST_PROJECT_ID,
    requireAuthForAi: true,
    isProd: false,
    guestCookieSecret: 'test-guest-secret-0123456789abcdef',
    quotas: makeTestQuotas(),
  });
  const app = express();
  app.post('/api/ai/research', controller.middleware('research'), (_req, res) => {
    res.json({ ok: true });
  });
  await withTestServer(app, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/ai/research`, { method: 'POST' });
    assert.equal(res.status, 401);
    const body = (await res.json()) as { code: string };
    assert.equal(body.code, 'AUTH_REQUIRED');
  });
});

test('Public GET /api/health hides internal diagnostics; /api/health/details requires admin credentials', async () => {
  clearFirebaseCertCacheForTests();
  const nowSec = Math.floor(Date.now() / 1000);
  const fetchCerts = async () => ({ certs: { 'test-kid-1': testPubPem }, maxAgeSec: 3600 });

  const adminGuard = createAdminHealthGuard({
    firebaseProjectId: TEST_PROJECT_ID,
    adminEmail: TEST_ADMIN_EMAIL,
    adminToken: 'super-secret-admin-token-1234',
    verifyToken: (token) => verifyFirebaseIdToken(token, { projectId: TEST_PROJECT_ID, fetchCerts }),
  });

  const app = express();
  registerHealthRoute(app, { adminGuard });

  await withTestServer(app, async (baseUrl) => {
    const pub = await fetch(`${baseUrl}/api/health`);
    assert.equal(pub.status, 200);
    const pubJson = (await pub.json()) as Record<string, unknown>;
    assert.equal(pubJson.status, 'ok');
    assert.equal(pubJson.service, 'orbit');
    // Must NOT expose internal operational metadata publicly
    assert.equal('model' in pubJson, false);
    assert.equal('fallbackModel' in pubJson, false);
    assert.equal('timeouts' in pubJson, false);
    assert.equal('perf' in pubJson, false);
    assert.equal('lastErrorStatus' in pubJson, false);
    assert.equal('lastFallbackCode' in pubJson, false);

    // Unauthenticated details rejected
    const noAuth = await fetch(`${baseUrl}/api/health/details`);
    assert.equal(noAuth.status, 401);

    // Non-admin verified Firebase user rejected with 403
    const userToken = createSignedJwt({ email: 'regular@example.com', email_verified: true }, { nowSec });
    const forbidden = await fetch(`${baseUrl}/api/health/details`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(forbidden.status, 403);

    // Unverified admin email rejected with 403
    const unverifiedAdmin = createSignedJwt({ email: TEST_ADMIN_EMAIL, email_verified: false }, { nowSec });
    const unverifiedRes = await fetch(`${baseUrl}/api/health/details`, {
      headers: { Authorization: `Bearer ${unverifiedAdmin}` },
    });
    assert.equal(unverifiedRes.status, 403);

    // Verified admin Firebase user allowed
    const adminToken = createSignedJwt({ email: TEST_ADMIN_EMAIL, email_verified: true }, { nowSec });
    const adminOk = await fetch(`${baseUrl}/api/health/details`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminOk.status, 200);
    const adminJson = (await adminOk.json()) as Record<string, unknown>;
    assert.equal('model' in adminJson, true);
    assert.equal('perf' in adminJson, true);

    // Configured HEALTH_ADMIN_TOKEN allowed
    const tokenOk = await fetch(`${baseUrl}/api/health/details`, {
      headers: { Authorization: 'Bearer super-secret-admin-token-1234' },
    });
    assert.equal(tokenOk.status, 200);
  });
});

test('scrubSecret and telemetry logs never leak API keys, Bearer tokens, JWTs, or user identifiers', () => {
  const fakeJwt = createSignedJwt();
  const scrubbed = scrubSecret(`Error AIzaSyFakeKey12345678901234 Bearer secret123 ${fakeJwt}`);
  assert.equal(scrubbed.includes('AIzaSyFakeKey'), false);
  assert.equal(scrubbed.includes('secret123'), false);
  assert.equal(scrubbed.includes(fakeJwt), false);

  const trace = createRequestTrace('/api/ai/chat', { log: () => {} });
  trace.setModel('gemini-helium');
  trace.setFailureCode(`err=${fakeJwt}`);
  const line = formatSafeTraceLog(trace.snapshot('error'));
  assert.equal(line.includes(fakeJwt), false);
  assert.equal(line.includes('alice@example.com'), false);
  assert.equal(line.includes('uid-alice-123'), false);
});

test('Real @google/genai SDK AbortSignal actually cancels upstream HTTP request on client disconnect and timeout', async () => {
  let activeCloseResolvers: Array<() => void> = [];
  let requestCount = 0;

  const mockGeminiServer = http.createServer((req, res) => {
    requestCount += 1;
    // Consume request body and intentionally hang to verify upstream abort cancellation.
    req.resume();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    const markClosed = () => {
      const pending = activeCloseResolvers;
      activeCloseResolvers = [];
      for (const resolve of pending) resolve();
    };
    req.on('close', () => {
      if (!res.writableEnded) markClosed();
    });
    res.on('close', () => {
      if (!res.writableEnded) markClosed();
    });
  });

  await new Promise<void>((resolve) => mockGeminiServer.listen(0, '127.0.0.1', resolve));
  const addr = mockGeminiServer.address() as AddressInfo;
  const mockBaseUrl = `http://127.0.0.1:${addr.port}`;
  const ai = new GoogleGenAI({ apiKey: 'mock-test-key', httpOptions: { baseUrl: mockBaseUrl } });
  const cfg = resolveTimeoutConfig({});

  try {
    // (a) Client disconnect cancels streaming request upstream
    const clientAbortObserved = new Promise<void>((resolve) => activeCloseResolvers.push(resolve));
    const clientController = new AbortController();
    let clientAborted = false;
    setTimeout(() => {
      clientAborted = true;
      clientController.abort(new Error('CLIENT_ABORTED'));
    }, 150);

    const streamResult = await executeChatStreamWithDeadline({
      candidates: ['mock-model'],
      primaryModel: 'mock-model',
      deadline: createRequestDeadline(5000),
      config: cfg,
      clientAbortSignal: clientController.signal,
      isClientAborted: () => clientAborted,
      createStream: async ({ model, timeoutMs, signal, maxRetries }) => {
        return ai.interactions.create(
          { model, input: 'ping', stream: true, store: false },
          buildChatSdkOptions(timeoutMs, signal, maxRetries)
        );
      },
      classifyErrorCode: (err) => classifyGeminiError(err, 'en').code,
      onTextDelta: () => {},
    });

    assert.equal(streamResult.aborted, true);
    await Promise.race([
      clientAbortObserved,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Mock server did not see client abort')), 1500)),
    ]);

    // (b) Timeout deadline cancels JSON request upstream
    const timeoutAbortObserved = new Promise<void>((resolve) => activeCloseResolvers.push(resolve));
    await assert.rejects(() =>
      executeGeminiJsonWithDeadline({
        candidates: ['mock-model'],
        primaryModel: 'mock-model',
        deadline: createRequestDeadline(200),
        minFallbackBudgetMs: 1000,
        clientAbortSignal: new AbortController().signal,
        isClientAborted: () => false,
        classifyErrorCode: (err) => classifyGeminiError(err, 'en').code,
        invokeModel: async ({ model, timeoutMs, signal }) => {
          return ai.interactions.create(
            { model, input: 'ping', store: false },
            { timeout_ms: timeoutMs, fetch_options: { signal } }
          );
        },
      })
    );
    await Promise.race([
      timeoutAbortObserved,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Mock server did not see timeout abort')), 1500)),
    ]);

    assert.equal(requestCount, 2);
  } finally {
    mockGeminiServer.closeAllConnections?.();
    await new Promise<void>((resolve) => mockGeminiServer.close(() => resolve()));
  }
});

test('Deep Research candidate ordering and fallback recover from flash-lite 503 and preserve Retry-After when both fail', async () => {
  runtimeState.resetForTests();

  // Normal ordering puts fast model first and primary model second
  assert.deepEqual(runtimeState.getResearchCandidateModels(), ['gemini-3.5-flash-lite', 'gemini-helium']);

  // Chat primary TIMEOUT cooldown must NOT strand Research without a backup model
  runtimeState.triggerPrimaryCooldown('TIMEOUT');
  assert.deepEqual(runtimeState.getResearchCandidateModels(), ['gemini-3.5-flash-lite', 'gemini-helium']);

  // flash-lite 503 promotes gemini-helium first
  runtimeState.triggerModelCooldown('gemini-3.5-flash-lite', 'SERVICE_UNAVAILABLE');
  assert.deepEqual(runtimeState.getResearchCandidateModels(), ['gemini-helium', 'gemini-3.5-flash-lite']);

  // If gemini-helium itself returns SERVICE_UNAVAILABLE, skip it for Research
  runtimeState.triggerModelCooldown('gemini-helium', 'SERVICE_UNAVAILABLE');
  assert.deepEqual(runtimeState.getResearchCandidateModels(), ['gemini-3.5-flash-lite']);

  runtimeState.resetForTests();

  // Mock fallback: flash-lite returns 503 with Retry-After, gemini-helium succeeds
  const attempts: string[] = [];
  const recovered = await executeGeminiJsonWithDeadline({
    candidates: runtimeState.getResearchCandidateModels(),
    primaryModel: 'gemini-3.5-flash-lite',
    deadline: createRequestDeadline(5000),
    minFallbackBudgetMs: 1000,
    clientAbortSignal: new AbortController().signal,
    isClientAborted: () => false,
    classifyErrorCode: (err) => classifyGeminiError(err, 'en').code,
    invokeModel: async ({ model }) => {
      attempts.push(model);
      if (model === 'gemini-3.5-flash-lite') {
        const err = new Error('currently experiencing high demand') as Error & {
          status?: number;
          headers?: Record<string, string>;
        };
        err.status = 503;
        err.headers = { 'retry-after': '12' };
        throw err;
      }
      return { ok: true, model };
    },
  });
  assert.deepEqual(attempts, ['gemini-3.5-flash-lite', 'gemini-helium']);
  assert.equal(recovered.usedModel, 'gemini-helium');
  assert.equal(recovered.fallbackAttempts, 1);

  // Mock double 503: throws SERVICE_UNAVAILABLE with Retry-After preserved (never fabricated output)
  await assert.rejects(
    () =>
      executeGeminiJsonWithDeadline({
        candidates: ['gemini-3.5-flash-lite', 'gemini-helium'],
        primaryModel: 'gemini-3.5-flash-lite',
        deadline: createRequestDeadline(5000),
        minFallbackBudgetMs: 1000,
        clientAbortSignal: new AbortController().signal,
        isClientAborted: () => false,
        classifyErrorCode: (err) => classifyGeminiError(err, 'en').code,
        invokeModel: async () => {
          const err = new Error('SERVICE_UNAVAILABLE') as Error & {
            status?: number;
            headers?: Record<string, string>;
          };
          err.status = 503;
          err.headers = { 'retry-after': '18' };
          throw err;
        },
      }),
    (err: unknown) => {
      const classified = classifyGeminiError(err, 'en');
      assert.equal(classified.code, 'SERVICE_UNAVAILABLE');
      assert.equal(classified.retryAfterMs, 18_000);
      return true;
    }
  );
});
