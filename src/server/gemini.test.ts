import { describe, expect, it, vi } from 'vitest';
import { loadConfig, type ServerConfig } from './config';
import {
  ModelError,
  buildRequestBody,
  createGeminiClient,
  extractText,
  readErrorDetail,
  DEFAULT_MAX_OUTPUT_TOKENS,
  type GeminiResponse,
} from './gemini';

const SCHEMA = { type: 'object', properties: { a: { type: 'string' } } };
const ARGS = { system: 'sys', user: 'usr', schema: SCHEMA };
const KEY = 'test-secret-key-123';

function config(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return { ...loadConfig({ GEMINI_API_KEY: KEY }), timeoutMs: 1000, ...overrides };
}

function ok(text: string): Response {
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] });
}

function sequence(...responses: Array<Response | Error>) {
  const queue = [...responses];
  return vi.fn<typeof fetch>(async () => {
    const next = queue.shift();
    if (next === undefined) throw new Error('unexpected extra request');
    if (next instanceof Error) throw next;
    return next;
  });
}

describe('buildRequestBody', () => {
  it('builds the response-format style', () => {
    const body = buildRequestBody('response-format', ARGS);
    expect(body.generationConfig).toMatchObject({
      temperature: 0,
      responseFormat: { text: { mimeType: 'application/json', schema: SCHEMA } },
    });
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.contents[0]).toEqual({ role: 'user', parts: [{ text: 'usr' }] });
  });

  it('builds the legacy style', () => {
    const body = buildRequestBody('legacy', ARGS);
    expect(body.generationConfig).toMatchObject({
      responseMimeType: 'application/json',
      responseJsonSchema: SCHEMA,
    });
    expect(body.generationConfig).not.toHaveProperty('responseFormat');
  });
});

describe('request budget and thinking control', () => {
  it('uses a roomy default output budget and lets a retry raise it', () => {
    expect(buildRequestBody('legacy', ARGS).generationConfig.maxOutputTokens).toBe(
      DEFAULT_MAX_OUTPUT_TOKENS,
    );
    expect(
      buildRequestBody('legacy', { ...ARGS, maxOutputTokens: 16384 }).generationConfig
        .maxOutputTokens,
    ).toBe(16384);
  });

  it('adds thinkingConfig only when the operator configured it', () => {
    expect(buildRequestBody('legacy', ARGS).generationConfig).not.toHaveProperty('thinkingConfig');
    expect(
      buildRequestBody('legacy', ARGS, { thinkingLevel: 'low' }).generationConfig,
    ).toMatchObject({ thinkingConfig: { thinkingLevel: 'low' } });
    expect(buildRequestBody('legacy', ARGS, { thinkingBudget: 0 }).generationConfig).toMatchObject({
      thinkingConfig: { thinkingBudget: 0 },
    });
  });
});

describe('readErrorDetail', () => {
  it('keeps only the Google status enum and an unknown field name', () => {
    expect(
      readErrorDetail({
        error: {
          status: 'INVALID_ARGUMENT',
          message: 'Invalid JSON payload received. Unknown name "responseFormat" at x: secret text',
        },
      }),
    ).toEqual({ googleStatus: 'INVALID_ARGUMENT', unknownField: 'responseFormat' });
  });

  it('ignores anything that is not an enumerated value', () => {
    expect(readErrorDetail({ error: { status: 'my private text', message: 'hello' } })).toEqual({});
    expect(readErrorDetail(null)).toEqual({});
    expect(readErrorDetail('x')).toEqual({});
  });
});

describe('extractText', () => {
  it('joins the parts of the first candidate', () => {
    expect(
      extractText({
        candidates: [
          { finishReason: 'STOP', content: { parts: [{ text: '{"a"' }, { text: ':1}' }] } },
        ],
      }),
    ).toBe('{"a":1}');
  });

  it.each<[GeminiResponse, string]>([
    [{ promptFeedback: { blockReason: 'SAFETY' } }, 'blocked'],
    [
      { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{' }] } }] },
      'truncated',
    ],
    [{ candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'x' }] } }] }, 'blocked'],
    [{ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '  ' }] } }] }, 'empty'],
    [{}, 'empty'],
  ])('classifies %j as %s', (payload, kind) => {
    expect(() => extractText(payload)).toThrowError(expect.objectContaining({ kind }));
  });
});

