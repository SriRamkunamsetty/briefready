import { describe, expect, it } from 'vitest';
import { buildAnalysis } from './analysis';
import { compareAnalyses } from './diff';

const run = (text: string) => buildAnalysis({ text, model: null });
const kinds = (before: string, after: string) =>
  compareAnalyses(run(before), run(after)).changes.map((c) => `${c.kind}:${c.decisionId}`);

const V1 =
  'We need a 5 page website for our clinic with a contact form. Budget is Rs 30,000. We want to launch by 5 March.';

describe('compareAnalyses', () => {
  it('reports nothing for identical requests', () => {
    const diff = compareAnalyses(run(V1), run(V1));
    expect(diff.identical).toBe(true);
    expect(diff.changes).toEqual([]);
    expect(diff.alert).toBeNull();
    expect(diff.scopeAdded).toBe(false);
  });

  it('ignores rewording of the same amount and the same count', () => {
    const diff = compareAnalyses(
      run('We need five pages. The budget is Rs 30,000.'),
      run('We need 5 pages. Budget: 30000 rupees.'),
    );
    expect(diff.changes).toEqual([]);
  });

  it('flags added scope and warns that budget and deadline did not move', () => {
    const revised = `${V1} Also add online payments and a chat widget.`;
    const diff = compareAnalyses(run(V1), run(revised));
    const added = diff.changes.find((c) => c.kind === 'scope-added' && c.decisionId === 'features');
    expect(added?.after.map((c) => c.quote.toLowerCase())).toEqual(
      expect.arrayContaining(['payments', 'chat']),
    );
    expect(diff.scopeAdded).toBe(true);
    expect(diff.alert).toContain('budget and the deadline did not change');
  });

  it('cites exact words from each version', () => {
    const before = run(V1);
    const after = run(V1.replace('Rs 30,000', 'Rs 45,000'));
    const diff = compareAnalyses(before, after);
    const change = diff.changes.find((c) => c.kind === 'value-changed');
    expect(change?.decisionId).toBe('budget');
    const old = change!.before[0];
    const now = change!.after[0];
    expect(before.text.slice(old.span.start, old.span.end)).toBe(old.quote);
    expect(after.text.slice(now.span.start, now.span.end)).toBe(now.quote);
    expect(old.quote).toBe('Rs 30,000');
    expect(now.quote).toBe('Rs 45,000');
  });

  it('notices a changed deadline and a dropped feature', () => {
    expect(
      kinds(V1, V1.replace('by 5 March', 'by 20 March').replace(' with a contact form', '')),
    ).toEqual(expect.arrayContaining(['value-changed:deadline', 'scope-removed:features']));
  });

  it('says when a missing decision becomes confirmed', () => {
    const diff = compareAnalyses(
      run('We need a website.'),
      run('We need a website. Budget is Rs 30,000.'),
    );
    expect(diff.changes.map((c) => c.kind)).toEqual(
      expect.arrayContaining(['value-added', 'now-confirmed']),
    );
    expect(diff.statusChange.confirmed).toBeGreaterThan(0);
  });

  it('says when something confirmed stops being confirmed', () => {
    const diff = compareAnalyses(
      run(V1),
      run(`${V1} Later the owner said the budget is Rs 80,000.`),
    );
    const kindsSeen = diff.changes.map((c) => c.kind);
    expect(kindsSeen).toContain('conflict-new');
    expect(kindsSeen).toContain('no-longer-confirmed');
  });

  it('says when a contradiction is settled', () => {
    const clash = `${V1} Later the owner said the budget is Rs 80,000.`;
    const diff = compareAnalyses(run(clash), run(V1.replace('Rs 30,000', 'Rs 80,000')));
    expect(diff.changes.map((c) => c.kind)).toContain('conflict-resolved');
  });

  it('asks for a budget and deadline when scope grows and neither is stated', () => {
    const diff = compareAnalyses(
      run('We need a website.'),
      run('We need a website with payments and a blog page.'),
    );
    expect(diff.alert).toContain('states no budget or deadline');
  });

  it('adjusts the alert when both budget and deadline changed', () => {
    const revised =
      V1.replace('Rs 30,000', 'Rs 50,000').replace('by 5 March', 'by 30 March') + ' Add payments.';
    expect(compareAnalyses(run(V1), run(revised)).alert).toContain(
      'both the budget and the deadline changed',
    );
  });

  it('adjusts the alert when only the budget moved', () => {
    const revised = `${V1.replace('Rs 30,000', 'Rs 50,000')} Add payments.`;
    expect(compareAnalyses(run(V1), run(revised)).alert).toContain('deadline did not');
  });

  it('adjusts the alert when only the deadline moved', () => {
    const revised = `${V1.replace('by 5 March', 'by 30 March')} Add payments.`;
    expect(compareAnalyses(run(V1), run(revised)).alert).toContain('budget did not');
  });

  it('gives each change a unique id', () => {
    const diff = compareAnalyses(run(V1), run(`${V1} Add payments. Budget is now Rs 90,000.`));
    const ids = diff.changes.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
