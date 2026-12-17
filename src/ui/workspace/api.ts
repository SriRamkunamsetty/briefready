import type { Analysis } from '@/domain/analysis';
import { canonicalize } from '@/domain/normalize';
import { createShield, type Redaction } from '@/domain/redact';
import type { OpenField, ReplyResponse } from '@/domain/reply';
import { getCsrfToken } from '@/ui/auth/csrf';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** True for network failures and server errors, where a local fallback makes sense. */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    const csrf = await getCsrfToken();
    response = await fetch(path, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': csrf,
      },
      body: JSON.stringify(body),
      signal:
        signal === undefined
          ? AbortSignal.timeout(35_000)
          : AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
    });
  } catch {
    if (signal?.aborted) throw new ApiError('Cancelled.', 0, false);
    throw new ApiError('Could not reach the server.', 0, true);
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message =
      (data as { error?: { message?: string } } | null)?.error?.message ??
      'Something went wrong. Please try again.';
    throw new ApiError(message, response.status, response.status >= 500);
  }
  return data as T;
}

/** What actually left the browser, for the "what the AI received" disclosure. */
export interface SentCopy {
  /** The text sent. Equal to the user's text when the shield is off or found nothing. */
  text: string;
  found: Redaction[];
  /** Whether the privacy shield was on for this call. */
  shielded: boolean;
}

export async function analyzeRemote(
  text: string,
  signal: AbortSignal | undefined,
  shielded: boolean,
): Promise<{ analysis: Analysis; sent: SentCopy }> {
  const canonical = canonicalize(text);
  const shield = createShield();
  const masked = shielded
    ? shield.mask(canonical)
    : { original: canonical, masked: canonical, found: [], toOriginal: (offset: number) => offset };
  const data = await postJson<{ analysis: Analysis }>(
    '/api/analyze',
    { text: masked.masked },
    signal,
  );
  const analysis = shielded ? shield.restoreAnalysis(data.analysis, masked) : data.analysis;
  if (shielded && analysis.text !== canonical) {
    // Never show results whose highlights could point at the wrong characters.
    throw new ApiError('The server changed the text, so the result was discarded.', 502, true);
  }
  return { analysis, sent: { text: masked.masked, found: masked.found, shielded } };
}

export async function replyRemote(
  request: string,
  reply: string,
  openFields: OpenField[],
  shielded: boolean,
): Promise<{ response: ReplyResponse; sent: SentCopy }> {
  const shield = createShield();
  const maskedRequest = shielded ? shield.mask(request) : null;
  const maskedReply = shielded
    ? shield.mask(reply)
    : { original: reply, masked: reply, found: [], toOriginal: (offset: number) => offset };
  const data = await postJson<ReplyResponse>('/api/reply', {
    request: maskedRequest?.masked ?? request,
    reply: maskedReply.masked,
    openFields,
  });
  const response = shielded ? shield.restoreReply(data, maskedReply) : data;
  if (shielded && response.reply !== canonicalize(reply)) {
    throw new ApiError('The server changed the text, so the result was discarded.', 502, true);
  }
  return {
    response,
    sent: { text: maskedReply.masked, found: maskedReply.found, shielded },
  };
}
