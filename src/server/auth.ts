import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { maskEmail } from '@/domain/redact';

export const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours; no infinite sessions.

export interface AuthConfig {
  sessionSecret: string | null;
  demoEmail: string | null;
  /** Format: "scrypt$<saltHex>$<hashHex>". Never stored in plaintext. */
  demoPasswordHash: string | null;
  demoLoginEnabled: boolean;
}

export interface Session {
  sid: string;
  email: string;
  maskedEmail: string;
  role: 'demo';
  iat: number;
  exp: number;
}

let ephemeralSecret: string | null = null;

function devFallbackSecret(): string {
  if (ephemeralSecret === null) {
    console.warn(
      'AUTH_SESSION_SECRET is not set; generating an ephemeral session secret (instance-isolated).',
    );
    ephemeralSecret = randomBytes(32).toString('hex');
  }
  return ephemeralSecret;
}

export function loadAuthConfig(env: Record<string, string | undefined> = process.env): AuthConfig {
  const rawSecret = env.AUTH_SESSION_SECRET?.trim() || null;
  const sessionSecret = rawSecret ?? (env.NODE_ENV === 'production' ? null : devFallbackSecret());
  const demoEmail = env.DEMO_AUTH_EMAIL?.trim().toLowerCase() || null;
  const demoPasswordHash = env.DEMO_AUTH_PASSWORD_HASH?.trim() || null;
  const demoFlag = env.DEMO_LOGIN_ENABLED?.trim().toLowerCase();
  const demoLoginEnabled = demoFlag === 'true' || demoFlag === '1';
  return { sessionSecret, demoEmail, demoPasswordHash, demoLoginEnabled };
}

/** Hashes a password with scrypt and a unique 16-byte salt. */
export function hashPassword(password: string, saltHex = randomBytes(16).toString('hex')): string {
  const derived = scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
  return `scrypt$${saltHex}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!/^[0-9a-f]{16,}$/iu.test(saltHex) || !/^[0-9a-f]{64,}$/iu.test(hashHex)) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function createSessionToken(
  email: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): { token: string; session: Session } {
  const session: Session = {
    sid: randomBytes(16).toString('hex'),
    email,
    maskedEmail: maskEmail(email),
    role: 'demo',
    iat: nowSeconds,
    exp: nowSeconds + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return { token: `v1.${payloadB64}.${sig}`, session };
}

export function verifySessionToken(
  token: string | undefined,
  secret: string | null,
  revokedSids: ReadonlyMap<string, number>,
  nowSeconds = Math.floor(Date.now() / 1000),
): Session | null {
  if (!token || !secret) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const [, payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return null;

  const expectedSig = signPayload(payloadB64, secret);
  const actualBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  const candidate = parsed as Partial<Session> | null;
  if (
    !candidate ||
    typeof candidate.sid !== 'string' ||
    typeof candidate.email !== 'string' ||
    typeof candidate.maskedEmail !== 'string' ||
    candidate.role !== 'demo' ||
    typeof candidate.exp !== 'number' ||
    candidate.exp <= nowSeconds
  ) {
    return null;
  }
  if (revokedSids.has(candidate.sid)) return null;
  return candidate as Session;
}

export function parseCookieHeader(header: string | null): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (name) {
      try {
        cookies[name] = decodeURIComponent(value);
      } catch {
        cookies[name] = value;
      }
    }
  }
  return cookies;
}

export function isHttpsRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (proto) return proto === 'https';
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return process.env.NODE_ENV === 'production';
  }
}

export function sessionCookieName(https: boolean): string {
  return https ? '__Host-briefready_session' : 'briefready_session';
}

export function csrfCookieName(https: boolean): string {
  return https ? '__Host-briefready_csrf' : 'briefready_csrf';
}

export function readCookieFromRequest(
  cookies: Record<string, string>,
  names: string[],
): string | undefined {
  for (const name of names) {
    if (cookies[name]) return cookies[name];
  }
  return undefined;
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

export function verifyCsrfToken(request: Request): boolean {
  const header = request.headers.get('x-csrf-token')?.trim();
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const cookie = readCookieFromRequest(cookies, ['__Host-briefready_csrf', 'briefready_csrf']);
  if (!header || !cookie) return false;
  const a = Buffer.from(header, 'utf8');
  const b = Buffer.from(cookie, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function serializeSessionCookie(
  token: string,
  https: boolean,
  maxAgeSeconds: number,
): string {
  const name = sessionCookieName(https);
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (https) parts.push('Secure');
  return parts.join('; ');
}

export function serializeCsrfCookie(token: string, https: boolean): string {
  const name = csrfCookieName(https);
  const parts = [
    `${name}=${encodeURIComponent(token)}`,
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (https) parts.push('Secure');
  return parts.join('; ');
}

/**
 * TODO(security): Replace in-memory revocation map with a shared store (e.g. Redis/KV)
 * for immediate cross-instance session revocation on serverless deployments.
 * TODO(security): Consider OAuth 2.0 / OIDC and MFA for non-demo production accounts.
 */
export interface RevocationStore {
  revoke(sid: string, expSeconds: number): void;
  map(): ReadonlyMap<string, number>;
}

const MAX_REVOKED = 5000;

export function createRevocationStore(
  nowSeconds: () => number = () => Math.floor(Date.now() / 1000),
): RevocationStore {
  const entries = new Map<string, number>();
  return {
    revoke(sid, expSeconds) {
      const now = nowSeconds();
      if (entries.size >= MAX_REVOKED) {
        for (const [key, exp] of entries) {
          if (exp <= now) entries.delete(key);
        }
        if (entries.size >= MAX_REVOKED) entries.clear();
      }
      entries.set(sid, expSeconds);
    },
    map: () => entries,
  };
}
