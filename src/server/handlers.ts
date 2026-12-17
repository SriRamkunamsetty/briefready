import { z } from 'zod';
import { analyzeRequestSchema, loginRequestSchema, replyRequestSchema } from '@/domain/schema';
import {
  createSessionToken,
  generateCsrfToken,
  isHttpsRequest,
  parseCookieHeader,
  readCookieFromRequest,
  serializeCsrfCookie,
  serializeSessionCookie,
  verifyCsrfToken,
  verifyPassword,
  verifySessionToken,
  SESSION_TTL_SECONDS,
  type AuthConfig,
  type RevocationStore,
  type Session,
} from './auth';
import { runAnalysis, runReply } from './orchestrate';
import { clientKey, type RateLimiter } from './limits';
import type { ModelClient } from './gemini';
import type { Diagnostics } from './diagnostics';

export interface Deps {
  client: ModelClient | null;
  limiter: RateLimiter;
  diagnostics: Diagnostics;
  auth: AuthConfig;
  revoked: RevocationStore;
}

/** Largest body we read: 8,000 characters can be 4 bytes each in UTF-8, plus JSON overhead. */
const MAX_BODY_BYTES = 40_000;

const SECURITY_HEADERS = { 'cache-control': 'no-store' } as const;

function fail(status: number, code: string, message: string, extra: HeadersInit = {}): Response {
  return Response.json(
    { error: { code, message } },
    { status, headers: { ...SECURITY_HEADERS, ...extra } },
  );
}

function checkRateLimit(request: Request, deps: Deps): Response | null {
  const limit = deps.limiter.check(clientKey(request.headers));
  if (!limit.allowed) {
    return fail(429, 'rate_limited', 'Too many requests. Please wait a moment and try again.', {
      'retry-after': String(limit.retryAfterSeconds),
    });
  }
  return null;
}

function checkCsrfAndOrigin(request: Request): Response | null {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return fail(403, 'forbidden', 'Cross-site requests are not allowed.');
  }
  if (!verifyCsrfToken(request)) {
    return fail(
      403,
      'invalid_csrf',
      'Your security token expired. Refresh the page and try again.',
    );
  }
  return null;
}

export function sessionFromRequest(request: Request, deps: Deps): Session | null {
  const cookies = parseCookieHeader(request.headers.get('cookie'));
  const token = readCookieFromRequest(cookies, ['__Host-briefready_session', 'briefready_session']);
  return verifySessionToken(token, deps.auth.sessionSecret, deps.revoked.map());
}

/** Common checks for JSON POST endpoints. Returns a Response to send, or the parsed JSON body. */
async function readBody(
  request: Request,
  deps: Deps,
  options: { requireAuth?: boolean; requireCsrf?: boolean } = {},
): Promise<{ response: Response } | { body: unknown; session: Session | null }> {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return { response: fail(403, 'forbidden', 'Cross-site requests are not allowed.') };
  }
  const type = request.headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith('application/json')) {
    return { response: fail(415, 'unsupported_media_type', 'Send the request as JSON.') };
  }
  const limited = checkRateLimit(request, deps);
  if (limited) return { response: limited };

  if (options.requireCsrf !== false) {
    const csrfError = checkCsrfAndOrigin(request);
    if (csrfError) return { response: csrfError };
  }

  let session: Session | null = null;
  if (options.requireAuth) {
    session = sessionFromRequest(request, deps);
    if (!session) {
      return { response: fail(401, 'unauthorized', 'Sign in to use the workspace.') };
    }
  }

  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > MAX_BODY_BYTES) {
    return { response: fail(413, 'too_large', 'That request is too large.') };
  }
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
    return { response: fail(413, 'too_large', 'That request is too large.') };
  }
  try {
    return { body: JSON.parse(raw) as unknown, session };
  } catch {
    return { response: fail(400, 'invalid_json', 'The request body is not valid JSON.') };
  }
}

function invalid(error: z.ZodError): Response {
  const first = error.issues[0];
  const where = first?.path.join('.') || 'request';
  return fail(400, 'invalid_request', `Check the ${where} field and try again.`);
}

export async function handleAnalyze(request: Request, deps: Deps): Promise<Response> {
  const read = await readBody(request, deps, { requireAuth: true, requireCsrf: true });
  if ('response' in read) return read.response;
  const parsed = analyzeRequestSchema.safeParse(read.body);
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.text.trim() === '') {
    return fail(400, 'invalid_request', 'Paste a project request first.');
  }
  const analysis = await runAnalysis(parsed.data.text, deps.client);
  return Response.json({ analysis }, { headers: SECURITY_HEADERS });
}

