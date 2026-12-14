import { describe, expect, it } from 'vitest';
import { canonicalize, normalizeWithMap } from './normalize';

describe('canonicalize', () => {
  it('uses NFC and LF line endings and strips control characters', () => {
    expect(canonicalize('é\r\nx\u0007y')).toBe('é\nxy');
  });
});

describe('normalizeWithMap', () => {
  it('folds curly quotes, dashes, case and ellipsis', () => {
    expect(normalizeWithMap('It’s “BIG” – ok…').text).toBe('it\'s "big" - ok...');
  });

  it('collapses whitespace runs to one space and maps them to the run start', () => {
    const n = normalizeWithMap('a \n\t b');
    expect(n.text).toBe('a b');
    expect(n.starts[1]).toBe(1);
    expect(n.ends[1]).toBe(5);
  });

  it('drops zero-width characters and leading whitespace', () => {
    expect(normalizeWithMap('  a​b').text).toBe('ab');
  });

  it('maps characters back to original offsets for astral characters', () => {
    const n = normalizeWithMap('\u{1F600}x');
    expect(n.text).toBe('\u{1F600}x');
    expect(n.starts).toEqual([0, 2]);
    expect(n.ends).toEqual([2, 3]);
  });
});
