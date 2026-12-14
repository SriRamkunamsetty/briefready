import type { Analysis } from '@/domain/analysis';
import type { OpenField, ReplyResponse } from '@/domain/reply';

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
    response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(35_000),
    });
  } catch {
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

export async function analyzeRemote(text: string): Promise<Analysis> {
  const data = await postJson<{ analysis: Analysis }>('/api/analyze', { text });
  return data.analysis;
}

export function replyRemote(
  request: string,
  reply: string,
  openFields: OpenField[],
): Promise<ReplyResponse> {
  return postJson<ReplyResponse>('/api/reply', { request, reply, openFields });
}