export async function handleReply(request: Request, deps: Deps): Promise<Response> {
  const read = await readBody(request, deps, { requireAuth: true, requireCsrf: true });
  if ('response' in read) return read.response;
  const parsed = replyRequestSchema.safeParse(read.body);
  if (!parsed.success) return invalid(parsed.error);
  const { request: original, reply, openFields } = parsed.data;
  if (reply.trim() === '') return fail(400, 'invalid_request', 'Paste the client reply first.');
  const result = await runReply(original, reply, openFields, deps.client);
  return Response.json(result, { headers: SECURITY_HEADERS });
}

/** Issues a double-submit CSRF token cookie and returns the token for POST requests. */
export function handleCsrf(request: Request, deps: Deps): Response {
  const limited = checkRateLimit(request, deps);
  if (limited) return limited;
  const token = generateCsrfToken();
  const https = isHttpsRequest(request);
  const headers = new Headers(SECURITY_HEADERS);
  headers.append('set-cookie', serializeCsrfCookie(token, https));
  return Response.json({ csrfToken: token }, { headers });
}

/** Current session metadata (masked email only; never returns secrets or raw tokens). */
export function handleSession(request: Request, deps: Deps): Response {
  const limited = checkRateLimit(request, deps);
  if (limited) return limited;
  const session = sessionFromRequest(request, deps);
  return Response.json(
    {
      authenticated: session !== null,
      user: session ? { maskedEmail: session.maskedEmail, role: session.role } : null,
      demoAvailable:
        deps.auth.sessionSecret !== null &&
        deps.auth.demoEmail !== null &&
        deps.auth.demoLoginEnabled,
    },
    { headers: SECURITY_HEADERS },
  );
}

function issueSessionResponse(request: Request, email: string, secret: string): Response {
  const { token, session } = createSessionToken(email, secret);
  const https = isHttpsRequest(request);
  const headers = new Headers(SECURITY_HEADERS);
  headers.append('set-cookie', serializeSessionCookie(token, https, SESSION_TTL_SECONDS));
  return Response.json(
    { user: { maskedEmail: session.maskedEmail, role: session.role } },
    { headers },
  );
}

export async function handleLogin(request: Request, deps: Deps): Promise<Response> {
  const read = await readBody(request, deps, { requireAuth: false, requireCsrf: true });
  if ('response' in read) return read.response;
  const parsed = loginRequestSchema.safeParse(read.body);
  if (!parsed.success) {
    return fail(400, 'invalid_request', 'Enter a valid email and password.');
  }
  const { sessionSecret, demoEmail, demoPasswordHash } = deps.auth;
  if (!sessionSecret || !demoEmail || !demoPasswordHash) {
    return fail(503, 'auth_not_configured', 'Demo authentication is not configured on the server.');
  }
  const submittedEmail = parsed.data.email.trim().toLowerCase();
  const emailOk = submittedEmail === demoEmail;
  // Always run scrypt verification even on unknown email to avoid timing side-channels.
  const passwordOk = verifyPassword(parsed.data.password, demoPasswordHash);
  if (!emailOk || !passwordOk) {
    return fail(401, 'invalid_credentials', 'Invalid email or password.');
  }
  return issueSessionResponse(request, demoEmail, sessionSecret);
}

export async function handleDemoLogin(request: Request, deps: Deps): Promise<Response> {
  const limited = checkRateLimit(request, deps);
  if (limited) return limited;
  const csrfError = checkCsrfAndOrigin(request);
  if (csrfError) return csrfError;
  const { sessionSecret, demoEmail, demoLoginEnabled } = deps.auth;
  if (!sessionSecret || !demoEmail || !demoLoginEnabled) {
    return fail(403, 'demo_disabled', 'One-click demo sign-in is disabled on this server.');
  }
  return issueSessionResponse(request, demoEmail, sessionSecret);
}

export function handleLogout(request: Request, deps: Deps): Response {
  const limited = checkRateLimit(request, deps);
  if (limited) return limited;
  const csrfError = checkCsrfAndOrigin(request);
  if (csrfError) return csrfError;
  const session = sessionFromRequest(request, deps);
  if (session) {
    deps.revoked.revoke(session.sid, session.exp);
  }
  const https = isHttpsRequest(request);
  const headers = new Headers(SECURITY_HEADERS);
  headers.append('set-cookie', serializeSessionCookie('', https, 0));
  return Response.json({ ok: true }, { headers });
}

/** Liveness and AI configuration for monitors and for debugging a deployment. No secrets, no text. */
export function handleHealth(request: Request, deps: Deps): Response {
  const limited = checkRateLimit(request, deps);
  if (limited) return limited;
  return Response.json(deps.diagnostics.snapshot(), { headers: SECURITY_HEADERS });
}
