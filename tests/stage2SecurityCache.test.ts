import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { NextFunction, Request, Response } from 'express';
import { BoundedTtlCache, InFlightDeduplicator } from '../server/cache.ts';
import {
  createRateLimiter,
  createSecurityHeadersMiddleware,
  sanitizeClientError,
  scrubSecret,
} from '../server/security.ts';
import {
  validateChatRequest,
  validateFocusPlanRequest,
  validateResearchRequest,
} from '../server/validation.ts';
import { jsonParseErrorHandler } from '../server/middleware.ts';

function createMockReq(overrides: Partial<Request> = {}): Request {
  return {
    method: 'POST',
    path: '/api/ai/chat',
    ip: '127.0.0.1',
    headers: {},
    body: {},
    secure: false,
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  } as unknown as Request;
}

function createMockRes() {
  const headers = new Map<string, string>();
  let statusCode = 200;
  let jsonBody: unknown = undefined;
  let ended = false;

  const res = {
    headersSent: false,
    setHeader(name: string, value: string | number | readonly string[]) {
      headers.set(name.toLowerCase(), String(value));
      return res;
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase());
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(body: unknown) {
      jsonBody = body;
      res.headersSent = true;
      return res;
    },
    end() {
      ended = true;
      res.headersSent = true;
      return res;
    },
  } as unknown as Response;

  return {
    res,
    headers,
    getStatus: () => statusCode,
    getJson: () => jsonBody,
    isEnded: () => ended,
  };
}

describe('BoundedTtlCache', () => {
  it('stores and expires entries based on TTL', () => {
    let clock = 1000;
    const cache = new BoundedTtlCache<string>({
      maxEntries: 5,
      defaultTtlMs: 500,
      now: () => clock,
    });

    cache.set('a', 'alpha');
    assert.equal(cache.get('a'), 'alpha');
    assert.equal(cache.has('a'), true);

    clock = 1500;
    assert.equal(cache.get('a'), undefined);
    assert.equal(cache.has('a'), false);
    const stats = cache.stats();
    assert.equal(stats.hits, 1);
    assert.equal(stats.misses, 1);
    assert.equal(stats.expiredPruned, 1);
  });

  it('evicts the least recently used entry when maxEntries is reached', () => {
    const cache = new BoundedTtlCache<string>({ maxEntries: 2, defaultTtlMs: 10_000 });
    cache.set('a', '1');
    cache.set('b', '2');
    // Touch 'a' so 'b' becomes oldest
    assert.equal(cache.get('a'), '1');
    cache.set('c', '3');

    assert.equal(cache.size, 2);
    assert.equal(cache.get('b'), undefined);
    assert.equal(cache.get('a'), '1');
    assert.equal(cache.get('c'), '3');
    assert.equal(cache.stats().evictions, 1);
  });

  it('prunes expired items before evicting live entries and refreshes TTL on overwrite', () => {
    let clock = 0;
    const cache = new BoundedTtlCache<string>({
      maxEntries: 2,
      defaultTtlMs: 100,
      now: () => clock,
    });

    cache.set('old', 'v1', 50);
    cache.set('live', 'v2', 500);
    clock = 60;
    cache.set('fresh', 'v3', 500);

    assert.equal(cache.size, 2);
    assert.equal(cache.stats().evictions, 0);
    assert.equal(cache.stats().expiredPruned, 1);

    cache.set('live', 'v2-updated', 1000);
    clock = 600;
    assert.equal(cache.get('live'), 'v2-updated');
    assert.equal(cache.get('fresh'), undefined);
  });
});

describe('InFlightDeduplicator', () => {
  it('coalesces concurrent calls with the same key', async () => {
    const dedup = new InFlightDeduplicator<string>();
    let calls = 0;
    let resolveFn!: (v: string) => void;

    const work = () => {
      calls += 1;
      return new Promise<string>((resolve) => {
        resolveFn = resolve;
      });
    };

    const p1 = dedup.run('same', work);
    const p2 = dedup.run('same', work);
    assert.equal(dedup.size, 1);
    assert.equal(dedup.has('same'), true);

    resolveFn('ok');
    const [r1, r2] = await Promise.all([p1, p2]);
    assert.equal(r1, 'ok');
    assert.equal(r2, 'ok');
    assert.equal(calls, 1);
    assert.equal(dedup.size, 0);
  });

  it('clears failed entries and does not cache rejections', async () => {
    const dedup = new InFlightDeduplicator<string>();
    let attempt = 0;

    await assert.rejects(
      () =>
        dedup.run('flaky', async () => {
          attempt += 1;
          throw new Error('temporary failure');
        }),
      /temporary failure/
    );

    assert.equal(dedup.size, 0);
    const recovered = await dedup.run('flaky', async () => {
      attempt += 1;
      return 'recovered';
    });
    assert.equal(recovered, 'recovered');
    assert.equal(attempt, 2);
  });
});

