import { describe, expect, it } from 'vitest';
import { EXAMPLE_MODEL_OUTPUT, EXAMPLE_REQUEST } from '@/domain/fixtures';
import { MAX_REPLY_CHARS, MAX_REQUEST_CHARS } from '@/domain/schema';
import { createRevocationStore, createSessionToken, generateCsrfToken, hashPassword } from './auth';
import {
  handleAnalyze,
  handleCsrf,
  handleDemoLogin,
  handleHealth,
  handleLogin,
  handleLogout,
  handleReply,
  handleSession,
  type Deps,
} from './handlers';
import { createDiagnostics } from './diagnostics';
import { clientKey, createRateLimiter } from './limits';
import { loadConfig } from './config';

const TEST_SECRET = 'test-session-secret-0123456789abcdef0123456789abcdef';
const TEST_EMAIL = 'demo@example.com';
const TEST_PASSWORD = 'demo-test-password-123';
const TEST_HASH = hashPassword(TEST_PASSWORD);
const TEST_CSRF = generateCsrfToken();

function deps(overrides: Partial<Deps> = {}): Deps {
  return {
    client: { generateJson: async () => JSON.stringify(EXAMPLE_MODEL_OUTPUT) },
    limiter: createRateLimiter(100),
    diagnostics: createDiagnostics({ model: 'test-model', configured: true, log: () => undefined }),
    auth: {
      sessionSecret: TEST_SECRET,
      demoEmail: TEST_EMAIL,
      demoPasswordHash: TEST_HASH,
      demoLoginEnabled: true,
    },
    revoked: createRevocationStore(),
    ...overrides,
  };
}

function authCookieHeader(secret = TEST_SECRET, csrf = TEST_CSRF): Record<string, string> {
  const { token } = createSessionToken(TEST_EMAIL, secret);
  return {
    cookie: `briefready_session=${encodeURIComponent(token)}; briefready_csrf=${encodeURIComponent(csrf)}`,
    'x-csrf-token': csrf,
  };
}

