import { loadConfig } from './config';
import { createGeminiClient } from './gemini';
import { createRateLimiter } from './limits';
import type { Deps } from './handlers';

let cached: Deps | null = null;

/** Builds the real dependencies once per server instance. */
export function getDeps(): Deps {
  if (cached === null) {
    const config = loadConfig();
    cached = {
      client: config.apiKey === null ? null : createGeminiClient(config),
      limiter: createRateLimiter(config.rateLimitPerMinute),
    };
  }
  return cached;
}
