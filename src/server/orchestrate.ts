import { z } from 'zod';
import { buildAnalysis, type Analysis, type Notice } from '@/domain/analysis';
import { buildProposals, type OpenField, type ReplyResponse } from '@/domain/reply';
import {
  modelOutputSchema,
  modelReplyOutputSchema,
  type ModelOutput,
  type ModelReplyOutput,
} from '@/domain/schema';
import { ModelError, type ModelClient } from './gemini';
import { ANALYZE_SYSTEM, REPLY_SYSTEM, buildAnalyzeUser, buildReplyUser } from './prompts';

/** JSON Schema for the model, derived from the same Zod schema that validates the answer. */
function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const full = z.toJSONSchema(schema) as Record<string, unknown>;
  delete full.$schema; // Gemini does not accept the meta-schema URL.
  return full;
}

export const ANALYZE_JSON_SCHEMA = jsonSchemaFor(modelOutputSchema);
export const REPLY_JSON_SCHEMA = jsonSchemaFor(modelReplyOutputSchema);

export type ParseResult<T> = { ok: true; value: T } | { ok: false; reason: 'syntax' | 'shape' };

/** Validation layers 1 and 2: is it JSON, and does it match the contract? */
export function parseModelJson<T>(raw: string, schema: z.ZodType<T>): ParseResult<T> {
  const trimmed = raw
    .trim()
    .replace(/^```(?:json)?\s*/iu, '')
    .replace(/\s*```$/u, '');
  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    return { ok: false, reason: 'syntax' };
  }
  const parsed = schema.safeParse(data);
  return parsed.success ? { ok: true, value: parsed.data } : { ok: false, reason: 'shape' };
}

type Outcome<T> = { ok: true; value: T } | { ok: false; notice: Notice };

const MESSAGES = {
  noKey:
    'The AI check is not configured here, so only the rule check ran. Results are cautious: fewer items can be Confirmed.',
  failed:
    'The AI check was unavailable, so only the rule check ran. Results are cautious: fewer items can be Confirmed. You can try again.',
  badOutput:
    'The AI check returned an answer that could not be validated, so only the rule check ran. You can try again.',
} as const;

/** Calls the model, validates, retries once on a bad answer, and never throws. */
async function askModel<T>(
  client: ModelClient | null,
  args: { system: string; user: string; schema: Record<string, unknown> },
  zodSchema: z.ZodType<T>,
): Promise<Outcome<T>> {
  if (client === null) {
    return { ok: false, notice: { code: 'rules-only', level: 'info', message: MESSAGES.noKey } };
  }
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let raw: string;
    try {
      raw = await client.generateJson(args);
    } catch (error) {
      // Transport failures and refusals are not retried: fall back immediately.
      const retryable = error instanceof ModelError && error.kind === 'truncated';
      if (retryable && attempt === 0) continue;
      return {
        ok: false,
        notice: { code: 'ai-unavailable', level: 'warning', message: MESSAGES.failed },
      };
    }
    const parsed = parseModelJson(raw, zodSchema);
    if (parsed.ok) return { ok: true, value: parsed.value };
  }
  return {
    ok: false,
    notice: { code: 'ai-unavailable', level: 'warning', message: MESSAGES.badOutput },
  };
}

export async function runAnalysis(text: string, client: ModelClient | null): Promise<Analysis> {
  const outcome = await askModel<ModelOutput>(
    client,
    { system: ANALYZE_SYSTEM, user: buildAnalyzeUser(text), schema: ANALYZE_JSON_SCHEMA },
    modelOutputSchema,
  );
  return outcome.ok
    ? buildAnalysis({ text, model: outcome.value })
    : buildAnalysis({ text, model: null, notices: [outcome.notice] });
}

export async function runReply(
  request: string,
  reply: string,
  openFields: OpenField[],
  client: ModelClient | null,
): Promise<ReplyResponse> {
  const outcome = await askModel<ModelReplyOutput>(
    client,
    {
      system: REPLY_SYSTEM,
      user: buildReplyUser(request, reply, openFields),
      schema: REPLY_JSON_SCHEMA,
    },
    modelReplyOutputSchema,
  );
  const model = outcome.ok ? outcome.value : null;
  const result = buildProposals(reply, openFields, model, request);
  return { ...result, notices: outcome.ok ? [] : [outcome.notice] };
}
