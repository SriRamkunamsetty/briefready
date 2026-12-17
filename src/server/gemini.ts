import type { ServerConfig, Thinking } from './config';

export interface GenerateJsonArgs {
  system: string;
  user: string;
  /** JSON Schema describing the required output. */
  schema: Record<string, unknown>;
  /** Output budget. Thinking models spend part of it on reasoning, so a retry may raise it. */
  maxOutputTokens?: number;
}

/** The only thing the rest of the server knows about the model. Tests inject fakes. */
export interface ModelClient {
  generateJson(args: GenerateJsonArgs): Promise<string>;
}

export type ModelErrorKind = 'timeout' | 'network' | 'http' | 'blocked' | 'truncated' | 'empty';

/** Extra facts about a failure. Only values we can prove are safe to log or show. */
export interface ModelErrorDetail {
  /** Google's error enum, for example PERMISSION_DENIED. Validated to upper-case letters. */
  googleStatus?: string;
  /** Name of a request field the API said it does not know, for example responseFormat. */
  unknownField?: string;
}

/** Messages never contain the API key or the request text. */
export class ModelError extends Error {
  constructor(
    readonly kind: ModelErrorKind,
    message: string,
    readonly status?: number,
    readonly detail: ModelErrorDetail = {},
  ) {
    super(message);
    this.name = 'ModelError';
  }
}

export const DEFAULT_MAX_OUTPUT_TOKENS = 8192;
/** Used for the one retry after an answer was cut off. */
export const RETRY_MAX_OUTPUT_TOKENS = 16384;

/**
 * Pulls only enumerated, non-user-supplied facts out of a Google error body. The free-text
 * message is deliberately dropped: we never log or show text that could echo the request.
 */
export function readErrorDetail(body: unknown): ModelErrorDetail {
  const error = (body as { error?: { status?: unknown; message?: unknown } } | null)?.error;
  const detail: ModelErrorDetail = {};
  if (typeof error?.status === 'string' && /^[A-Z_]{3,40}$/.test(error.status)) {
    detail.googleStatus = error.status;
  }
  if (typeof error?.message === 'string') {
    const unknown = /Unknown name "([A-Za-z][A-Za-z0-9_]{0,40})"/.exec(error.message);
    if (unknown?.[1]) detail.unknownField = unknown[1];
  }
  return detail;
}

type Style = 'response-format' | 'legacy';

/** Optional reasoning control for models that think. Off unless the operator sets it. */
export type ThinkingConfig = Thinking;

/** One place that knows the request shape, so a change in the API is a one-function fix. */
export function buildRequestBody(
  style: Style,
  { system, user, schema, maxOutputTokens }: GenerateJsonArgs,
  thinking: ThinkingConfig | null = null,
) {
  const generationConfig: Record<string, unknown> = {
    temperature: 0,
    maxOutputTokens: maxOutputTokens ?? DEFAULT_MAX_OUTPUT_TOKENS,
  };
  if (thinking !== null) generationConfig.thinkingConfig = thinking;
  if (style === 'response-format') {
    generationConfig.responseFormat = { text: { mimeType: 'application/json', schema } };
  } else {
    generationConfig.responseMimeType = 'application/json';
    generationConfig.responseJsonSchema = schema;
  }
  return {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: user }] }],
    generationConfig,
  };
}

export interface GeminiResponse {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string }> };
  }>;
  promptFeedback?: { blockReason?: string };
}

export function extractText(payload: GeminiResponse): string {
  if (payload.promptFeedback?.blockReason) {
    throw new ModelError('blocked', 'The model declined to process this request.');
  }
  const candidate = payload.candidates?.[0];
  const text = (candidate?.content?.parts ?? []).map((part) => part.text ?? '').join('');
  if (candidate?.finishReason === 'MAX_TOKENS') {
    throw new ModelError('truncated', 'The model output was cut off.');
  }
  if (
    candidate?.finishReason &&
    !['STOP', 'FINISH_REASON_UNSPECIFIED'].includes(candidate.finishReason)
  ) {
    throw new ModelError('blocked', 'The model did not finish its answer.');
  }
  if (text.trim() === '') throw new ModelError('empty', 'The model returned no text.');
  return text;
}

export function createGeminiClient(
  config: ServerConfig,
  fetchImpl: typeof fetch = fetch,
): ModelClient {
  if (config.apiKey === null) throw new Error('createGeminiClient requires an API key');
  const apiKey = config.apiKey;
  const url = `${config.apiBase}/models/${encodeURIComponent(config.model)}:generateContent`;
  /** In 'auto' mode the first style that the API accepts is remembered. */
  let working: Style | null = config.schemaStyle === 'auto' ? null : config.schemaStyle;

  async function post(style: Style, args: GenerateJsonArgs): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    try {
      return await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(buildRequestBody(style, args, config.thinking)),
        signal: controller.signal,
        cache: 'no-store',
      });
    } catch {
      if (controller.signal.aborted)
        throw new ModelError('timeout', 'The model took too long to answer.');
      throw new ModelError('network', 'Could not reach the model service.');
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async generateJson(args) {
      const first: Style = working ?? 'response-format';
      let response = await post(first, args);
      // A 400 in auto mode most likely means this API version wants the other field names.
      if (response.status === 400 && config.schemaStyle === 'auto' && working === null) {
        const second: Style = first === 'response-format' ? 'legacy' : 'response-format';
        const retry = await post(second, args);
        if (retry.ok) working = second;
        response = retry;
      } else if (response.ok && working === null) {
        working = first;
      }
      if (!response.ok) {
        let detail: ModelErrorDetail = {};
        try {
          detail = readErrorDetail(await response.json());
        } catch {
          // Not JSON: the status code alone is enough.
        }
        throw new ModelError(
          'http',
          `The model service returned HTTP ${response.status}.`,
          response.status,
          detail,
        );
      }
      let payload: GeminiResponse;
      try {
        payload = (await response.json()) as GeminiResponse;
      } catch {
        throw new ModelError('empty', 'The model service returned an unreadable response.');
      }
      return extractText(payload);
    },
  };
}
