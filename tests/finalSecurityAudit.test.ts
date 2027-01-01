import assert from 'node:assert/strict';
import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import {
  clearFirebaseCertCacheForTests,
  createAdminHealthGuard,
  createAuthAndQuotaController,
  createOriginGuard,
  resolveGuestId,
  signGuestCookieValue,
  verifyFirebaseIdToken,
  verifySignedGuestCookie,
  type OrbitQuotaConfig,
} from '../server/authAndQuota.ts';
import { registerHealthRoute } from '../server/routes/health.ts';
import { scrubSecret } from '../server/security.ts';

const PROJECT_ID = 'orbit-a9652';
const ADMIN_EMAIL = 'yasserawm2@gmail.com';
const COOKIE_SECRET = 'audit-guest-cookie-secret-9876543210';

const { publicKey: pub1, privateKey: priv1 } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pub1Pem = pub1.export({ type: 'spki', format: 'pem' }).toString();

const { publicKey: pub2, privateKey: priv2 } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pub2Pem = pub2.export({ type: 'spki', format: 'pem' }).toString();

function makeJwt(
  payloadOverrides: Record<string, unknown> = {},
  options?: {
    kid?: string;
    alg?: string;
    privateKey?: ReturnType<typeof generateKeyPairSync>['privateKey'];
    hmacSecret?: string;
    nowSec?: number;
  }
): string {
  const nowSec = options?.nowSec ?? Math.floor(Date.now() / 1000);
  const alg = options?.alg ?? 'RS256';
  const header = { alg, typ: 'JWT', kid: options?.kid ?? 'kid-1' };
  const payload = {
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    aud: PROJECT_ID,
    auth_time: nowSec - 30,
    iat: nowSec - 30,
    exp: nowSec + 3600,
    sub: 'uid-audit-user',
    email: 'user@example.com',
    email_verified: true,
    ...payloadOverrides,
  };
  const h = Buffer.from(JSON.stringify(header)).toString('base64url');
  const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const input = `${h}.${p}`;
  if (alg === 'none') return `${input}.`;
  if (alg === 'HS256') {
    const sig = createHmac('sha256', options?.hmacSecret ?? pub1Pem).update(input).digest('base64url');
    return `${input}.${sig}`;
  }
  const sig = sign(alg === 'RS384' ? 'RSA-SHA384' : 'RSA-SHA256', Buffer.from(input), options?.privateKey ?? priv1);
  return `${input}.${sig.toString('base64url')}`;
}

function makeQuotas(): OrbitQuotaConfig {
  return {
    minuteWindowMs: 60_000,
    maxTrackedKeys: 500,
    guest: {
      chat: { perMinute: 4, perDay: 20 },
      research: { perMinute: 2, perDay: 10 },
      focusPlan: { perMinute: 3, perDay: 10 },
    },
    user: {
      chat: { perMinute: 5, perDay: 50 },
      research: { perMinute: 4, perDay: 20 },
      focusPlan: { perMinute: 5, perDay: 20 },
    },
    ipCeiling: {
      chat: { perMinute: 40, perDay: 200 },
      research: { perMinute: 20, perDay: 100 },
      focusPlan: { perMinute: 20, perDay: 100 },
    },
  };
}