describe('security helpers', () => {
  it('scrubs API keys, bearer tokens, and query-string secrets', () => {
    const prevKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = 'TEST_SECRET_KEY_123456';
    try {
      const text =
        'fail TEST_SECRET_KEY_123456 AIzaSyABCDEF1234567890_xy Bearer eyJhbGciOiJIUzI1NiJ9.abc https://example.com?key=secret999&a=1';
      const scrubbed = scrubSecret(text);
      assert.equal(scrubbed.includes('TEST_SECRET_KEY_123456'), false);
      assert.equal(scrubbed.includes('AIzaSyABCDEF1234567890_xy'), false);
      assert.equal(scrubbed.includes('eyJhbGciOiJIUzI1NiJ9.abc'), false);
      assert.equal(scrubbed.includes('secret999'), false);
      assert.equal(scrubbed.includes('[REDACTED]'), true);
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('sanitizes stack traces and filesystem paths from client errors', () => {
    const unixErr = 'ENOENT: open /app/server/secret/config.json:12:3\n    at load (/app/server.ts:45:9)';
    assert.equal(sanitizeClientError(unixErr, 'Safe fallback.'), 'Safe fallback.');

    const winErr = 'Failed reading C:\\Users\\admin\\app\\secret.env';
    assert.equal(sanitizeClientError(winErr, 'Safe fallback.'), 'Safe fallback.');

    const clean = sanitizeClientError('Request timed out.', 'Safe fallback.');
    assert.equal(clean, 'Request timed out.');
  });

  it('applies iframe-safe security headers in dev and prod', () => {
    const devMw = createSecurityHeadersMiddleware({ isProd: false });
    const devRes = createMockRes();
    let devNext = false;
    devMw(createMockReq({ path: '/api/health' }), devRes.res, (() => {
      devNext = true;
    }) as NextFunction);

    assert.equal(devNext, true);
    assert.equal(devRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(devRes.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.equal(devRes.headers.get('x-frame-options'), undefined);
    assert.equal(devRes.headers.get('cache-control'), 'no-store, private');
    assert.equal(devRes.headers.get('content-security-policy'), undefined);

    const prodMw = createSecurityHeadersMiddleware({ isProd: true });
    const prodRes = createMockRes();
    prodMw(
      createMockReq({ path: '/', headers: { 'x-forwarded-proto': 'https' } }),
      prodRes.res,
      (() => {}) as NextFunction
    );
    assert.ok(prodRes.headers.get('content-security-policy')?.includes("default-src 'self'"));
    assert.ok(prodRes.headers.get('strict-transport-security')?.includes('max-age=31536000'));
    assert.equal(prodRes.headers.get('x-frame-options'), undefined);
    assert.equal(prodRes.headers.get('cache-control'), undefined);
  });
});

describe('createRateLimiter', () => {
  it('enforces limits, sets standard headers, returns localized 429, and resets after window', () => {
    let clock = 0;
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxRequests: 2,
      now: () => clock,
      keyPrefix: 'test',
    });

    const invoke = (body: Record<string, unknown> = {}, ip = '10.0.0.1') => {
      const m = createMockRes();
      let passed = false;
      limiter(createMockReq({ ip, body }), m.res, (() => {
        passed = true;
      }) as NextFunction);
      return { ...m, passed };
    };

    const r1 = invoke();
    assert.equal(r1.passed, true);
    assert.equal(r1.headers.get('ratelimit-remaining'), '1');

    const r2 = invoke();
    assert.equal(r2.passed, true);
    assert.equal(r2.headers.get('ratelimit-remaining'), '0');

    const r3 = invoke({ language: 'ar' });
    assert.equal(r3.passed, false);
    assert.equal(r3.getStatus(), 429);
    assert.equal(r3.headers.get('retry-after'), '60');
    assert.equal((r3.getJson() as { code: string }).code, 'RATE_LIMIT');
    assert.match((r3.getJson() as { message: string }).message, /تم إرسال/);

    clock = 60_001;
    const r4 = invoke();
    assert.equal(r4.passed, true);
    assert.equal(r4.headers.get('ratelimit-remaining'), '1');
  });

  it('bounds tracked client buckets and respects skip callback', () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      maxRequests: 5,
      maxTrackedClients: 10,
      skip: (req) => req.path === '/api/health',
    });

    for (let i = 0; i < 20; i += 1) {
      const m = createMockRes();
      limiter(createMockReq({ ip: `10.0.0.${i}` }), m.res, (() => {}) as NextFunction);
    }
    assert.equal(limiter.getTrackedCount(), 10);

    const skipped = createMockRes();
    let passed = false;
    limiter(createMockReq({ path: '/api/health', ip: '192.168.1.1' }), skipped.res, (() => {
      passed = true;
    }) as NextFunction);
    assert.equal(passed, true);
    assert.equal(limiter.getTrackedCount(), 10);
  });
});

