import { describe, expect, it } from 'vitest';
import { createDiagnostics, failureReason } from './diagnostics';
import { ModelError, type ModelClient } from './gemini';

function setup(client: ModelClient) {
  const lines: string[] = [];
  let clock = 1_000;
  const diagnostics = createDiagnostics({
    model: 'm1',
    configured: true,
    log: (line) => lines.push(line),
    now: () => (clock += 50),
  });
  return { lines, diagnostics, wrapped: diagnostics.wrap(client) };
}

const ARGS = { system: 'SYSTEM-SECRET', user: 'CLIENT-TEXT-SECRET', schema: {} };

describe('createDiagnostics', () => {
  it('starts with no calls recorded', () => {
    expect(setup({ generateJson: async () => '{}' }).diagnostics.snapshot()).toEqual({
      status: 'ok',
      ai: { configured: true, model: 'm1', lastCall: null, lastFailure: null },
    });
  });

  it('records a success without logging', async () => {
    const { wrapped, diagnostics, lines } = setup({ generateJson: async () => '{"a":1}' });
    await expect(wrapped.generateJson(ARGS)).resolves.toBe('{"a":1}');
    expect(diagnostics.snapshot().ai.lastCall).toBe('ok');
    expect(lines).toEqual([]);
  });

  it('logs one JSON line per failure with no request text', async () => {
    const error = new ModelError('http', 'HTTP 400', 400, {
      googleStatus: 'INVALID_ARGUMENT',
      unknownField: 'responseFormat',
    });
    const { wrapped, diagnostics, lines } = setup({
      generateJson: async () => {
        throw error;
      },
    });
    await expect(wrapped.generateJson(ARGS)).rejects.toBe(error);
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      event: 'model_call_failed',
      kind: 'http',
      httpStatus: 400,
      googleStatus: 'INVALID_ARGUMENT',
      unknownField: 'responseFormat',
      model: 'm1',
      durationMs: 50,
    });
    expect(lines[0]).not.toContain('CLIENT-TEXT-SECRET');
    expect(lines[0]).not.toContain('SYSTEM-SECRET');
    const snapshot = diagnostics.snapshot();
    expect(snapshot.ai.lastCall).toBe('failed');
    expect(snapshot.ai.lastFailure).toMatchObject({ kind: 'http', httpStatus: 400 });
  });

  it('records an unexpected error as such', async () => {
    const { wrapped, diagnostics } = setup({
      generateJson: async () => {
        throw new Error('boom: CLIENT-TEXT-SECRET');
      },
    });
    await expect(wrapped.generateJson(ARGS)).rejects.toThrow('boom');
    expect(diagnostics.snapshot().ai.lastFailure).toMatchObject({
      kind: 'unexpected',
      httpStatus: null,
    });
    expect(JSON.stringify(diagnostics.snapshot())).not.toContain('CLIENT-TEXT-SECRET');
  });
});

describe('failureReason', () => {
  it.each([
    [new ModelError('timeout', ''), /too long/],
    [new ModelError('network', ''), /could not be reached/],
    [new ModelError('blocked', ''), /declined/],
    [new ModelError('truncated', ''), /cut off/],
    [new ModelError('empty', ''), /nothing usable/],
    [new ModelError('http', '', 429), /out of quota \(HTTP 429\)/],
    [new ModelError('http', '', 401), /key \(HTTP 401\)/],
    [new ModelError('http', '', 404), /model was not found/],
    [new ModelError('http', '', 400), /request format/],
    [new ModelError('http', '', 503), /error \(HTTP 503\)/],
    [new ModelError('http', '', 418), /returned HTTP 418/],
    [new Error('x'), /unexpected/],
  ])('describes %#', (error, pattern) => {
    expect(failureReason(error)).toMatch(pattern);
  });
});
