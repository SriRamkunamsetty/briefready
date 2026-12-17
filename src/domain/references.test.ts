import { describe, expect, it } from 'vitest';
import { scanReferences } from './references';
import { scanVague } from './rules';

const terms = (text: string) => scanReferences(text).map((hit) => hit.term);

describe('scanReferences', () => {
  it.each([
    ['We want an app like Swiggy for our village.', 'like Swiggy'],
    ['Something similar to Airbnb but for farms.', 'similar to Airbnb'],
    ['Make it inspired by Netflix.', 'inspired by Netflix'],
    ['It should be the same as Zomato.', 'same as Zomato'],
    ['Zomato style ordering please', 'Zomato style'],
    ['Uber-like booking', 'Uber-like'],
    ['Swiggy jaisa app chahiye', 'Swiggy jaisa'],
    ['Hume Swiggy jaisa app chahiye', 'Swiggy jaisa'],
    ['A clone of Instagram', 'clone of Instagram'],
  ])('flags %s', (text, expected) => {
    expect(terms(text)).toContain(expected);
  });

  it('flags a capitalised unknown product after "like"', () => {
    expect(terms('We want something like Acme for our shop.')).toContain('like Acme');
  });

  it('does not flag ordinary uses of "like"', () => {
    expect(terms('I would like a simple site. It should look like the logo, clean.')).toEqual([]);
    expect(terms('Launch like Monday or Friday')).toEqual([]);
    expect(terms('Similar to this, but in English')).toEqual([]);
  });

  it('records exact offsets that match the text', () => {
    const text = 'Build an app like Swiggy today.';
    const [hit] = scanReferences(text);
    expect(text.slice(hit.start, hit.end)).toBe(hit.term);
  });

  it('asks which screens and features are wanted and which are out', () => {
    const [hit] = scanReferences('like Swiggy');
    expect(hit.question).toContain('Swiggy');
    expect(hit.question).toContain('out of scope');
    expect(hit.decisions).toEqual(['features']);
  });

  it('is part of the vague scan and does not overlap other hits', () => {
    const hits = scanVague('We need an app like Swiggy, modern and fast.');
    expect(hits.some((hit) => hit.kind === 'reference')).toBe(true);
    for (let i = 1; i < hits.length; i += 1) {
      expect(hits[i].start).toBeGreaterThanOrEqual(hits[i - 1].end);
    }
  });
});
