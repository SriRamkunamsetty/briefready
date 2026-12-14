import { describe, expect, it } from 'vitest';
import { describeFact, extractFacts, unsupportedFacts } from './facts';

describe('extractFacts', () => {
  it('reads digits, number words, scaled amounts, months and weekdays', () => {
    const facts = extractFacts('five pages, ₹20,000 or 2k, by 15 Dec, Friday, tomorrow, 5 lakh');
    expect(facts).toContain('n:5');
    expect(facts).toContain('n:20000');
    expect(facts).toContain('n:2000');
    expect(facts).toContain('n:500000');
    expect(facts).toContain('m:dec');
    expect(facts).toContain('d:fri');
    expect(facts).toContain('r:tomorrow');
  });
});

describe('unsupportedFacts', () => {
  it('accepts claims whose numbers appear in a source', () => {
    expect(unsupportedFacts('5 pages', ['We need five pages'])).toEqual([]);
  });

  it('flags a budget the client never gave', () => {
    expect(unsupportedFacts('Budget: 50,000', ['Build a modern website'])).toEqual(['n:50000']);
  });

  it('accepts support from any of several sources', () => {
    expect(unsupportedFacts('Deadline: 20 Dec', ['no date here', 'ready by 20 Dec'])).toEqual([]);
  });

  it('flags an invented month', () => {
    expect(unsupportedFacts('Due 3 March', ['finish by 3'])).toEqual(['m:mar']);
  });

  it('describes facts for messages', () => {
    expect(describeFact('n:15')).toBe('15');
  });
});
