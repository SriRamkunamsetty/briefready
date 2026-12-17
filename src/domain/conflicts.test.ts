import { describe, expect, it } from 'vitest';
import { findConflicts } from './conflicts';

function ids(text: string): string[] {
  return findConflicts(text).map((conflict) => conflict.decisionId);
}

describe('findConflicts: what it flags', () => {
  it.each([
    ['budget', 'Our budget is Rs 20,000. Actually we can pay Rs 80,000 in total.'],
    ['budget', 'Budget is 20k. We will spend about 1.5 lakh overall.'],
    ['budget', 'Budget is Rs 20-25k. Our total cost is Rs 2,00,000.'],
    ['deadline', 'We need it by 10 Dec. The launch is in January.'],
    ['deadline', 'Please deliver by 5 March. Deadline is 20 April.'],
    ['deadline', 'Needed by Dec 10. Must be ready by Dec 24.'],
    ['pages', 'We need 3 pages. Also the site should have 10 pages.'],
    ['pages', 'Five screens please. Wait, make it twelve screens.'],
    ['revisions', 'Two rounds of revisions are fine. Unlimited revisions please.'],
    ['revisions', '2 rounds of revisions. Later: 6 revisions.'],
  ])('%s: %s', (decision, text) => {
    expect(ids(text)).toEqual([decision]);
  });

  it('returns both exact sentences with offsets, and a question naming them', () => {
    const text = 'Hello. Our budget is Rs. 20,000. We could stretch to Rs. 80,000 total.';
    const [conflict] = findConflicts(text);
    expect(conflict.sides.map((side) => side.quote)).toEqual([
      'Our budget is Rs. 20,000',
      'We could stretch to Rs. 80,000 total',
    ]);
    for (const side of conflict.sides) {
      expect(text.slice(side.start, side.end)).toBe(side.quote);
    }
    expect(conflict.question).toBe(
      'You mention both "Our budget is Rs. 20,000" and "We could stretch to Rs. 80,000 total". Which one is the budget?',
    );
    expect(conflict.label).toBe('Budget');
    expect(conflict.id).toBe('conflict-budget');
  });

  it('reports several decisions, in the order the request states them', () => {
    const text =
      'We need it by 10 Dec. Budget is Rs 20,000. Please deliver by 20 Jan. Budget is Rs 90,000.';
    expect(ids(text)).toEqual(['deadline', 'budget']);
  });
});

describe('findConflicts: what it leaves alone', () => {
  it.each([
    ['one range in a single sentence', 'Budget is Rs 20,000-25,000.'],
    ['the same amount written two ways', 'Budget Rs 20,000. In short, 20k is the cost.'],
    ['a ceiling above the target', 'Budget is Rs 20,000. We can go up to 50k max.'],
    ['a floor below the target', 'Budget is Rs 50,000. Minimum spend would be 20k.'],
    ['overlapping ranges', 'Budget 20-25k. Our cost range is 22-30k.'],
    ['a recurring fee next to a budget', 'Hosting is Rs 5,000 per month. Budget is Rs 50,000.'],
    ['an advance next to a budget', 'Advance Rs 5,000. Total budget Rs 50,000.'],
    ['a start date next to a deadline', 'We will start on 10 Dec. Need it by 20 Jan.'],
    ['a content hand-over date', 'We need it by 10 Dec. Content by 15 Dec.'],
    ['the same date written twice', 'Need it by 10 Dec. Ideally ready by 10 December.'],
    ['a month and a day in the same month', 'Launch in December. Deadline is 10 Dec.'],
    ['two dates in one sentence', 'Deliver between 10 Dec and 15 Dec.'],
    ['the verb may', 'We may need it in a hurry. Deadline is 10 Dec.'],
    ['the same page count twice', 'We need 5 pages. Yes, five pages.'],
    ['a page range', 'About 3-5 pages. We need 4 pages.'],
    ['unrelated numbers', 'We have 20 products and 3 categories. Budget is Rs 20,000.'],
    ['nothing at all', 'Build a modern website quickly'],
    ['an empty request', ''],
  ])('%s', (_label, text) => {
    expect(findConflicts(text)).toEqual([]);
  });
});
