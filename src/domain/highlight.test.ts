import { describe, expect, it } from 'vitest';
import { buildAnalysis } from './analysis';
import { EXAMPLE_MODEL_OUTPUT, EXAMPLE_REQUEST } from './fixtures';
import { buildSegments, marksFromAnalysis } from './highlight';

describe('buildSegments', () => {
  it('returns one plain segment when there are no marks', () => {
    expect(buildSegments('hello', [])).toEqual([
      { text: 'hello', start: 0, end: 5, kind: null, markIds: [] },
    ]);
  });

  it('splits text around a mark and loses no characters', () => {
    const text = 'Build a modern site';
    const segments = buildSegments(text, [{ id: 'a', start: 8, end: 14, kind: 'vague' }]);
    expect(segments.map((s) => [s.text, s.kind])).toEqual([
      ['Build a ', null],
      ['modern', 'vague'],
      [' site', null],
    ]);
    expect(segments.map((s) => s.text).join('')).toBe(text);
  });

  it('lets the more cautious mark win an overlap but keeps every id', () => {
    const segments = buildSegments('abcdef', [
      { id: 'ok', start: 0, end: 6, kind: 'confirmed' },
      { id: 'maybe', start: 2, end: 4, kind: 'unclear' },
    ]);
    expect(segments.map((s) => [s.text, s.kind, s.markIds])).toEqual([
      ['ab', 'confirmed', ['ok']],
      ['cd', 'unclear', ['ok', 'maybe']],
      ['ef', 'confirmed', ['ok']],
    ]);
  });

  it('merges neighbouring stretches that look the same', () => {
    const segments = buildSegments('abcd', [
      { id: 'x', start: 0, end: 2, kind: 'confirmed' },
      { id: 'x', start: 2, end: 4, kind: 'confirmed' },
    ]);
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ text: 'abcd', kind: 'confirmed' });
  });

  it('clamps out-of-range marks and ignores empty ones', () => {
    const segments = buildSegments('abc', [
      { id: 'a', start: -5, end: 99, kind: 'unclear' },
      { id: 'b', start: 2, end: 2, kind: 'vague' },
    ]);
    expect(segments).toHaveLength(1);
    expect(segments[0].text).toBe('abc');
  });
});

describe('marksFromAnalysis', () => {
  it('highlights confirmed words and vague terms but not Missing items', () => {
    const analysis = buildAnalysis({ text: EXAMPLE_REQUEST, model: EXAMPLE_MODEL_OUTPUT });
    const segments = buildSegments(analysis.text, marksFromAnalysis(analysis));
    expect(segments.map((s) => s.text).join('')).toBe(EXAMPLE_REQUEST);
    expect(segments.find((s) => s.text === 'modern')?.kind).toBe('unclear');
    expect(segments.find((s) => s.text === 'quickly')?.kind).toBe('unclear');
    expect(segments.some((s) => s.kind === 'confirmed' && s.text.includes('Build'))).toBe(true);
  });
});
