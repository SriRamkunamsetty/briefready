import type { Analysis, Item, Question } from './analysis';
import { getDecision } from './checklist';
import {
  BRIEF_FIELD_IDS,
  DECISION_IDS,
  type BriefFieldId,
  type DecisionId,
  type ProjectType,
} from './schema';

/** Where a brief line came from: shown next to every field so authorship stays visible. */
export type Provenance = 'request' | 'reply' | 'edited' | 'tbc';

export interface BriefField {
  id: BriefFieldId;
  label: string;
  /** Null means "To be confirmed". */
  value: string | null;
  provenance: Provenance;
  /** The client's words behind the value, when it came from the request or a reply. */
  quote: string | null;
}

export const TO_BE_CONFIRMED = 'To be confirmed';

const FIXED_LABELS: Record<Exclude<BriefFieldId, DecisionId>, string> = {
  deliverables: 'Deliverables',
  style: 'Style',
  responsibilities: 'Responsibilities',
  constraints: 'Constraints',
};

export function fieldLabel(type: ProjectType, id: BriefFieldId): string {
  return (DECISION_IDS as readonly string[]).includes(id)
    ? getDecision(type, id as DecisionId).label
    : FIXED_LABELS[id as keyof typeof FIXED_LABELS];
}

/**
 * Confirmed items for one field. A checklist-decision summary ("Contact form and online orders")
 * only fills the field when no specific item already covers it, so lines are not repeated.
 */
function confirmedFor(items: Item[], id: BriefFieldId): Item[] {
  const confirmed = items.filter((item) => item.status === 'confirmed' && item.fieldId === id);
  const specific = confirmed.filter(
    (item) => item.decisionId === undefined || item.decisionId === null,
  );
  return specific.length > 0 ? specific : confirmed;
}

function unique(values: string[]): string[] {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Builds the draft brief from Confirmed items only. Every other field reads
 * "To be confirmed": an Unclear item never fills a field.
 */
export function buildBrief(analysis: Pick<Analysis, 'items' | 'projectType'>): BriefField[] {
  return BRIEF_FIELD_IDS.map((id) => {
    const confirmed = confirmedFor(analysis.items, id);
    const value =
      confirmed.length > 0 ? unique(confirmed.map((item) => item.claim)).join('; ') : null;
    return {
      id,
      label: fieldLabel(analysis.projectType, id),
      value,
      provenance: value === null ? 'tbc' : 'request',
      quote: confirmed.find((item) => item.quote)?.quote ?? null,
    } satisfies BriefField;
  });
}

export function displayValue(field: BriefField): string {
  return field.value === null || field.value.trim() === '' ? TO_BE_CONFIRMED : field.value;
}

/** Deliverables checklist: confirmed work as ticks to deliver, open decisions as ticks to settle. */
export function buildChecklist(fields: BriefField[], items: Item[]): string[] {
  const lines: string[] = [
    ...confirmedFor(items, 'deliverables').map((item) => item.claim),
    ...confirmedFor(items, 'features').map((item) => item.claim),
  ];
  const unique = [...new Set(lines)].map((line) => `[ ] ${line}`);
  for (const field of fields) {
    if (
      field.value === null &&
      field.id !== 'constraints' &&
      field.id !== 'responsibilities' &&
      field.id !== 'style'
    ) {
      unique.push(`[ ] ${field.label}: ${TO_BE_CONFIRMED}`);
    }
  }
  return unique;
}

export function formatBriefPlain(fields: BriefField[], checklist: string[]): string {
  const lines = ['PROJECT BRIEF (draft)', ''];
  for (const field of fields) lines.push(`${field.label}: ${displayValue(field)}`);
  lines.push('', 'CHECKLIST', ...checklist);
  return lines.join('\n');
}

export function formatBriefMarkdown(fields: BriefField[], checklist: string[]): string {
  const lines = ['# Project brief (draft)', '', '| Field | Value |', '| --- | --- |'];
  for (const field of fields) {
    lines.push(`| ${field.label} | ${displayValue(field).replace(/\|/g, '\\|')} |`);
  }
  lines.push('', '## Checklist', '', ...checklist.map((line) => `- ${line}`));
  return lines.join('\n');
}

/** Plain text that pastes cleanly into WhatsApp or SMS. */
export function formatQuestionsPlain(questions: Question[]): string {
  if (questions.length === 0) return '';
  return [
    'Hi! Before I start, a few quick questions:',
    '',
    ...questions.map((question, index) => `${index + 1}. ${question.text}`),
    '',
    'Thanks!',
  ].join('\n');
}

export function formatQuestionsMarkdown(questions: Question[]): string {
  if (questions.length === 0) return '';
  return [
    'Hi, before I start I need to confirm a few points:',
    '',
    ...questions.map((question, index) => `${index + 1}. **${question.text}**`),
    '',
    'Thank you!',
  ].join('\n');
}

/**
 * Applies a user's edit to one field. Clearing a field returns it to "To be confirmed";
 * anything else is labelled as written by the user and no longer shows the client's quote.
 */
export function editField(fields: BriefField[], id: BriefFieldId, value: string): BriefField[] {
  return fields.map((field) => {
    if (field.id !== id) return field;
    return value.trim() === ''
      ? { ...field, value: null, provenance: 'tbc', quote: null }
      : { ...field, value, provenance: 'edited', quote: null };
  });
}
