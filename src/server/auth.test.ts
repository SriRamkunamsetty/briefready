import { describe, expect, it, vi } from 'vitest';
import {
  createRevocationStore,
  createSessionToken,
  generateCsrfToken,
  hashPassword,
  loadAuthConfig,
  parseCookieHeader,
  serializeCsrfCookie,
  serializeSessionCookie,
  verifyCsrfToken,
  verifyPassword,
  verifySessionToken,
} from './auth';

describe('password hashing', () => {
  it('verifies a matching password against its salted scrypt hash', () => {
    const hash = hashPassword('correct-horse-battery-staple');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(verifyPassword('correct-horse-battery-staple', hash)).toBe(true);
    expect(verifyPassword('wrong-password', hash)).toBe(false);
    expect(verifyPassword('anything', 'bad-format')).toBe(false);
  });
});

describe('session tokens and revocation', () => {
  const secret = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  it('creates and verifies signed sessions with masked email', () => {
    const revoked = createRevocationStore(() => 1000);
    const { token, session } = createSessionToken('user@example.com', secret, 1000);
    expect(session.maskedEmail).toBe('us***@example.com');
    const verified = verifySessionToken(token, secret, revoked.map(), 1005);
    expect(verified).toMatchObject({ email: 'user@example.com', sid: session.sid });
  });

  it('rejects tampered, expired, or revoked tokens', () => {
    const revoked = createRevocationStore(() => 1000);
    const { token, session } = createSessionToken('user@example.com', secret, 1000);
    expect(verifySessionToken(`${token}x`, secret, revoked.map(), 1005)).toBeNull();
    expect(verifySessionToken(token, secret, revoked.map(), session.exp + 1)).toBeNull();
    expect(verifySessionToken(token, null, revoked.map(), 1005)).toBeNull();

    revoked.revoke(session.sid, session.exp);
    expect(verifySessionToken(token, secret, revoked.map(), 1005)).toBeNull();
  });

  it('bounds revocation store memory', () => {
    let now = 1000;
    const store = createRevocationStore(() => now);
    for (let i = 0; i < 5005; i += 1) {
      store.revoke(`sid-${i}`, 1100);
    }
    now = 1200;
    store.revoke('sid-fresh', 2000);
    expect(store.map().has('sid-fresh')).toBe(true);
  });
});

describe('cookies and CSRF', () => {
  it('parses cookies and verifies double-submit CSRF tokens', () => {
    const csrf = generateCsrfToken();
    const request = new Request('https://example.com/api/analyze', {
      method: 'POST',
      headers: {
        cookie: `__Host-briefready_csrf=${encodeURIComponent(csrf)}; other=1`,
        'x-csrf-token': csrf,
      },
    });
    expect(verifyCsrfToken(request)).toBe(true);
    expect(
      verifyCsrfToken(
        new Request('https://example.com/api/analyze', {
          method: 'POST',
          headers: { cookie: `__Host-briefready_csrf=${csrf}`, 'x-csrf-token': 'wrong' },
        }),
      ),
    ).toBe(false);
    expect(parseCookieHeader('a=1; b=hello%20world')).toEqual({ a: '1', b: 'hello world' });
  });

  it('hardens cookies with __Host- and Secure on HTTPS', () => {
    const cookie = serializeSessionCookie('tok', true, 3600);
    expect(cookie).toContain('__Host-briefready_session=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).not.toContain('Domain=');
    expect(serializeCsrfCookie('c', false)).toContain('briefready_csrf=');
    expect(serializeCsrfCookie('c', false)).not.toContain('Secure');
  });
});

describe('loadAuthConfig', () => {
  it('fails closed in production when AUTH_SESSION_SECRET is missing', () => {
    const cfg = loadAuthConfig({ NODE_ENV: 'production' });
    expect(cfg.sessionSecret).toBeNull();
  });

  it('generates an ephemeral secret with a warning outside production', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const cfg = loadAuthConfig({ NODE_ENV: 'test', DEMO_LOGIN_ENABLED: 'true' });
    expect(cfg.sessionSecret).toBeTruthy();
    expect(cfg.demoLoginEnabled).toBe(true);
    warn.mockRestore();
  });
});
