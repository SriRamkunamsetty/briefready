import type { Analysis, Status } from './analysis';
import { getDecisions } from './checklist';
import { numberFromWord } from './facts';
import type { Span } from './normalize';
import { DECISION_PATTERNS } from './rules';
import type { DecisionId } from './schema';

/**
 * Scope-change tracking. Clients revise their requests ("also add payments, and a blog"), and
 * the cost of that is usually paid by whoever builds it. This compares the analysis of the
 * earlier request with the analysis of the revised one, entirely in the browser with no new AI
 * call, and says what changed, quoting the client's words from each version.
 *
 * Two independent sources feed it: the status of each decision (did "budget" go from Missing
 * to Confirmed?) and a rule scan of every value in each text (which features, pages, amounts
 * and dates appear in one version but not the other?). Neither decides what a change means;
 * the output is a list of facts with quotes, and one plain alert when scope was added.
 */

export type ChangeKind =
  | 'scope-added'
  | 'scope-removed'
  | 'value-changed'
  | 'value-added'
  | 'value-removed'
  | 'now-confirmed'
  | 'no-longer-confirmed'
  | 'conflict-new'
  | 'conflict-resolved';

export interface Cited {
  quote: string;
  /** Offsets into the text of the version this quote comes from. */
  span: Span;
}

export interface Change {
  id: string;
  kind: ChangeKind;
  decisionId: DecisionId | null;
  label: string;
  before: Cited[];
  after: Cited[];
  note: string;
}

export interface Diff {
  identical: boolean;
  changes: Change[];
  /** True when something was added to the scope (features, pages). */
  scopeAdded: boolean;
  /** Plain-language alert, or null. */
  alert: string | null;
  statusChange: Record<Status, number>;
}

/** Decisions whose value is one thing: a new value replaces the old one. */
const SINGLE_VALUE: DecisionId[] = ['budget', 'deadline', 'revisions'];
/** Decisions whose terms add up: a new term widens the scope. */
const SCOPE: DecisionId[] = ['pages', 'features'];

const STATUSES: Status[] = ['confirmed', 'unclear', 'missing', 'needs_review'];

interface Term {
  key: string;
  cited: Cited;
}

const MULTIPLIER: Array<[RegExp, number]> = [
  [/^(?:k|thousand)\b/u, 1_000],
  [/^(?:l|lakhs?|lacs?)\b/u, 100_000],
  [/^(?:cr|crores?)\b/u, 10_000_000],
  [/^(?:m|million)\b/u, 1_000_000],
];

/** One key per meaning: "Rs 30,000", "₹30000" and "30,000 rupees" are the same amount. */
function normalise(decision: DecisionId, raw: string): string {
  const text = raw.toLowerCase().replace(/\s+/gu, ' ').trim();
  if (decision === 'budget') {
    const match = /(\d[\d,]*(?:\.\d+)?)\s?([a-z]*)/u.exec(text);
    if (match) {
      let value = Number(match[1].replace(/,/gu, ''));
      const unit = MULTIPLIER.find(([pattern]) => pattern.test(match[2]));
      if (unit) value *= unit[1];
      if (Number.isFinite(value)) return `amount:${value}`;
    }
  }
  const words = text.split(' ');
  const first = numberFromWord(words[0]);
  if (first !== undefined) words[0] = String(first);
  return words.join(' ').replace(/[.,;:!?]+$/u, '');
}

/** Every distinct value a decision shows in the text, first occurrence of each. */
function terms(text: string, decision: DecisionId): Term[] {
  const found = new Map<string, Term>();
  for (const source of DECISION_PATTERNS[decision]) {
    const pattern = new RegExp(
      source.source,
      source.flags.includes('g') ? source.flags : `${source.flags}g`,
    );
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      const quote = match[0].trim();
      if (quote.length === 0) continue;
      const key = normalise(decision, quote);
      const previous = found.get(key);
      if (previous === undefined || start < previous.cited.span.start) {
        found.set(key, {
          key,
          cited: { quote, span: { start, end: start + match[0].trimEnd().length } },
        });
      }
    }
  }
  return [...found.values()].sort((a, b) => a.cited.span.start - b.cited.span.start);
}

function labelFor(analysis: Analysis, decision: DecisionId): string {
  return getDecisions(analysis.projectType).find((d) => d.id === decision)?.label ?? decision;
}

function decisionItem(analysis: Analysis, decision: DecisionId) {
  return analysis.items.find((item) => item.decisionId === decision);
}

function citedFromItem(analysis: Analysis, decision: DecisionId): Cited[] {
  const item = decisionItem(analysis, decision);
  if (!item || item.quote === null) return [];
  return item.spans.map((span) => ({ quote: analysis.text.slice(span.start, span.end), span }));
}