function post(body: unknown, headers: Record<string, string> = {}, withAuth = true): Request {
  const authHeaders = withAuth ? authCookieHeader() : {};
  return new Request('http://localhost/api/analyze', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...authHeaders, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/analyze', () => {
  it('returns the analysis and forbids caching', async () => {
    const response = await handleAnalyze(post({ text: EXAMPLE_REQUEST }), deps());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { analysis } = await response.json();
    expect(analysis.mode).toBe('ai');
    expect(analysis.counts.confirmed).toBe(1);
  });

  it('still works with no AI configured', async () => {
    const response = await handleAnalyze(post({ text: EXAMPLE_REQUEST }), deps({ client: null }));
    expect((await response.json()).analysis.mode).toBe('rules-only');
  });

  it('rejects unauthenticated or missing-CSRF requests', async () => {
    const noAuth = await handleAnalyze(
      post(
        { text: EXAMPLE_REQUEST },
        { cookie: `briefready_csrf=${TEST_CSRF}`, 'x-csrf-token': TEST_CSRF },
        false,
      ),
      deps(),
    );
    expect(noAuth.status).toBe(401);

    const noCsrf = await handleAnalyze(
      post({ text: EXAMPLE_REQUEST }, { 'x-csrf-token': '' }),
      deps(),
    );
    expect(noCsrf.status).toBe(403);
  });

  it.each([
    [
      'wrong content type',
      () => post('x', { 'content-type': 'text/plain' }),
      415,
      'unsupported_media_type',
    ],
    [
      'cross-site request',
      () => post({ text: 'a' }, { 'sec-fetch-site': 'cross-site' }),
      403,
      'forbidden',
    ],
    ['invalid JSON', () => post('{nope'), 400, 'invalid_json'],
    ['missing text', () => post({}), 400, 'invalid_request'],
    ['blank text', () => post({ text: '   ' }), 400, 'invalid_request'],
    [
      'text too long',
      () => post({ text: 'a'.repeat(MAX_REQUEST_CHARS + 1) }),
      400,
      'invalid_request',
    ],
    ['body too large', () => post({ text: 'a', pad: 'x'.repeat(50_000) }), 413, 'too_large'],
  ])('rejects %s', async (_name, make, status, code) => {
    const response = await handleAnalyze(make(), deps());
    expect(response.status).toBe(status);
    expect((await response.json()).error.code).toBe(code);
  });

  it('accepts exactly the maximum length', async () => {
    const response = await handleAnalyze(
      post({ text: 'a'.repeat(MAX_REQUEST_CHARS) }),
      deps({ client: null }),
    );
    expect(response.status).toBe(200);
  });

  it('rate limits per client with a Retry-After header', async () => {
    const limited = deps({ limiter: createRateLimiter(2) });
    const headers = { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' };
    for (let i = 0; i < 2; i += 1) {
      expect((await handleAnalyze(post({ text: 'a website' }, headers), limited)).status).toBe(200);
    }
    const blocked = await handleAnalyze(post({ text: 'a website' }, headers), limited);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    const other = await handleAnalyze(
      post({ text: 'a website' }, { 'x-forwarded-for': '198.51.100.1' }),
      limited,
    );
    expect(other.status).toBe(200);
  });

  it('never echoes the submitted text in an error', async () => {
    const secret = 'my-private-project-name';
    const response = await handleAnalyze(post({ text: secret, extra: 'x'.repeat(50_000) }), deps());
    expect(JSON.stringify(await response.json())).not.toContain(secret);
  });
});

describe('POST /api/reply', () => {
  const body = {
    request: EXAMPLE_REQUEST,
    reply: 'We need it by 20 December.',
    openFields: [{ id: 'deadline', label: 'Deadline' }],
  };
  const answer = JSON.stringify({
    proposals: [{ fieldId: 'deadline', sourceQuote: 'by 20 December', value: 'By 20 December' }],
  });

  it('returns verified proposals', async () => {
    const response = await handleReply(
      post(body),
      deps({ client: { generateJson: async () => answer } }),
    );
    const result = await response.json();
    expect(response.status).toBe(200);
    expect(result.proposals[0]).toMatchObject({ fieldId: 'deadline', quote: 'by 20 December' });
  });

  it('requires authentication', async () => {
    const unauthed = await handleReply(
      post(body, { cookie: `briefready_csrf=${TEST_CSRF}`, 'x-csrf-token': TEST_CSRF }, false),
      deps(),
    );
    expect(unauthed.status).toBe(401);
  });

  it.each([
    ['unknown field id', { ...body, openFields: [{ id: 'colour', label: 'Colour' }] }],
    ['missing reply', { request: EXAMPLE_REQUEST, openFields: [] }],
    ['reply too long', { ...body, reply: 'a'.repeat(MAX_REPLY_CHARS + 1) }],
  ])('rejects %s', async (_name, payload) => {
    const response = await handleReply(post(payload), deps());
    expect(response.status).toBe(400);
  });

  it('rejects a blank reply', async () => {
    expect((await handleReply(post({ ...body, reply: '  ' }), deps())).status).toBe(400);
  });
});

describe('auth endpoints', () => {
  const csrfHeaders = {
    cookie: `briefready_csrf=${TEST_CSRF}`,
    'x-csrf-token': TEST_CSRF,
  };

  it('issues CSRF tokens and reports session state', async () => {
    const csrfRes = handleCsrf(new Request('http://localhost/api/auth/csrf'), deps());
    expect(csrfRes.status).toBe(200);
    expect(csrfRes.headers.get('set-cookie')).toContain('briefready_csrf=');

    const anonRes = handleSession(new Request('http://localhost/api/auth/session'), deps());
    expect(await anonRes.json()).toEqual({
      authenticated: false,
      user: null,
      demoAvailable: true,
    });
  });

  it('authenticates valid credentials, supports 1-click demo login, and revokes on logout', async () => {
    const d = deps();
    const bad = await handleLogin(
      post({ email: TEST_EMAIL, password: 'wrong' }, csrfHeaders, false),
      d,
    );
    expect(bad.status).toBe(401);

    const ok = await handleLogin(
      post({ email: TEST_EMAIL, password: TEST_PASSWORD }, csrfHeaders, false),
      d,
    );
    expect(ok.status).toBe(200);
    const setCookie = ok.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('briefready_session=');
    expect(setCookie).toContain('HttpOnly');
    const sessionCookie = setCookie.split(';')[0];

    const demoOk = await handleDemoLogin(
      new Request('http://localhost/api/auth/demo', { method: 'POST', headers: csrfHeaders }),
      d,
    );
    expect(demoOk.status).toBe(200);

    const sessionRes = handleSession(
      new Request('http://localhost/api/auth/session', { headers: { cookie: sessionCookie } }),
      d,
    );
    expect(await sessionRes.json()).toMatchObject({
      authenticated: true,
      user: { maskedEmail: 'de***@example.com' },
    });

    const logoutRes = handleLogout(
      new Request('http://localhost/api/auth/logout', {
        method: 'POST',
        headers: {
          cookie: `${sessionCookie}; briefready_csrf=${TEST_CSRF}`,
          'x-csrf-token': TEST_CSRF,
        },
      }),
      d,
    );
    expect(logoutRes.status).toBe(200);

    // Revoked session cookie can no longer call /api/analyze.
    const afterLogout = await handleAnalyze(
      post(
        { text: EXAMPLE_REQUEST },
        { cookie: `${sessionCookie}; briefready_csrf=${TEST_CSRF}`, 'x-csrf-token': TEST_CSRF },
        false,
      ),
      d,
    );
    expect(afterLogout.status).toBe(401);
  });

  it('rejects demo login when disabled', async () => {
    const res = await handleDemoLogin(
      new Request('http://localhost/api/auth/demo', { method: 'POST', headers: csrfHeaders }),
      deps({
        auth: {
          sessionSecret: TEST_SECRET,
          demoEmail: TEST_EMAIL,
          demoPasswordHash: TEST_HASH,
          demoLoginEnabled: false,
        },
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe('rate limiter and config', () => {
  it('resets after the window', () => {
    let time = 0;
    const limiter = createRateLimiter(1, 1000, () => time);
    expect(limiter.check('a').allowed).toBe(true);
    expect(limiter.check('a')).toEqual({ allowed: false, retryAfterSeconds: 1 });
    time = 1001;
    expect(limiter.check('a').allowed).toBe(true);
  });

  it('bounds its memory', () => {
    let time = 0;
    const limiter = createRateLimiter(1, 1000, () => time);
    for (let i = 0; i < 5100; i += 1) limiter.check(`k${i}`);
    time = 2000;
    expect(limiter.check('fresh').allowed).toBe(true);
  });

  it('derives the client key from proxy headers', () => {
    expect(clientKey(new Headers({ 'x-forwarded-for': '1.2.3.4, 5.6.7.8' }))).toBe('1.2.3.4');
    expect(clientKey(new Headers({ 'x-real-ip': '9.9.9.9' }))).toBe('9.9.9.9');
    expect(clientKey(new Headers())).toBe('unknown');
  });

  it('reads optional thinking controls', () => {
    expect(loadConfig({}).thinking).toBeNull();
    expect(loadConfig({ GEMINI_THINKING_LEVEL: 'Low' }).thinking).toEqual({ thinkingLevel: 'low' });
    expect(loadConfig({ GEMINI_THINKING_BUDGET: '0' }).thinking).toEqual({ thinkingBudget: 0 });
    expect(
      loadConfig({ GEMINI_THINKING_LEVEL: 'bogus', GEMINI_THINKING_BUDGET: '-1' }).thinking,
    ).toBeNull();
  });

  it('loads configuration with safe defaults', () => {
    expect(loadConfig({})).toMatchObject({
      apiKey: null,
      model: 'gemini-3.1-flash-lite',
      schemaStyle: 'auto',
      rateLimitPerMinute: 20,
      timeoutMs: 20000,
    });
    expect(
      loadConfig({
        GEMINI_API_KEY: ' k ',
        GEMINI_MODEL: 'm',
        GEMINI_API_BASE: 'http://x/v1/',
        GEMINI_SCHEMA_STYLE: 'legacy',
        RATE_LIMIT_PER_MINUTE: '-5',
        GEMINI_TIMEOUT_MS: 'abc',
      }),
    ).toMatchObject({
      apiKey: 'k',
      model: 'm',
      apiBase: 'http://x/v1',
      schemaStyle: 'legacy',
      rateLimitPerMinute: 20,
      timeoutMs: 20000,
    });
    expect(loadConfig({ GEMINI_API_KEY: '   ' }).apiKey).toBeNull();
  });
});

describe('GET /api/health', () => {
  const get = () => new Request('http://localhost/api/health');

  it('reports configuration without secrets and forbids caching', async () => {
    const response = handleHealth(get(), deps());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      status: 'ok',
      ai: { configured: true, model: 'test-model', lastCall: null, lastFailure: null },
    });
  });

  it('is rate limited', async () => {
    const limited = deps({ limiter: createRateLimiter(1) });
    expect(handleHealth(get(), limited).status).toBe(200);
    expect(handleHealth(get(), limited).status).toBe(429);
  });
});
