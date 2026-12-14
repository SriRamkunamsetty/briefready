import { describe, expect, it } from 'vitest';
import { buildAnalysis } from './analysis';
import {
  TO_BE_CONFIRMED,
  buildBrief,
  buildChecklist,
  displayValue,
  editField,
  formatBriefMarkdown,
  formatBriefPlain,
  formatQuestionsMarkdown,
  formatQuestionsPlain,
} from './brief';
import {
  BAKERY_MODEL_OUTPUT,
  BAKERY_REQUEST,
  EXAMPLE_MODEL_OUTPUT,
  EXAMPLE_REQUEST,
} from './fixtures';

const example = buildAnalysis({ text: EXAMPLE_REQUEST, model: EXAMPLE_MODEL_OUTPUT });
const bakery = buildAnalysis({ text: BAKERY_REQUEST, model: BAKERY_MODEL_OUTPUT });

describe('buildBrief', () => {
  it('fills a field only from Confirmed items', () => {
    const fields = buildBrief(example);
    const deliverables = fields.find((field) => field.id === 'deliverables');
    expect(deliverables).toMatchObject({ provenance: 'request', quote: 'Build a ... website' });
    expect(deliverables?.value).toBeTruthy();
  });

  it('keeps Unclear and Missing material out: style and deadline read To be confirmed', () => {
    const fields = buildBrief(example);
    for (const id of ['style', 'deadline', 'budget', 'pages']) {
      const field = fields.find((candidate) => candidate.id === id);
      expect(field).toMatchObject({ value: null, provenance: 'tbc', quote: null });
      expect(field && displayValue(field)).toBe(TO_BE_CONFIRMED);
    }
  });

  it('never contains a word from an Unclear item', () => {
    const plain = formatBriefPlain(buildBrief(example), []);
    expect(plain.toLowerCase()).not.toContain('modern');
    expect(plain.toLowerCase()).not.toContain('quickly');
  });

  it('fills decision fields when both checks agreed', () => {
    const fields = buildBrief(bakery);
    expect(fields.find((field) => field.id === 'deadline')?.value).toBeTruthy();
    expect(fields.find((field) => field.id === 'budget')?.value).toContain('40,000');
    expect(fields.find((field) => field.id === 'hosting')?.value).toBeNull();
  });

  it('uses project-type wording for labels', () => {
    expect(buildBrief(example).find((field) => field.id === 'pages')?.label).toMatch(/page/i);
  });
});

describe('displayValue', () => {
  it('shows To be confirmed for null and blank values', () => {
    const base = { id: 'budget', label: 'Budget', provenance: 'edited', quote: null } as const;
    expect(displayValue({ ...base, value: null })).toBe(TO_BE_CONFIRMED);
    expect(displayValue({ ...base, value: '   ' })).toBe(TO_BE_CONFIRMED);
    expect(displayValue({ ...base, value: 'Rs 40,000' })).toBe('Rs 40,000');
  });
});

describe('buildChecklist', () => {
  it('lists confirmed work first and open decisions as To be confirmed', () => {
    const fields = buildBrief(example);
    const lines = buildChecklist(fields, example.items);
    expect(lines[0]).toMatch(/^\[ \] /);
    expect(lines.some((line) => line.endsWith(`: ${TO_BE_CONFIRMED}`))).toBe(true);
    expect(lines.filter((line) => line.includes('Deadline')).length).toBe(1);
  });

  it('does not list a decision that is already settled', () => {
    const lines = buildChecklist(buildBrief(bakery), bakery.items);
    expect(lines.some((line) => line.includes('Budget:'))).toBe(false);
    expect(lines.some((line) => line.includes('Hosting') && line.endsWith(TO_BE_CONFIRMED))).toBe(
      true,
    );
  });
});

describe('formatting for copy', () => {
  const fields = buildBrief(bakery);
  const checklist = buildChecklist(fields, bakery.items);

  it('formats the brief as plain text', () => {
    const plain = formatBriefPlain(fields, checklist);
    expect(plain.startsWith('PROJECT BRIEF (draft)')).toBe(true);
    expect(plain).toContain(`Hosting and domain: ${TO_BE_CONFIRMED}`);
  });

  it('does not repeat a decision summary next to the specific features it summarises', () => {
    const features = buildBrief(bakery).find((field) => field.id === 'features');
    expect(features?.value).toBe('A contact form; Online orders');
  });

  it('formats the brief as a Markdown table and escapes pipes', () => {
    const withPipe = fields.map((field) =>
      field.id === 'constraints' ? { ...field, value: 'a | b' } : field,
    );
    const md = formatBriefMarkdown(withPipe, checklist);
    expect(md).toContain('| Field | Value |');
    expect(md).toContain('a \\| b');
    expect(md).toContain('## Checklist');
  });

  it('formats client questions for WhatsApp and Markdown, and is empty with no questions', () => {
    const plain = formatQuestionsPlain(example.questions);
    expect(plain).toContain('1. ');
    expect(plain).not.toContain('**');
    expect(formatQuestionsMarkdown(example.questions)).toContain('1. **');
    expect(formatQuestionsPlain([])).toBe('');
    expect(formatQuestionsMarkdown([])).toBe('');
  });
});

describe('editField', () => {
  it('marks an edited field as written by the user and drops the quote', () => {
    const next = editField(buildBrief(bakery), 'budget', 'Rs 45,000');
    expect(next.find((f) => f.id === 'budget')).toMatchObject({
      value: 'Rs 45,000',
      provenance: 'edited',
      quote: null,
    });
  });

  it('returns a cleared field to To be confirmed and leaves others alone', () => {
    const before = buildBrief(bakery);
    const next = editField(before, 'budget', '   ');
    expect(next.find((f) => f.id === 'budget')).toMatchObject({ value: null, provenance: 'tbc' });
    expect(next.find((f) => f.id === 'deadline')).toEqual(before.find((f) => f.id === 'deadline'));
    expect(before.find((f) => f.id === 'budget')?.provenance).toBe('request');
  });
});
