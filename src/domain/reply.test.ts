import { describe, expect, it } from 'vitest';
import { buildBrief } from './brief';
import { buildAnalysis } from './analysis';
import { EXAMPLE_MODEL_OUTPUT, EXAMPLE_REQUEST } from './fixtures';
import {
  applyProposal,
  buildProposals,
  reviewReplyWithRules,
  ruleProposals,
  type OpenField,
} from './reply';
import type { Notice } from './analysis';
import type { ModelReplyOutput } from './schema';

const open: OpenField[] = [
  { id: 'deadline', label: 'Deadline' },
  { id: 'budget', label: 'Budget' },
  { id: 'pages', label: 'Pages' },
  { id: 'style', label: 'Style' },
];

function reply(...proposals: ModelReplyOutput['proposals']): ModelReplyOutput {
  return { proposals };
}

describe('buildProposals', () => {
  it('proposes a verified answer with a quote from the reply', () => {
    const text = 'Sure. We need it by 20 December and the budget is Rs 40,000.';
    const result = buildProposals(
      text,
      open,
      reply(
        { fieldId: 'deadline', sourceQuote: 'by 20 December', value: 'By 20 December' },
        { fieldId: 'budget', sourceQuote: 'budget is Rs 40,000', value: 'Rs 40,000' },
      ),
      EXAMPLE_REQUEST,
    );
    expect(result.unresolved).toEqual([]);
    expect(result.proposals.map((p) => [p.fieldId, p.quote])).toEqual([
      ['deadline', 'by 20 December'],
      ['budget', 'budget is Rs 40,000'],
    ]);
    expect(result.proposals.every((p) => p.corroborated)).toBe(true);
    expect(result.proposals[0].spans[0]).toEqual({ start: 17, end: 31 });
  });

  it('rejects a proposal whose quote is not in the reply', () => {
    const result = buildProposals(
      'We will decide later.',
      open,
      reply({ fieldId: 'budget', sourceQuote: 'budget is 5000', value: '5000' }),
      EXAMPLE_REQUEST,
    );
    expect(result.proposals).toEqual([]);
    expect(result.unresolved[0]).toMatchObject({ fieldId: 'budget' });
    expect(result.unresolved[0].reason).toMatch(/could not be matched/);
  });

  it('rejects a value with a number neither the reply nor the request states', () => {
    const result = buildProposals(
      'Around the 15th is fine.',
      open,
      reply({ fieldId: 'deadline', sourceQuote: 'Around the 15th', value: 'By 15 December' }),
      EXAMPLE_REQUEST,
    );
    expect(result.proposals).toEqual([]);
    expect(result.unresolved[0].reason).toMatch(/neither the reply nor the request/);
  });

  it('accepts a number that only the original request states', () => {
    const result = buildProposals(
      'Yes, the 5 page version is fine, no more.',
      open,
      reply({ fieldId: 'pages', sourceQuote: 'the 5 page version', value: '5 pages' }),
      'We need a 5 page site',
    );
    expect(result.proposals).toHaveLength(1);
  });

  it('refuses an answer that is still vague', () => {
    const result = buildProposals(
      'As soon as possible please.',
      open,
      reply({ fieldId: 'deadline', sourceQuote: 'As soon as possible', value: 'ASAP' }),
      EXAMPLE_REQUEST,
    );
    expect(result.proposals).toEqual([]);
    expect(result.unresolved[0].reason).toContain('still vague');
  });

  it('ignores fields that are not open and duplicates for the same field', () => {
    const result = buildProposals(
      'Budget is Rs 40,000 or Rs 50,000.',
      open,
      reply(
        { fieldId: 'hosting', sourceQuote: 'Budget', value: 'x' },
        { fieldId: 'budget', sourceQuote: 'Budget is Rs 40,000', value: 'Rs 40,000' },
        { fieldId: 'budget', sourceQuote: 'Rs 50,000', value: 'Rs 50,000' },
      ),
      EXAMPLE_REQUEST,
    );
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0].value).toBe('Rs 40,000');
  });

  it('flags an answer the rule check did not independently recognise', () => {
    const result = buildProposals(
      'Keep the existing look from the old site.',
      open,
      reply({
        fieldId: 'style',
        sourceQuote: 'existing look from the old site',
        value: 'Same look as old site',
      }),
      EXAMPLE_REQUEST,
    );
    expect(result.proposals[0].corroborated).toBe(true);
    const deadline = buildProposals(
      'We will aim for the end of the month',
      open,
      reply({ fieldId: 'deadline', sourceQuote: 'end of the month', value: 'End of month' }),
      EXAMPLE_REQUEST,
    );
    expect(deadline.proposals[0]?.corroborated ?? false).toBe(false);
  });

  it('returns nothing when there is no model output (rules-only mode)', () => {
    expect(buildProposals('anything', open, null, EXAMPLE_REQUEST)).toMatchObject({
      proposals: [],
      unresolved: [],
    });
  });
});

