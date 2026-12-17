import { createRevocationStore, loadAuthConfig } from './auth';
import { loadConfig } from './config';
import { createDiagnostics } from './diagnostics';
import { createGeminiClient } from './gemini';
import { createRateLimiter } from './limits';
import type { Deps } from './handlers';

let cached: Deps | null = null;

/** Builds the real dependencies once per server instance. */
export function getDeps(): Deps {
  if (cached === null) {
    const config = loadConfig();
    const diagnostics = createDiagnostics({
      model: config.model,
      configured: config.apiKey !== null,
    });
    cached = {
      client: config.apiKey === null ? null : diagnostics.wrap(createGeminiClient(config)),
      limiter: createRateLimiter(config.rateLimitPerMinute),
      diagnostics,
      auth: loadAuthConfig(),
      revoked: createRevocationStore(),
    };
  }
  return cached;
}
