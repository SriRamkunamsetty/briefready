import { ModelError, type ModelClient, type ModelErrorKind } from './gemini';

/** One failed model call, reduced to facts that are safe to log and to show. */
export interface FailureRecord {
  kind: ModelErrorKind | 'unexpected';
  httpStatus: number | null;
  googleStatus: string | null;
  unknownField: string | null;
  model: string;
  durationMs: number;
  /** ISO time. */
  at: string;
}

export interface HealthSnapshot {
  status: 'ok';
  ai: {
    configured: boolean;
    model: string;
    /** Outcome of the most recent call handled by this server instance, if any. */
    lastCall: 'ok' | 'failed' | null;
    lastFailure: FailureRecord | null;
  };
}

export interface Diagnostics {
  /** Wraps a model client so every call is timed and its outcome recorded. */
  wrap(client: ModelClient): ModelClient;
  snapshot(): HealthSnapshot;
}

/**
 * Records why model calls fail, without ever touching the request text, the reply or the key.
 * Each failure is written as one JSON line, which Vercel keeps as a runtime log, and the latest
 * one is exposed by GET /api/health. State is per server instance (best effort on serverless).
 */
export function createDiagnostics(options: {
  model: string;
  configured: boolean;
  log?: (line: string) => void;
  now?: () => number;
}): Diagnostics {
  const { model, configured } = options;
  const log = options.log ?? ((line: string) => console.error(line));
  const now = options.now ?? Date.now;
  let lastCall: 'ok' | 'failed' | null = null;
  let lastFailure: FailureRecord | null = null;

  function record(error: unknown, durationMs: number): void {
    const modelError = error instanceof ModelError ? error : null;
    lastCall = 'failed';
    lastFailure = {
      kind: modelError?.kind ?? 'unexpected',
      httpStatus: modelError?.status ?? null,
      googleStatus: modelError?.detail.googleStatus ?? null,
      unknownField: modelError?.detail.unknownField ?? null,
      model,
      durationMs,
      at: new Date(now()).toISOString(),
    };
    log(JSON.stringify({ event: 'model_call_failed', ...lastFailure }));
  }

  return {
    wrap(client) {
      return {
        async generateJson(args) {
          const started = now();
          try {
            const result = await client.generateJson(args);
            lastCall = 'ok';
            return result;
          } catch (error) {
            record(error, now() - started);
            throw error;
          }
        },
      };
    },
    snapshot() {
      return { status: 'ok', ai: { configured, model, lastCall, lastFailure } };
    },
  };
}

/** A short, safe reason for the notice shown next to results after a failed AI call. */
export function failureReason(error: unknown): string {
  if (!(error instanceof ModelError)) return 'an unexpected error';
  switch (error.kind) {
    case 'timeout':
      return 'the AI service took too long to answer';
    case 'network':
      return 'the AI service could not be reached';
    case 'blocked':
      return 'the AI service declined to answer';
    case 'truncated':
      return 'the AI answer was cut off';
    case 'empty':
      return 'the AI service returned nothing usable';
    case 'http': {
      const status = error.status ?? 0;
      if (status === 429) return 'the AI service is rate-limited or out of quota (HTTP 429)';
      if (status === 401 || status === 403) {
        return `the AI service did not accept the server's key (HTTP ${status})`;
      }
      if (status === 404) return 'the configured AI model was not found (HTTP 404)';
      if (status === 400) return 'the AI service rejected the request format (HTTP 400)';
      if (status >= 500) return `the AI service had an error (HTTP ${status})`;
      return `the AI service returned HTTP ${status}`;
    }
  }
}
