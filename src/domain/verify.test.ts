import { describe, expect, it } from 'vitest';
import { anyOverlap, prepareSource, spansOverlap, verifyQuote } from './verify';

const REQUEST = 'Build a modern website quickly';

describe('verifyQuote', () => {
  const source = prepareSource(REQUEST);

  it('finds an exact quote and returns original offsets', () => {
    const result = verifyQuote('modern', source);
    expect(result).toMatchObject({ ok: true, spans: [{ start: 8, end: 14 }] });
  });

  it('ignores case, curly quotes, extra spaces and line breaks', () => {
    const s = prepareSource('We need the “Client   Portal”\nby Friday.');
    expect(verifyQuote('"client portal" by friday', s).ok).toBe(true);
    expect(verifyQuote('the "Client Portal"', s).ok).toBe(true);
  });

  it('supports ellipsis quotes with ordered segments', () => {
    const result = verifyQuote('Build a ... website', source);
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.spans).toHaveLength(2);
  });

  it('requires segments to appear in order', () => {
    expect(verifyQuote('website ... Build', source)).toEqual({ ok: false, reason: 'not_found' });
  });

  it('rejects text that is not in the request', () => {
    expect(verifyQuote('five pages', source)).toEqual({ ok: false, reason: 'not_found' });
  });

  it('never accepts near matches', () => {
    expect(verifyQuote('modren', source)).toEqual({ ok: false, reason: 'not_found' });
  });

  it('rejects empty, tiny and oversized quotes', () => {
    expect(verifyQuote('   ', source)).toEqual({ ok: false, reason: 'empty' });
    expect(verifyQuote('a', source)).toEqual({ ok: false, reason: 'too_short' });
    expect(verifyQuote('...', source)).toEqual({ ok: false, reason: 'too_short' });
    expect(verifyQuote('x'.repeat(301), source)).toEqual({ ok: false, reason: 'too_long' });
  });

  it('rejects a quote that spans most of a longer request', () => {
    const long = 'I would like a website for my bakery with a menu page and an order form please.';
    const s = prepareSource(long);
    expect(verifyQuote(long, s)).toEqual({ ok: false, reason: 'too_broad' });
    expect(verifyQuote('menu page', s).ok).toBe(true);
  });

  it('works with Hinglish and non-Latin text', () => {
    const s = prepareSource('website chahiye by Monday, हिंदी me bhi');
    expect(verifyQuote('chahiye by monday', s).ok).toBe(true);
    expect(verifyQuote('हिंदी', s).ok).toBe(true);
  });
});

describe('span helpers', () => {
  it('detects overlap but not adjacency', () => {
    expect(spansOverlap({ start: 0, end: 5 }, { start: 4, end: 8 })).toBe(true);
    expect(spansOverlap({ start: 0, end: 5 }, { start: 5, end: 8 })).toBe(false);
    expect(
      anyOverlap(
        [{ start: 0, end: 2 }],
        [
          { start: 9, end: 10 },
          { start: 1, end: 3 },
        ],
      ),
    ).toBe(true);
  });
});