describe('request validation and jsonParseErrorHandler', () => {
  it('validates chat requests and enforces safe defaults', () => {
    const emptyAr = validateChatRequest({ language: 'ar', messages: [] });
    assert.equal(emptyAr.ok, false);
    if (!emptyAr.ok) {
      assert.equal(emptyAr.status, 400);
      assert.equal(emptyAr.code, 'INVALID_INPUT');
      assert.match(emptyAr.message, /الرسالة/);
    }

    const ok = validateChatRequest({
      language: 'en',
      mode: 'unknown-mode',
      messages: [
        { role: 'system', content: 'ignored' },
        { role: 'user', content: '  hello orbit  ' },
      ],
      attachedFile: { name: 'notes.txt', content: 'sample', wordCount: 1 },
      workspaceFiles: [
        { name: 'NOTES.TXT', content: 'duplicate ignored' },
        { name: 'plan.md', content: 'roadmap', wordCount: -5 },
      ],
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.data.mode, 'general');
      assert.equal(ok.data.messages.length, 1);
      assert.equal(ok.data.lastUserPrompt, 'hello orbit');
      assert.equal(ok.data.workspaceFiles.length, 1);
      assert.equal(ok.data.workspaceFiles[0].name, 'plan.md');
      assert.equal(ok.data.workspaceFiles[0].wordCount, undefined);
    }
  });

  it('validates research requests and strips control characters', () => {
    const bad = validateResearchRequest({ language: 'en', query: '   \u0000\u0007   ' });
    assert.equal(bad.ok, false);
    if (!bad.ok) {
      assert.equal(bad.status, 400);
      assert.equal(bad.code, 'INVALID_INPUT');
    }

    const valid = validateResearchRequest({
      language: 'ar',
      query: 'AI\u0000 in education',
      scope: 'invalid',
      depth: 'deep',
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.query, 'AI in education');
      assert.equal(valid.data.scope, 'all');
      assert.equal(valid.data.depth, 'deep');
    }
  });

  it('validates focus plan requests and filters completed/invalid tasks', () => {
    const valid = validateFocusPlanRequest({
      language: 'en',
      tasks: [
        { title: 'Done task', completed: true, priority: 'high' },
        { title: '  Ship\nStage 2  ', priority: 'urgent', dueDate: '2026-12-30' },
        { title: '   ', priority: 'low' },
      ],
    });
    assert.equal(valid.ok, true);
    if (valid.ok) {
      assert.equal(valid.data.openTasks.length, 1);
      assert.equal(valid.data.openTasks[0].title, 'Ship Stage 2');
      assert.equal(valid.data.openTasks[0].priority, 'medium');
    }
  });

  it('handles malformed JSON and oversized payloads without leaking stack traces', () => {
    const badJson = createMockRes();
    const syntaxErr = Object.assign(new SyntaxError('Unexpected token'), { status: 400, type: 'entity.parse.failed' });
    jsonParseErrorHandler(syntaxErr, createMockReq(), badJson.res, (() => {}) as NextFunction);
    assert.equal(badJson.getStatus(), 400);
    assert.equal((badJson.getJson() as { code: string }).code, 'INVALID_JSON');

    const tooLarge = createMockRes();
    jsonParseErrorHandler({ type: 'entity.too.large', status: 413 }, createMockReq(), tooLarge.res, (() => {}) as NextFunction);
    assert.equal(tooLarge.getStatus(), 413);
    assert.equal((tooLarge.getJson() as { code: string }).code, 'PAYLOAD_TOO_LARGE');
  });
});
