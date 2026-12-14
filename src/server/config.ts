export type SchemaStyle = 'auto' | 'response-format' | 'legacy';

export interface ServerConfig {
  /** Null means no key is set: the app runs in rules-only mode. */
  apiKey: string | null;
  model: string;
  apiBase: string;
  schemaStyle: SchemaStyle;
  rateLimitPerMinute: number;
  timeoutMs: number;
}

const DEFAULT_MODEL = 'gemini-flash-latest';
const DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function schemaStyle(value: string | undefined): SchemaStyle {
  return value === 'response-format' || value === 'legacy' ? value : 'auto';
}

/** Reads configuration from the environment. Never logged: it holds the API key. */
export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const key = env.GEMINI_API_KEY?.trim();
  return {
    apiKey: key ? key : null,
    model: env.GEMINI_MODEL?.trim() || DEFAULT_MODEL,
    apiBase: (env.GEMINI_API_BASE?.trim() || DEFAULT_BASE).replace(/\/+$/, ''),
    schemaStyle: schemaStyle(env.GEMINI_SCHEMA_STYLE),
    rateLimitPerMinute: positiveInt(env.RATE_LIMIT_PER_MINUTE, 20),
    timeoutMs: positiveInt(env.GEMINI_TIMEOUT_MS, 20_000),
  };
}
