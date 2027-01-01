import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createSecurityHeadersMiddleware } from '../server/security.ts';
import { SERVER_CONFIG } from '../server/config.ts';
import { createAuthAndQuotaController, resolveGuestId } from '../server/authAndQuota.ts';
import { selectFirestoreCacheMode } from '../src/firebase/cacheIsolation.ts';

describe('Production CSP, HSTS, and Google OAuth browser compatibility', () => {
  it('permits Firebase Google Sign-In scripts & iframes and enforces HSTS using rightmost proxy proto', async () => {
    const app = express();
    app.set('trust proxy', 1);
    app.use(createSecurityHeadersMiddleware({ isProd: true }));
    app.get('/ping', (_req, res) => res.json({ ok: true }));

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const base = `http://127.0.0.1:${addr.port}`;

    try {
      const httpsRes = await fetch(`${base}/ping`, {
        headers: { 'X-Forwarded-Proto': 'http, https' },
      });
      assert.equal(httpsRes.status, 200);
      const csp = httpsRes.headers.get('content-security-policy') || '';
      assert.ok(csp.includes('https://apis.google.com'));
      assert.ok(csp.includes('https://www.gstatic.com'));
      assert.ok(csp.includes('frame-src'));
      assert.ok(csp.includes('https://*.firebaseapp.com'));
      assert.ok(csp.includes('https://accounts.google.com'));
      assert.equal(httpsRes.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
      assert.equal(
        httpsRes.headers.get('strict-transport-security'),
        'max-age=31536000; includeSubDomains'
      );

      // Client-prepended https before proxy-appended http must NOT emit HSTS
      const spoofRes = await fetch(`${base}/ping`, {
        headers: { 'X-Forwarded-Proto': 'https, http' },
      });
      assert.equal(spoofRes.headers.get('strict-transport-security'), null);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('issues hardened v2 Secure HttpOnly SameSite=None Partitioned guest cookies on production HTTPS', () => {
    const cookies: string[] = [];
    const req = {
      headers: { 'x-forwarded-proto': 'https' },
      secure: false,
    } as unknown as express.Request;
    const res = {
      append: (name: string, value: string) => {
        if (name.toLowerCase() === 'set-cookie') cookies.push(value);
      },
    } as unknown as express.Response;

    const guestId = resolveGuestId(req, res, {
      secret: 'test-persistent-secret-at-least-32-chars!!',
      isProd: true,
    });
    assert.match(guestId, /^[a-f0-9]{32}$/);
    assert.equal(cookies.length, 1);
    assert.match(cookies[0], /^orbit_gid=v2\./);
    assert.ok(cookies[0].includes('HttpOnly'));
    assert.ok(cookies[0].includes('Secure'));
    assert.ok(cookies[0].includes('SameSite=None'));
    assert.ok(cookies[0].includes('Partitioned'));
    assert.ok(cookies[0].includes('Max-Age=2592000'));
  });
});

describe('User data isolation & strict fail-closed authentication invariants', () => {
  it('never falls back to Guest Mode when an invalid or expired Bearer token is presented', async () => {
    const ctrl = createAuthAndQuotaController({
      firebaseProjectId: 'orbit-a9652',
      requireAuthForAi: false,
      isProd: false,
      guestCookieSecret: 'test-persistent-secret-at-least-32-chars!!',
      quotas: SERVER_CONFIG.quotas,
      verifyToken: async () => ({ ok: false, code: 'AUTH_EXPIRED', reason: 'token_expired' }),
    });

    const app = express();
    app.post('/api/ai/chat', ctrl.middleware('chat'), (_req, res) => {
      res.json({ source: 'live' });
    });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');

    try {
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/ai/chat`, {
        method: 'POST',
        headers: { Authorization: 'Bearer expired.jwt.token' },
      });
      assert.equal(res.status, 401);
      const body = (await res.json()) as { code?: string };
      assert.equal(body.code, 'AUTH_EXPIRED');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it('prevents cross-user and post-sign-out Firestore local cache reuse', () => {
    assert.deepEqual(
      selectFirestoreCacheMode({
        hasIndexedDb: true,
        pendingCacheWipe: false,
        lastCloudUid: 'uid-alice',
        activeUid: 'uid-bob',
      }),
      { mode: 'memory-fallback', reason: 'uid_mismatch' }
    );
    assert.deepEqual(
      selectFirestoreCacheMode({
        hasIndexedDb: true,
        pendingCacheWipe: false,
        lastCloudUid: 'uid-alice',
        activeUid: null,
      }),
      { mode: 'memory-fallback', reason: 'signed_out_with_prior_uid' }
    );
  });

  it('verifies firestore.rules enforces master default-deny, owner isolation, and no File Analysis storage', () => {
    const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    assert.ok(rules.includes('match /{document=**}'));
    assert.ok(rules.includes('allow read, write: if false;'));
    assert.ok(rules.includes('allow list: if false; // Never allow enumerating user accounts'));
    assert.ok(rules.includes('isOwner(userId)'));
    assert.ok(rules.includes('resource.data.ownerId == userId'));
    assert.equal(/match\s+\/(?:files|fileAnalysis|fileSummaries)\b/i.test(rules), false);
    assert.equal(rules.includes('Email/Password only'), false);
  });
});

describe('Render deployment Blueprint & orbit-compare preservation checks', () => {
  it('verifies render.yaml keeps CLOUD_SYNC_ENABLED false, pins Node 22.18, and auto-generates persistent secrets', () => {
    const yaml = fs.readFileSync(path.resolve(process.cwd(), 'render.yaml'), 'utf8');
    assert.ok(yaml.includes('NODE_VERSION\n        value: 22.18.0'));
    assert.ok(yaml.includes('healthCheckPath: /api/health'));
    assert.ok(yaml.includes('CLOUD_SYNC_ENABLED\n        value: "false"'));
    assert.ok(yaml.includes('ORBIT_SESSION_SECRET\n        generateValue: true'));
    assert.ok(yaml.includes('HEALTH_ADMIN_TOKEN\n        generateValue: true'));
    assert.ok(yaml.includes('VITE_FIREBASE_API_KEY\n        sync: false'));
    assert.ok(yaml.includes('FIREBASE_PROJECT_ID\n        value: orbit-a9652'));
    assert.ok(yaml.includes('VITE_FIREBASE_AUTH_DOMAIN\n        value: orbit-a9652.firebaseapp.com'));
    assert.equal(/AIza[0-9A-Za-z\-_]{15,}/.test(yaml), false);
  });

  it('confirms public/orbit-compare/ remains untouched pending explicit approval', () => {
    const compareDir = path.resolve(process.cwd(), 'public/orbit-compare');
    assert.equal(fs.existsSync(compareDir), true);
    const countFiles = (dir: string): number =>
      fs.readdirSync(dir, { withFileTypes: true }).reduce((acc, entry) => {
        const full = path.join(dir, entry.name);
        return acc + (entry.isDirectory() ? countFiles(full) : 1);
      }, 0);
    assert.equal(countFiles(compareDir), 29);
  });
});
