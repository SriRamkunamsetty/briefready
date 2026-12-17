import { EXAMPLE_REQUEST } from '../src/domain/fixtures';
import { loadConfig } from '../src/server/config';
import { failureReason } from '../src/server/diagnostics';
import { ModelError, createGeminiClient } from '../src/server/gemini';
import { ANALYZE_JSON_SCHEMA, parseModelJson, runAnalysis } from '../src/server/orchestrate';
import { ANALYZE_SYSTEM, buildAnalyzeUser } from '../src/server/prompts';
import { modelOutputSchema } from '../src/domain/schema';

/**
 * One real call to the Gemini API, to confirm the key, the model name and the request shape.
 *   GEMINI_API_KEY=... npm run smoke:gemini
 * The automated tests use a mock, so this is the only check that touches the real service.
 */

async function main() {
  const config = loadConfig();
  if (config.apiKey === null) {
    process.stderr.write('Set GEMINI_API_KEY first (see .env.example).\n');
    process.exit(2);
  }
  process.stdout.write(`Model: ${config.model}   schema style: ${config.schemaStyle}\n`);
  const client = createGeminiClient(config);

  try {
    const raw = await client.generateJson({
      system: ANALYZE_SYSTEM,
      user: buildAnalyzeUser(EXAMPLE_REQUEST),
      schema: ANALYZE_JSON_SCHEMA,
    });
    const parsed = parseModelJson(raw, modelOutputSchema);
    process.stdout.write(
      parsed.ok
        ? `OK: the API answered and the answer matches our schema (${parsed.value.items.length} items).\n`
        : `The API answered, but the output failed validation (${parsed.reason}). Raw start: ${raw.slice(0, 200)}\n`,
    );
  } catch (error) {
    if (error instanceof ModelError) {
      process.stderr.write(
        `FAILED (${error.kind}${error.status ? `, HTTP ${error.status}` : ''}` +
          `${error.detail.googleStatus ? `, ${error.detail.googleStatus}` : ''}` +
          `${error.detail.unknownField ? `, unknown field ${error.detail.unknownField}` : ''}): ` +
          `${failureReason(error)}\n` +
          'Hints: 401/403 = key or API not enabled; 404 = model name (set GEMINI_MODEL); ' +
          '400 = request shape (try GEMINI_SCHEMA_STYLE=legacy or response-format); ' +
          'timeout or cut-off answers = set GEMINI_THINKING_LEVEL=low (or GEMINI_THINKING_BUDGET=0 on 2.5 models).\n',
      );
    } else {
      process.stderr.write(`FAILED: ${String(error)}\n`);
    }
    process.exit(1);
  }

  const analysis = await runAnalysis(EXAMPLE_REQUEST, client);
  process.stdout.write(
    `End to end: mode=${analysis.mode}, counts=${JSON.stringify(analysis.counts)}\n`,
  );
  if (analysis.mode !== 'ai') process.exit(1);
}

main().catch((error: unknown) => {
  process.stderr.write(`${String(error)}\n`);
  process.exit(1);
});
