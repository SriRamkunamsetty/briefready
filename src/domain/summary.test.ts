import { describe, expect, it } from 'vitest';
import { buildAnalysis } from './analysis';
import { buildBrief } from './brief';
import { EXAMPLE_MODEL_OUTPUT, EXAMPLE_REQUEST } from './fixtures';
import type { ModelOutput } from './schema';
import { summarizeRun } from './summary';

describe('summarizeRun', () => {
  it('describes a rules-only run honestly: no model points, no AI quotes', () => {
    const analysis = buildAnalysis({
      text: 'Build a modern website quickly',
      model: null,
      notices: [],
    });
    const summary = summarizeRun(analysis, buildBrief(analysis));
    expect(summary.vagueTerms).toBe(2);
    expect(summary.modelPoints).toBe(0);
    expect(summary.quotesVerified).toBe(0);
    expect(summary.sentToReview).toBe(0);
    expect(summary.briefFilled).toBeGreaterThan(0);
    expect(summary.briefFilled).toBeLessThan(summary.briefTotal);
  });

  it('counts AI points and verified quotes in a two-check run', () => {
    const analysis = buildAnalysis({ text: EXAMPLE_REQUEST, model: EXAMPLE_MODEL_OUTPUT });
    const summary = summarizeRun(analysis, buildBrief(analysis));
    expect(summary.modelPoints).toBeGreaterThan(0);
    expect(summary.quotesVerified).toBeGreaterThan(0);
    expect(summary.quotesVerified).toBeLessThanOrEqual(summary.modelPoints);
    expect(summary.vagueTerms).toBe(analysis.hits.length);
  });

  it('counts a point whose quote cannot be found as sent to review, not verified', () => {
    const model: ModelOutput = {
      projectType: 'website',
      items: [
        {
          category: 'feature',
          claim: 'Online payments',
          sourceQuote: 'pay with cards',
          label: 'confirmed',
          reason: 'Stated',
        },
      ],
      decisions: [],
    };
    const analysis = buildAnalysis({ text: 'We want a shop', model });
    const summary = summarizeRun(analysis, buildBrief(analysis));
    expect(summary.sentToReview).toBe(analysis.counts.needs_review);
    expect(summary.quotesVerified).toBe(0);
  });
});
