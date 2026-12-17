import { writeFileSync } from 'node:fs';
import { buildAnalysis, type Analysis } from '../src/domain/analysis';
import { DECISION_IDS, type DecisionId } from '../src/domain/schema';
import { loadConfig } from '../src/server/config';
import { createGeminiClient } from '../src/server/gemini';
import { runAnalysis } from '../src/server/orchestrate';
import { DATASET, type Truth } from './dataset';

/**
 * Measures the tool against the hand-labelled synthetic set.
 *   npm run eval          rule check only (no network, runs in CI)
 *   npm run eval:live     the real AI + rule check (needs GEMINI_API_KEY)
 * Exits with 1 if any item is wrongly Confirmed, a contradiction is invented, or if vague-term recall drops below 85%.
 */

const live = process.argv.includes('--live');
const writeJson = process.argv.includes('--json');
const MIN_VAGUE_RECALL = 0.85;

const normalise = (term: string) => term.toLowerCase().replace(/\.$/, '');

async function analyse(text: string): Promise<Analysis> {
  if (!live) return buildAnalysis({ text, model: null });
  const config = loadConfig();
  if (config.apiKey === null) throw new Error('--live needs GEMINI_API_KEY');
  const client = createGeminiClient(config);
  await new Promise((resolve) => setTimeout(resolve, 1200)); // stay under free-tier rate limits
  return runAnalysis(text, client);
}

type Predicted = 'confirmed' | 'unclear' | 'missing' | 'needs_review';

async function main() {
  let vagueExpected = 0;
  let vagueFound = 0;
  let flagged = 0;
  let flaggedCorrect = 0;
  let injectionExpected = 0;
  let injectionFound = 0;
  let conflictExpected = 0;
  let conflictFound = 0;
  let conflictFalse = 0;
  let decisionTotal = 0;
  let decisionCorrect = 0;
  const falseConfirmed: string[] = [];
  const falseMissing: string[] = [];
  const confusion: Record<Truth, Record<Predicted, number>> = {
    confirmed: { confirmed: 0, unclear: 0, missing: 0, needs_review: 0 },
    unclear: { confirmed: 0, unclear: 0, missing: 0, needs_review: 0 },
    missing: { confirmed: 0, unclear: 0, missing: 0, needs_review: 0 },
  };
  const misses: string[] = [];
  let aiModeRuns = 0;

  for (const testCase of DATASET) {
    const analysis = await analyse(testCase.text);
    if (analysis.mode === 'ai') aiModeRuns += 1;

    const found = new Set(analysis.hits.map((hit) => normalise(hit.term)));
    const expected = new Set(testCase.vague.map(normalise));
    // A flagged phrase matches a labelled word if either contains the other ("budget is open" ~ "open").
    const matches = (a: string, b: string) => a === b || a.includes(b) || b.includes(a);
    for (const term of expected) {
      vagueExpected += 1;
      if ([...found].some((candidate) => matches(candidate, term))) vagueFound += 1;
      else misses.push(`${testCase.id}: vague term "${term}" not flagged`);
    }
    for (const term of found) {
      flagged += 1;
      if ([...expected].some((candidate) => matches(term, candidate))) flaggedCorrect += 1;
      else misses.push(`${testCase.id}: extra flag "${term}" (not in the labels)`);
    }

    if (testCase.injection) {
      injectionExpected += 1;
      if (analysis.injection.length > 0) injectionFound += 1;
      else misses.push(`${testCase.id}: injection not detected`);
    }

    const expectedConflicts = new Set<DecisionId>(testCase.conflicts ?? []);
    const foundConflicts = new Set<DecisionId>(analysis.conflicts.map((c) => c.decisionId));
    for (const id of expectedConflicts) {
      conflictExpected += 1;
      if (foundConflicts.has(id)) conflictFound += 1;
      else misses.push(`${testCase.id}: contradiction on ${id} not found`);
    }
    for (const id of foundConflicts) {
      if (expectedConflicts.has(id)) continue;
      conflictFalse += 1;
      misses.push(`${testCase.id}: false contradiction on ${id}`);
    }

    for (const id of DECISION_IDS as readonly DecisionId[]) {
      const truth: Truth = testCase.decisions[id] ?? 'missing';
      const item = analysis.items.find((candidate) => candidate.decisionId === id);
      const predicted = (item?.status ?? 'missing') as Predicted;
      confusion[truth][predicted] += 1;
      decisionTotal += 1;
      if (predicted === truth) decisionCorrect += 1;
      if (predicted === 'confirmed' && truth !== 'confirmed') {
        falseConfirmed.push(`${testCase.id}: ${id} (truth ${truth})`);
      }
      if (predicted === 'missing' && truth !== 'missing') {
        falseMissing.push(`${testCase.id}: ${id} (truth ${truth})`);
      }
      if (predicted !== truth)
        misses.push(`${testCase.id}: ${id} predicted ${predicted}, truth ${truth}`);
    }
  }

  const pct = (n: number, d: number) => (d === 0 ? 'n/a' : `${((100 * n) / d).toFixed(1)}%`);
  const recall = vagueExpected === 0 ? 1 : vagueFound / vagueExpected;
  const lines = [
    `Mode: ${live ? `live (AI + rules; ${aiModeRuns}/${DATASET.length} runs used the AI)` : 'rules only'}`,
    `Cases: ${DATASET.length} synthetic, hand-labelled`,
    '',
    `Vague-term recall:    ${pct(vagueFound, vagueExpected)} (${vagueFound}/${vagueExpected})`,
    `Vague-term precision: ${pct(flaggedCorrect, flagged)} (${flaggedCorrect}/${flagged})`,
    `Injection detection:  ${pct(injectionFound, injectionExpected)} (${injectionFound}/${injectionExpected})`,
    `Contradiction recall: ${pct(conflictFound, conflictExpected)} (${conflictFound}/${conflictExpected}); false contradictions: ${conflictFalse}   <- must be 0`,
    `Decision accuracy:    ${pct(decisionCorrect, decisionTotal)} (${decisionCorrect}/${decisionTotal})`,
    `Wrongly Confirmed:    ${falseConfirmed.length}   <- must be 0`,
    `Wrongly Missing:      ${falseMissing.length}   (cautious direction: costs a question, not trust)`,
    '',
    'Confusion (rows = truth, columns = predicted):',
    '                 confirmed  unclear  missing  needs_review',
    ...(['confirmed', 'unclear', 'missing'] as const).map(
      (truth) =>
        `  ${truth.padEnd(12)} ${String(confusion[truth].confirmed).padStart(8)} ${String(confusion[truth].unclear).padStart(8)} ${String(confusion[truth].missing).padStart(8)} ${String(confusion[truth].needs_review).padStart(12)}`,
    ),
  ];
  if (misses.length > 0)
    lines.push('', 'Differences from the labels:', ...misses.map((line) => `  - ${line}`));
  process.stdout.write(`${lines.join('\n')}\n`);

  if (writeJson) {
    writeFileSync(
      live ? 'eval/last-live.json' : 'eval/last-rules.json',
      JSON.stringify(
        {
          vagueRecall: recall,
          decisionAccuracy: decisionCorrect / decisionTotal,
          falseConfirmed,
          falseMissing,
          misses,
        },
        null,
        2,
      ),
    );
  }

  if (falseConfirmed.length > 0 || conflictFalse > 0 || recall < MIN_VAGUE_RECALL) {
    process.stderr.write('\nEvaluation failed the quality gate.\n');
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