export function compareAnalyses(before: Analysis, after: Analysis): Diff {
  const changes: Change[] = [];
  const push = (change: Omit<Change, 'id'>) =>
    changes.push({ ...change, id: `change-${changes.length + 1}` });

  const statusChange = Object.fromEntries(
    STATUSES.map((status) => [status, after.counts[status] - before.counts[status]]),
  ) as Record<Status, number>;

  // 1. Values that appear, change or disappear.
  for (const decision of SINGLE_VALUE) {
    const was = terms(before.text, decision);
    const now = terms(after.text, decision);
    const gone = was.filter((term) => !now.some((other) => other.key === term.key));
    const fresh = now.filter((term) => !was.some((other) => other.key === term.key));
    const label = labelFor(after, decision);
    if (gone.length > 0 && fresh.length > 0) {
      push({
        kind: 'value-changed',
        decisionId: decision,
        label,
        before: gone.map((t) => t.cited),
        after: fresh.map((t) => t.cited),
        note: `${label} changed between the two versions.`,
      });
    } else if (fresh.length > 0) {
      push({
        kind: 'value-added',
        decisionId: decision,
        label,
        before: [],
        after: fresh.map((t) => t.cited),
        note: `${label} is stated now. The earlier version gave no value.`,
      });
    } else if (gone.length > 0) {
      push({
        kind: 'value-removed',
        decisionId: decision,
        label,
        before: gone.map((t) => t.cited),
        after: [],
        note: `${label} is no longer stated.`,
      });
    }
  }

  // 2. Scope that was added or dropped.
  for (const decision of SCOPE) {
    const was = terms(before.text, decision);
    const now = terms(after.text, decision);
    const label = labelFor(after, decision);
    const fresh = now.filter((term) => !was.some((other) => other.key === term.key));
    const gone = was.filter((term) => !now.some((other) => other.key === term.key));
    if (fresh.length > 0) {
      push({
        kind: 'scope-added',
        decisionId: decision,
        label,
        before: [],
        after: fresh.map((t) => t.cited),
        note: `New in the revised request: ${fresh.map((t) => `"${t.cited.quote}"`).join(', ')}.`,
      });
    }
    if (gone.length > 0) {
      push({
        kind: 'scope-removed',
        decisionId: decision,
        label,
        before: gone.map((t) => t.cited),
        after: [],
        note: `No longer in the revised request: ${gone.map((t) => `"${t.cited.quote}"`).join(', ')}.`,
      });
    }
  }

  // 3. Contradictions that appeared or were settled.
  const beforeConflicts = new Set(before.conflicts.map((c) => c.id));
  const afterConflicts = new Set(after.conflicts.map((c) => c.id));
  for (const conflict of after.conflicts) {
    if (beforeConflicts.has(conflict.id)) continue;
    push({
      kind: 'conflict-new',
      decisionId: conflict.decisionId,
      label: conflict.label,
      before: [],
      after: conflict.sides.map((side) => ({
        quote: side.quote,
        span: { start: side.start, end: side.end },
      })),
      note: `The revised request now contradicts itself on ${conflict.label.toLowerCase()}.`,
    });
  }
  for (const conflict of before.conflicts) {
    if (afterConflicts.has(conflict.id)) continue;
    push({
      kind: 'conflict-resolved',
      decisionId: conflict.decisionId,
      label: conflict.label,
      before: conflict.sides.map((side) => ({
        quote: side.quote,
        span: { start: side.start, end: side.end },
      })),
      after: citedFromItem(after, conflict.decisionId),
      note: `The contradiction about ${conflict.label.toLowerCase()} is gone.`,
    });
  }

  // 4. Decisions whose status moved across the line between confirmed and not confirmed.
  for (const item of before.items) {
    if (item.kind !== 'decision' || item.decisionId === undefined) continue;
    const next = decisionItem(after, item.decisionId);
    if (!next) continue;
    const label = labelFor(after, item.decisionId);
    const wasConfirmed = item.status === 'confirmed';
    const isConfirmed = next.status === 'confirmed';
    if (!wasConfirmed && isConfirmed) {
      push({
        kind: 'now-confirmed',
        decisionId: item.decisionId,
        label,
        before: citedFromItem(before, item.decisionId),
        after: citedFromItem(after, item.decisionId),
        note: `${label} was ${item.status === 'missing' ? 'missing' : 'unclear'} and is now confirmed.`,
      });
    } else if (wasConfirmed && !isConfirmed) {
      push({
        kind: 'no-longer-confirmed',
        decisionId: item.decisionId,
        label,
        before: citedFromItem(before, item.decisionId),
        after: citedFromItem(after, item.decisionId),
        note: `${label} was confirmed and no longer is: ${next.status === 'missing' ? 'it is not stated' : 'it is unclear or contradicted'}.`,
      });
    }
  }

  const scopeAdded = changes.some((change) => change.kind === 'scope-added');
  const moved = (decision: DecisionId) =>
    changes.some(
      (change) =>
        change.decisionId === decision &&
        (change.kind === 'value-changed' || change.kind === 'value-added'),
    );
  const stated = (decision: DecisionId) => terms(after.text, decision).length > 0;
  let alert: string | null = null;
  if (scopeAdded) {
    const budgetMoved = moved('budget');
    const deadlineMoved = moved('deadline');
    if (!stated('budget') && !stated('deadline')) {
      alert =
        'New scope was added, and the request states no budget or deadline, so the effect on cost and time cannot be checked. Ask for both.';
    } else if (!budgetMoved && !deadlineMoved) {
      alert =
        'New scope was added, but the budget and the deadline did not change. Ask the client whether they should.';
    } else if (!budgetMoved) {
      alert =
        'New scope was added and the deadline changed, but the budget did not. Ask whether it should.';
    } else if (!deadlineMoved) {
      alert =
        'New scope was added and the budget changed, but the deadline did not. Ask whether it should.';
    } else {
      alert =
        'New scope was added, and both the budget and the deadline changed. Check that they match the new scope.';
    }
  }

  return {
    identical: before.text === after.text,
    changes,
    scopeAdded,
    alert,
    statusChange,
  };
}