async function withServer<T>(app: express.Express, fn: (baseUrl: string) => Promise<T>): Promise<T> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as AddressInfo;
  try {
    return await fn(`http://127.0.0.1:${addr.port}`);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('JWT algorithm confusion and invalid claim bounds are strictly rejected', async () => {
  clearFirebaseCertCacheForTests();
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const fetchCerts = async () => ({ certs: { 'kid-1': pub1Pem }, maxAgeSec: 3600 });

  // HS256 signed with public RSA key as HMAC secret (classic algorithm confusion attack)
  const hsConfused = makeJwt({}, { alg: 'HS256', hmacSecret: pub1Pem, nowSec });
  assert.equal(
    (await verifyFirebaseIdToken(hsConfused, { projectId: PROJECT_ID, now: () => nowMs, fetchCerts })).ok,
    false
  );

  // alg=none
  const noneAlg = makeJwt({}, { alg: 'none', nowSec });
  assert.equal(
    (await verifyFirebaseIdToken(noneAlg, { projectId: PROJECT_ID, now: () => nowMs, fetchCerts })).ok,
    false
  );

  // RS384 disallowed
  const rs384 = makeJwt({}, { alg: 'RS384', nowSec });
  assert.equal(
    (await verifyFirebaseIdToken(rs384, { projectId: PROJECT_ID, now: () => nowMs, fetchCerts })).ok,
    false
  );

  // exp <= iat rejected
  const invertedTimes = makeJwt({ iat: nowSec + 100, exp: nowSec + 50 }, { nowSec });
  assert.equal(
    (await verifyFirebaseIdToken(invertedTimes, { projectId: PROJECT_ID, now: () => nowMs, fetchCerts })).ok,
    false
  );

  // iat <= 0 rejected
  const zeroIat = makeJwt({ iat: 0, exp: nowSec + 100 }, { nowSec });
  assert.equal(
    (await verifyFirebaseIdToken(zeroIat, { projectId: PROJECT_ID, now: () => nowMs, fetchCerts })).ok,
    false
  );

  // auth_time <= 0 rejected
  const zeroAuthTime = makeJwt({ auth_time: 0 }, { nowSec });
  assert.equal(
    (await verifyFirebaseIdToken(zeroAuthTime, { projectId: PROJECT_ID, now: () => nowMs, fetchCerts })).ok,
    false
  );

  // nbf far in the future rejected
  const futureNbf = makeJwt({ nbf: nowSec + 3600 }, { nowSec });
  assert.equal(
    (await verifyFirebaseIdToken(futureNbf, { projectId: PROJECT_ID, now: () => nowMs, fetchCerts })).ok,
    false
  );

  // Non-PEM garbage cert value rejected safely
  clearFirebaseCertCacheForTests();
  const badCert = await verifyFirebaseIdToken(makeJwt({}, { nowSec }), {
    projectId: PROJECT_ID,
    now: () => nowMs,
    fetchCerts: async () => ({ certs: { 'kid-1': 'not-a-valid-pem' }, maxAgeSec: 3600 }),
  });
  assert.equal(badCert.ok, false);
});

test('Certificate expiration, key rotation, and concurrent refresh coalescing work safely', async () => {
  clearFirebaseCertCacheForTests();
  let clockMs = Date.now();
  let activeCerts: Record<string, string> = { 'kid-1': pub1Pem };
  let fetchCalls = 0;

  const fetchCerts = async () => {
    fetchCalls += 1;
    await new Promise((r) => setTimeout(r, 25));
    return { certs: { ...activeCerts }, maxAgeSec: 60 };
  };

  // Initial fetch caches kid-1
  const nowSec1 = Math.floor(clockMs / 1000);
  const ok1 = await verifyFirebaseIdToken(makeJwt({}, { kid: 'kid-1', privateKey: priv1, nowSec: nowSec1 }), {
    projectId: PROJECT_ID,
    now: () => clockMs,
    fetchCerts,
  });
  assert.equal(ok1.ok, true);
  assert.equal(fetchCalls, 1);

  // Rotate to kid-2 after cache refresh throttle (16s), fire 10 concurrent requests -> MUST coalesce into 1 fetch!
  clockMs += 16_000;
  activeCerts = { 'kid-1': pub1Pem, 'kid-2': pub2Pem };
  const nowSec2 = Math.floor(clockMs / 1000);
  const token2 = makeJwt({}, { kid: 'kid-2', privateKey: priv2, nowSec: nowSec2 });
  const burst = await Promise.all(
    Array.from({ length: 10 }, () =>
      verifyFirebaseIdToken(token2, { projectId: PROJECT_ID, now: () => clockMs, fetchCerts })
    )
  );
  assert.equal(burst.every((r) => r.ok), true);
  assert.equal(fetchCalls, 2);

  // Advance past 60s max-age -> cache expires and refreshes again
  clockMs += 65_000;
  const nowSec3 = Math.floor(clockMs / 1000);
  const ok3 = await verifyFirebaseIdToken(makeJwt({}, { kid: 'kid-2', privateKey: priv2, nowSec: nowSec3 }), {
    projectId: PROJECT_ID,
    now: () => clockMs,
    fetchCerts,
  });
  assert.equal(ok3.ok, true);
  assert.equal(fetchCalls, 3);
});

test('Guest cookies enforce server-signed expiration, reject tampering/legacy v1, and set secure production flags', async () => {
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const rawId = '0123456789abcdef0123456789abcdef';

  // Valid v2 cookie verifies before expiry
  const valid = signGuestCookieValue(rawId, COOKIE_SECRET, nowSec + 3600);
  assert.equal(verifySignedGuestCookie(valid, COOKIE_SECRET, nowMs), rawId);

  // Expired v2 cookie rejected strictly even if client ignores Max-Age
  assert.equal(verifySignedGuestCookie(valid, COOKIE_SECRET, nowMs + 3601 * 1000), null);

  // Future-inflated expiration (> 30 days + skew) rejected
  const inflated = signGuestCookieValue(rawId, COOKIE_SECRET, nowSec + 90 * 24 * 3600);
  assert.equal(verifySignedGuestCookie(inflated, COOKIE_SECRET, nowMs), null);

  // Tampered ID, tampered expiry, wrong secret, and legacy v1 rejected
  const parts = valid.split('.');
  assert.equal(verifySignedGuestCookie(`v2.${'f'.repeat(32)}.${parts[2]}.${parts[3]}`, COOKIE_SECRET, nowMs), null);
  assert.equal(verifySignedGuestCookie(`v2.${parts[1]}.${nowSec + 7200}.${parts[3]}`, COOKIE_SECRET, nowMs), null);
  assert.equal(verifySignedGuestCookie(valid, 'different-secret-0123456789abcdef', nowMs), null);
  assert.equal(verifySignedGuestCookie(`v1.${rawId}.${parts[3]}`, COOKIE_SECRET, nowMs), null);

  // Production cookie security attributes (HttpOnly, Secure, SameSite=None, Partitioned, Max-Age)
  const prodApp = express();
  prodApp.get('/cookie-test', (req, res) => {
    resolveGuestId(req, res, { secret: COOKIE_SECRET, isProd: true, now: () => nowMs });
    res.json({ ok: true });
  });
  await withServer(prodApp, async (baseUrl) => {
    const r = await fetch(`${baseUrl}/cookie-test`, {
      headers: { 'x-forwarded-proto': 'http' },
    });
    const setCookie = r.headers.get('set-cookie') ?? '';
    assert.ok(setCookie.startsWith('orbit_gid=v2.'));
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('Secure'));
    assert.ok(setCookie.includes('SameSite=None'));
    assert.ok(setCookie.includes('Partitioned'));
    assert.ok(setCookie.includes('Max-Age=2592000'));
  });

  // Non-prod spoofed comma-prepended x-forwarded-proto: "https, http" uses rightmost "http"
  const devApp = express();
  devApp.get('/cookie-dev', (req, res) => {
    resolveGuestId(req, res, { secret: COOKIE_SECRET, isProd: false, now: () => nowMs });
    res.json({ ok: true });
  });
  await withServer(devApp, async (baseUrl) => {
    const r = await fetch(`${baseUrl}/cookie-dev`, {
      headers: { 'x-forwarded-proto': 'https, http' },
    });
    const setCookie = r.headers.get('set-cookie') ?? '';
    assert.ok(setCookie.includes('SameSite=Lax'));
    assert.equal(setCookie.includes('; Secure'), false);
  });
});

