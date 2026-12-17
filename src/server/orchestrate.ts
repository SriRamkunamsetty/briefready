import { z } from 'zod';
import { buildAnalysis, type Analysis, type Notice } from '@/domain/analysis';
import {
  buildProposals,
  reviewReplyWithRules,
  ruleReplyNotice,
  type OpenField,
  type ReplyResponse,
} from '@/domain/reply';
import {
  modelOutputSchema,
  modelReplyOutputSchema,
  type ModelOutput,
  type ModelReplyOutput,
} from '@/domain/schema';
import { failureReason } from './diagnostics';
import { ModelError, RETRY_MAX_OUTPUT_TOKENS, type ModelClient } from './gemini';
import { ANALYZE_SYSTEM, REPLY_SYSTEM, buildAnalyzeUser, buildReplyUser } from './prompts';

const STRIPPED_SCHEMA_KEYS = new Set([
  '$schema',
  'minLength',
  'maxLength',
  'minItems',
  'maxItems',
  'additionalProperties',
]);

/**
 * Strips JSON Schema length/item-count bounds that blow up Gemini's constrained-decoding
 * state machine (`too many states for serving`). Full bounds remain enforced by Zod in
 * {@link parseModelJson}.
 */
function stripSchemaBounds(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripSchemaBounds);
  if (node !== null && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (STRIPPED_SCHEMA_KEYS.has(key)) continue;
      out[key] = stripSchemaBounds(value);
    }
    return out;
  }
  return node;
}

/** JSON Schema for the model, derived from the same Zod schema that validates the answer. */
function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  return stripSchemaBounds(z.toJSONSchema(schema)) as Record<string, unknown>;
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

type Outcome<T> = { ok: true; value: T } | { ok: false; notice: Notice; reason: string | null };

const MESSAGES = {
  noKey:
    'The AI check is not configured here, so only the rule check ran. Results are cautious: fewer items can be Confirmed.',
  failed:
    'The AI check was unavailable, so only the rule check ran. Results are cautious: fewer items can be Confirmed. You can try again.',
  /** The same message with a short, safe reason added for the person running the app. */
  failedBecause: (reason: string) =>
    `The AI check was unavailable (${reason}), so only the rule check ran. Results are cautious: fewer items can be Confirmed. You can try again.`,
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
    return {
      ok: false,
      reason: null,
      notice: { code: 'rules-only', level: 'info', message: MESSAGES.noKey },
    };
  }
  let maxOutputTokens: number | undefined;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let raw: string;
    try {
      raw = await client.generateJson({ ...args, maxOutputTokens });
    } catch (error) {
      // Transport failures and refusals are not retried: fall back immediately. A cut-off
      // answer is retried once with a larger output budget, and a transient HTTP 503 is
      // retried once after a brief pause.
      const isTruncated = error instanceof ModelError && error.kind === 'truncated';
      const isTransient503 =
        error instanceof ModelError && error.kind === 'http' && error.status === 503;
      if ((isTruncated || isTransient503) && attempt === 0) {
        if (isTruncated) maxOutputTokens = RETRY_MAX_OUTPUT_TOKENS;
        if (isTransient503) await new Promise((resolve) => setTimeout(resolve, 250));
        continue;
      }
      const reason = failureReason(error);
      return {
        ok: false,
        reason,
        notice: {
          code: 'ai-unavailable',
          level: 'warning',
          message: MESSAGES.failedBecause(reason),
        },
      };
    }
    const parsed = parseModelJson(raw, zodSchema);
    if (parsed.ok) return { ok: true, value: parsed.value };
  }
  return {
    ok: false,
    reason: 'the AI answer could not be validated',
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

/** The notice for a reply review that ran on rules alone because the AI check did not. */
export function replyNotice(notice: Notice, reason: string | null): Notice {
  return ruleReplyNotice(
    notice.code,
    notice.code === 'rules-only'
      ? 'The AI check is not configured here'
      : `The AI check was unavailable${reason ? ` (${reason})` : ''}`,
  );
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
  if (outcome.ok) {
    return { ...buildProposals(reply, openFields, outcome.value, request), notices: [] };
  }
  // No AI answer: fall back to the rule check, so the reply loop still works.
  return reviewReplyWithRules(
    reply,
    openFields,
    request,
    replyNotice(outcome.notice, outcome.reason),
  );
}
