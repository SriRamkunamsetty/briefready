import { describe, expect, it } from 'vitest';
import { buildAnalysis } from './analysis';
import { assessReadiness } from './readiness';

const run = (text: string) => assessReadiness(buildAnalysis({ text, model: null }));

describe('assessReadiness', () => {
  it('is not ready for a one-line request', () => {
    const verdict = run('Build a modern website quickly');
    expect(verdict.level).toBe('not-ready');
    expect(verdict.blockers.map((b) => b.decisionId)).toEqual(
      expect.arrayContaining(['pages', 'features', 'budget', 'deadline']),
    );
  });

  it('is ready when pages, features, deadline and budget are all confirmed', () => {
    const verdict = run(
      'We need a 5 page website with a contact form and a gallery. Budget is Rs 30,000. We want to launch by 5 March.',
    );
    expect(verdict.level).toBe('ready');
    expect(verdict.headline).toBe('Ready to quote');
    expect(verdict.blockers).toEqual([]);
  });

  it('is almost ready with one or two open points', () => {
    const verdict = run('We need a 5 page website with a contact form. Budget is Rs 30,000.');
    expect(verdict.level).toBe('almost');
    expect(verdict.blockers).toHaveLength(1);
    expect(verdict.blockers[0]).toMatchObject({ decisionId: 'deadline', status: 'missing' });
  });

  it('calls a contradicted decision contradicted, not just unclear', () => {
    const verdict = run(
      'We need a 5 page website with a contact form. Budget is Rs 30,000. The owner now says the budget is Rs 80,000. Launch by 5 March.',
    );
    expect(verdict.level).toBe('almost');
    expect(verdict.blockers[0]).toMatchObject({ decisionId: 'budget', status: 'contradicted' });
  });
});
