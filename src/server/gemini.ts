import type { ServerConfig } from './config';

export interface GenerateJsonArgs {
  system: string;
  user: string;
  /** JSON Schema describing the required output. */
  schema: Record<string, unknown>;
}

/** The only thing the rest of the server knows about the model. Tests inject fakes. */
export interface ModelClient {
  generateJson(args: GenerateJsonArgs): Promise<string>;
}

export type ModelErrorKind = 'timeout' | 'network' | 'http' | 'blocked' | 'truncated' | 'empty';

/** Messages never contain the API key or the request text. */
export class ModelError extends Error {
  constructor(
    readonly kind: ModelErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ModelError';
  }
}

type Style = 'response-format' | 'legacy';

/** One place that knows the request shape, so a change in the API is a one-function fix. */
export function buildRequestBody(style: Style, { system, user, schema }: GenerateJsonArgs) {
  const generationConfig: Record<string, unknown> = { temperature: 0, maxOutputTokens: 4096 };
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
        body: JSON.stringify(buildRequestBody(style, args)),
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
        throw new ModelError(
          'http',
          `The model service returned HTTP ${response.status}.`,
          response.status,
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