test('Concurrent quota bursts are atomic, spoofed proxy headers cannot bypass IP/Origin guards, and malformed auth never downgrades', async () => {
  clearFirebaseCertCacheForTests();
  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const fetchCerts = async () => ({ certs: { 'kid-1': pub1Pem }, maxAgeSec: 3600 });

  const controller = createAuthAndQuotaController({
    firebaseProjectId: PROJECT_ID,
    requireAuthForAi: false,
    isProd: true,
    guestCookieSecret: COOKIE_SECRET,
    quotas: makeQuotas(),
    now: () => nowMs,
    verifyToken: (token) => verifyFirebaseIdToken(token, { projectId: PROJECT_ID, now: () => nowMs, fetchCerts }),
  });

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());
  app.post('/api/ai/chat', createOriginGuard({ isProd: true }), controller.middleware('chat'), (_req, res) => {
    res.json({ ok: true });
  });

  await withServer(app, async (baseUrl) => {
    // 1. Client-prepended X-Forwarded-Host spoof rejected with 403
    const spoofHost = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example',
        'X-Forwarded-Host': 'evil.example, app.orbit.example',
      },
      body: JSON.stringify({ language: 'en' }),
    });
    assert.equal(spoofHost.status, 403);

    // 2. Non-HTTP Origin schemes rejected with 403
    for (const badOrigin of ['null', 'javascript:alert(1)', 'file:///tmp/x']) {
      const r = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: badOrigin },
        body: JSON.stringify({ language: 'en' }),
      });
      assert.equal(r.status, 403);
    }

    // 3. Malformed auth headers strictly return 401 (never downgrade to Guest Mode)
    for (const badAuth of ['Basic dXNlcjpwYXNz', 'Bearer ', 'Bearer a b', `Bearer ${'x'.repeat(8500)}`]) {
      const r = await fetch(`${baseUrl}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: badAuth },
        body: JSON.stringify({ language: 'en' }),
      });
      assert.equal(r.status, 401);
    }

    // 4. 20 concurrent guest requests behind 1 trusted reverse proxy with client-prepended spoofed IPs
    //    (e.g. "203.0.113.X, 198.51.100.77") -> trust proxy: 1 resolves all to 198.51.100.77 -> EXACTLY 4 succeed, 16 return 429
    const guestBurst = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': `203.0.113.${i + 1}, 198.51.100.77`,
          },
          body: JSON.stringify({ language: 'en' }),
        })
      )
    );
    const guestOk = guestBurst.filter((r) => r.status === 200).length;
    const guest429 = guestBurst.filter((r) => r.status === 429).length;
    assert.equal(guestOk, 4);
    assert.equal(guest429, 16);

    // 5. 20 concurrent authenticated user requests -> EXACTLY 5 succeed, 15 return 429
    const userToken = makeJwt({ sub: 'uid-burst-1' }, { nowSec });
    const userBurst = await Promise.all(
      Array.from({ length: 20 }, () =>
        fetch(`${baseUrl}/api/ai/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${userToken}` },
          body: JSON.stringify({ language: 'en' }),
        })
      )
    );
    const userOk = userBurst.filter((r) => r.status === 200).length;
    const user429 = userBurst.filter((r) => r.status === 429).length;
    assert.equal(userOk, 5);
    assert.equal(user429, 15);
  });
});

test('Admin guard ignores short weak HEALTH_ADMIN_TOKEN, blocks oversized tokens, and scrubs email PII', async () => {
  clearFirebaseCertCacheForTests();
  const nowSec = Math.floor(Date.now() / 1000);
  const fetchCerts = async () => ({ certs: { 'kid-1': pub1Pem }, maxAgeSec: 3600 });

  const adminGuard = createAdminHealthGuard({
    firebaseProjectId: PROJECT_ID,
    adminEmail: ADMIN_EMAIL,
    adminToken: 'short-weak', // < 16 chars MUST be ignored!
    verifyToken: (token) => verifyFirebaseIdToken(token, { projectId: PROJECT_ID, fetchCerts }),
  });

  const app = express();
  registerHealthRoute(app, { adminGuard });

  await withServer(app, async (baseUrl) => {
    const weakRes = await fetch(`${baseUrl}/api/health/details`, {
      headers: { Authorization: 'Bearer short-weak' },
    });
    assert.equal(weakRes.status, 401);

    const hugeRes = await fetch(`${baseUrl}/api/health/details`, {
      headers: { Authorization: `Bearer ${'a'.repeat(8500)}` },
    });
    assert.equal(hugeRes.status, 401);

    const adminToken = makeJwt({ email: ADMIN_EMAIL, email_verified: true }, { nowSec });
    const adminOk = await fetch(`${baseUrl}/api/health/details`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminOk.status, 200);
  });

  // scrubSecret must redact email addresses alongside keys/tokens/JWTs
  const scrubbed = scrubSecret('Upstream error for user yasserawm2@gmail.com');
  assert.equal(scrubbed.includes('yasserawm2@gmail.com'), false);
  assert.ok(scrubbed.includes('[REDACTED_EMAIL]'));
});

test('Every AI route in server.ts enforces originGuard and authAndQuota before calling Gemini', () => {
  const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  for (const [route, bucket] of [
    ['/api/ai/chat', 'chat'],
    ['/api/ai/research', 'research'],
    ['/api/ai/focus-plan', 'focusPlan'],
  ] as const) {
    const pattern = new RegExp(
      `app\\.post\\(\\s*'${route}'\\s*,\\s*originGuard\\s*,\\s*authAndQuota\\.middleware\\('${bucket}'\\)`
    );
    assert.ok(pattern.test(serverSource), `Missing originGuard + authAndQuota on ${route}`);
  }
});
