import { z } from 'zod';
import { analyzeRequestSchema, replyRequestSchema } from '@/domain/schema';
import { runAnalysis, runReply } from './orchestrate';
import { clientKey, type RateLimiter } from './limits';
import type { ModelClient } from './gemini';
import type { Diagnostics } from './diagnostics';

export interface Deps {
  client: ModelClient | null;
  limiter: RateLimiter;
  diagnostics: Diagnostics;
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

/** Common checks for both endpoints. Returns a Response to send, or the parsed JSON body. */
async function readBody(
  request: Request,
  deps: Deps,
): Promise<{ response: Response } | { body: unknown }> {
  if (request.headers.get('sec-fetch-site') === 'cross-site') {
    return { response: fail(403, 'forbidden', 'Cross-site requests are not allowed.') };
  }
  const type = request.headers.get('content-type') ?? '';
  if (!type.toLowerCase().startsWith('application/json')) {
    return { response: fail(415, 'unsupported_media_type', 'Send the request as JSON.') };
  }
  const limit = deps.limiter.check(clientKey(request.headers));
  if (!limit.allowed) {
    return {
      response: fail(
        429,
        'rate_limited',
        'Too many requests. Please wait a moment and try again.',
        {
          'retry-after': String(limit.retryAfterSeconds),
        },
      ),
    };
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
    return { body: JSON.parse(raw) as unknown };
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
  const read = await readBody(request, deps);
  if ('response' in read) return read.response;
  const parsed = analyzeRequestSchema.safeParse(read.body);
  if (!parsed.success) return invalid(parsed.error);
  if (parsed.data.text.trim() === '')
    return fail(400, 'invalid_request', 'Paste a project request first.');
  const analysis = await runAnalysis(parsed.data.text, deps.client);
  return Response.json({ analysis }, { headers: SECURITY_HEADERS });
}

export async function handleReply(request: Request, deps: Deps): Promise<Response> {
  const read = await readBody(request, deps);
  if ('response' in read) return read.response;
  const parsed = replyRequestSchema.safeParse(read.body);
  if (!parsed.success) return invalid(parsed.error);
  const { request: original, reply, openFields } = parsed.data;
  if (reply.trim() === '') return fail(400, 'invalid_request', 'Paste the client reply first.');
  const result = await runReply(original, reply, openFields, deps.client);
  return Response.json(result, { headers: SECURITY_HEADERS });
}

/** Liveness and AI configuration for monitors and for debugging a deployment. No secrets, no text. */
export function handleHealth(request: Request, deps: Deps): Response {
  const limit = deps.limiter.check(clientKey(request.headers));
  if (!limit.allowed) {
    return fail(429, 'rate_limited', 'Too many requests. Please wait a moment and try again.', {
      'retry-after': String(limit.retryAfterSeconds),
    });
  }
  return Response.json(deps.diagnostics.snapshot(), { headers: SECURITY_HEADERS });
}