describe('createGeminiClient', () => {
  it('refuses to start without a key', () => {
    expect(() => createGeminiClient(config({ apiKey: null }))).toThrow(/API key/);
  });

  it('sends the key in a header, never in the URL or body, and returns the text', async () => {
    const fetchImpl = sequence(ok('{"a":"b"}'));
    const client = createGeminiClient(
      config({ schemaStyle: 'response-format' }),
      fetchImpl as unknown as typeof fetch,
    );
    await expect(client.generateJson(ARGS)).resolves.toBe('{"a":"b"}');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(String(url)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent',
    );
    expect(String(url)).not.toContain(KEY);
    expect(String(init?.body)).not.toContain(KEY);
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    expect(init?.method).toBe('POST');
  });

  it('in auto mode retries once with the other style on HTTP 400, then remembers it', async () => {
    const fetchImpl = sequence(
      Response.json({ error: 'bad field' }, { status: 400 }),
      ok('{"n":1}'),
      ok('{"n":2}'),
    );
    const client = createGeminiClient(config(), fetchImpl as unknown as typeof fetch);
    await expect(client.generateJson(ARGS)).resolves.toBe('{"n":1}');
    await expect(client.generateJson(ARGS)).resolves.toBe('{"n":2}');
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    const styles = fetchImpl.mock.calls.map(
      ([, init]) => JSON.parse(String(init?.body)).generationConfig,
    );
    expect(styles[0]).toHaveProperty('responseFormat');
    expect(styles[1]).toHaveProperty('responseJsonSchema');
    expect(styles[2]).toHaveProperty('responseJsonSchema');
  });

  it('does not switch styles when one is configured explicitly', async () => {
    const fetchImpl = sequence(Response.json({}, { status: 400 }));
    const client = createGeminiClient(
      config({ schemaStyle: 'legacy' }),
      fetchImpl as unknown as typeof fetch,
    );
    await expect(client.generateJson(ARGS)).rejects.toMatchObject({ kind: 'http', status: 400 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('reports HTTP errors without leaking the key or the response body', async () => {
    const fetchImpl = sequence(new Response(`echo ${KEY}`, { status: 403 }));
    const client = createGeminiClient(config(), fetchImpl as unknown as typeof fetch);
    const error = await client.generateJson(ARGS).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ModelError);
    expect((error as ModelError).status).toBe(403);
    expect((error as ModelError).message).not.toContain(KEY);
  });

  it('attaches the Google status and the unknown field to an HTTP error', async () => {
    const body = {
      error: { status: 'INVALID_ARGUMENT', message: 'Unknown name "responseJsonSchema" here' },
    };
    const client = createGeminiClient(
      config({ schemaStyle: 'legacy' }),
      sequence(Response.json(body, { status: 400 })) as unknown as typeof fetch,
    );
    await expect(client.generateJson(ARGS)).rejects.toMatchObject({
      status: 400,
      detail: { googleStatus: 'INVALID_ARGUMENT', unknownField: 'responseJsonSchema' },
    });
  });

  it('maps a network failure and an unreadable body to typed errors', async () => {
    const down = createGeminiClient(
      config(),
      sequence(new TypeError('fetch failed')) as unknown as typeof fetch,
    );
    await expect(down.generateJson(ARGS)).rejects.toMatchObject({ kind: 'network' });
    const junk = createGeminiClient(
      config(),
      sequence(new Response('not json')) as unknown as typeof fetch,
    );
    await expect(junk.generateJson(ARGS)).rejects.toMatchObject({ kind: 'empty' });
  });

  it('times out when the service does not answer', async () => {
    const hang = vi.fn<typeof fetch>(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        }),
    );
    const client = createGeminiClient(config({ timeoutMs: 20 }), hang as unknown as typeof fetch);
    await expect(client.generateJson(ARGS)).rejects.toMatchObject({ kind: 'timeout' });
  });
});