describe('applyProposal', () => {
  it('fills only the accepted field and marks it as coming from the reply', () => {
    const fields = buildBrief(
      buildAnalysis({ text: EXAMPLE_REQUEST, model: EXAMPLE_MODEL_OUTPUT }),
    );
    const { proposals } = buildProposals(
      'We need it by 20 December.',
      open,
      reply({ fieldId: 'deadline', sourceQuote: 'by 20 December', value: 'By 20 December' }),
      EXAMPLE_REQUEST,
    );
    const next = applyProposal(fields, proposals[0]);
    expect(next.find((f) => f.id === 'deadline')).toMatchObject({
      value: 'By 20 December',
      provenance: 'reply',
      quote: 'by 20 December',
    });
    expect(next.find((f) => f.id === 'budget')?.provenance).toBe('tbc');
    expect(fields.find((f) => f.id === 'deadline')?.value).toBeNull();
  });
});

describe('the reply loop without an AI', () => {
  const notice: Notice = { code: 'rules-only', level: 'info', message: 'rules' };

  it('proposes the client’s own sentence, word for word, for fields the rules recognise', () => {
    const text = 'Thanks! We need it by 20 December. The budget is Rs 40,000. Looks good.';
    const result = reviewReplyWithRules(text, open, EXAMPLE_REQUEST, notice);
    expect(result.proposals.map((p) => [p.fieldId, p.value, p.quote])).toEqual([
      ['deadline', 'We need it by 20 December', 'We need it by 20 December'],
      ['budget', 'The budget is Rs 40,000', 'The budget is Rs 40,000'],
    ]);
    expect(result.proposals.every((p) => p.corroborated)).toBe(true);
    expect(result.notices).toEqual([notice]);
  });

  it('never proposes for a field the rules cannot recognise', () => {
    const { model } = ruleProposals('Make it look elegant and warm.', open);
    expect(model.proposals).toEqual([]);
  });

  it('lists a negated or question sentence as unresolved instead of proposing it', () => {
    const openFeatures: OpenField[] = [{ id: 'features', label: 'Features' }];
    const negated = reviewReplyWithRules(
      'We do not want login.',
      openFeatures,
      EXAMPLE_REQUEST,
      notice,
    );
    expect(negated.proposals).toEqual([]);
    expect(negated.unresolved[0].reason).toMatch(/negation/);
    const asked = reviewReplyWithRules(
      'Can we have payments?',
      openFeatures,
      EXAMPLE_REQUEST,
      notice,
    );
    expect(asked.proposals).toEqual([]);
    expect(asked.unresolved[0].reason).toMatch(/question/);
  });

  it('keeps the vagueness check: a hedged sentence is refused', () => {
    const result = reviewReplyWithRules(
      'Maybe by 20 December, not sure.',
      [{ id: 'deadline', label: 'Deadline' }],
      EXAMPLE_REQUEST,
      notice,
    );
    expect(result.proposals).toEqual([]);
  });

  it('skips sentences that are too long to quote and uses a later one', () => {
    const long = `${'word '.repeat(60)}by Friday.`;
    const result = reviewReplyWithRules(
      `${long} Delivery is by 20 December.`,
      [{ id: 'deadline', label: 'Deadline' }],
      EXAMPLE_REQUEST,
      notice,
    );
    expect(result.proposals.map((p) => p.quote)).toEqual(['Delivery is by 20 December']);
  });
});
