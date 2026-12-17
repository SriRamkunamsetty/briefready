import { numberFromWord } from './facts';
import type { Span } from './normalize';

/**
 * Contradiction detector. When a request states two different values for the same decision
 * (two budgets, two dates, two page counts), a brief cannot honestly confirm either one. The
 * detector finds such pairs with fixed patterns and returns both exact quotes, so the person
 * can see the clash and ask which one applies.
 *
 * It is deliberately cautious. It only compares values in different sentences, only looks at
 * sentences that read as being about the decision (a budget word, a deadline word), skips
 * amounts that are plainly something else (per month, an advance, a deposit) and dates that
 * belong to something else (a meeting, the content hand-over). It states a *possible*
 * conflict as a question; it never decides which side is right.
 */

export type ConflictDecision = 'budget' | 'deadline' | 'pages' | 'revisions';

export interface ConflictSide extends Span {
  /** The client's sentence, word for word. */
  quote: string;
}

export interface Conflict {
  id: string;
  decisionId: ConflictDecision;
  label: string;
  sides: [ConflictSide, ConflictSide];
  reason: string;
  question: string;
}

const LABEL: Record<ConflictDecision, string> = {
  budget: 'Budget',
  deadline: 'Deadline',
  pages: 'Pages',
  revisions: 'Revisions',
};

const MAX_SIDE_CHARS = 200;

/* ---------- sentences ---------- */

const ABBREVIATIONS = 'rs|inr|mr|mrs|ms|dr|vs|approx|no|e\\.g|i\\.e|etc';
const BREAK = new RegExp(`(?<!\\b(?:${ABBREVIATIONS}))[.!?]+(?=\\s|$)|\\n+`, 'giu');

/** Sentence spans, trimmed. "Rs. 20,000" does not end a sentence. */
function sentences(text: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  const push = (end: number) => {
    let s = start;
    let e = end;
    while (s < e && /\s/u.test(text[s])) s += 1;
    while (e > s && /\s/u.test(text[e - 1])) e -= 1;
    if (e > s) spans.push({ start: s, end: e });
  };
  for (const match of text.matchAll(BREAK)) {
    push(match.index ?? 0);
    start = (match.index ?? 0) + match[0].length;
  }
  push(text.length);
  return spans;
}

/* ---------- budget ---------- */

interface Interval {
  low: number;
  high: number;
}

/** A budget figure, and whether its sentence calls it a ceiling or a floor. */
interface Amount extends Interval {
  bound: 'upper' | 'lower' | null;
}

const UPPER_BOUND =
  /\b(?:max(?:imum)?|up ?to|at most|under|below|within|not more than|no more than|limit|cap)\b|\bke andar\b/iu;
const LOWER_BOUND = /\b(?:min(?:imum)?|at least|starting|not less than|no less than|from)\b/iu;

const SUFFIX = '(k|l|lakhs?|lacs?|cr|crores?|thousand|million)';
const NUMBER = '(\\d[\\d,]*(?:\\.\\d+)?)';
const RANGE_TO = '(?:\\s?(?:-|–|to)\\s?' + NUMBER + ')?';
const CURRENCY = '(?:\\u20B9|rs\\.?|inr|\\$|usd|eur|\\u20AC|\\u00A3)';
const AMOUNT_PATTERNS: RegExp[] = [
  new RegExp(`${CURRENCY}\\s?${NUMBER}${RANGE_TO}(?:\\s?${SUFFIX}\\b)?`, 'giu'),
  new RegExp(`(?<![\\w.])${NUMBER}${RANGE_TO}\\s?${SUFFIX}\\b`, 'giu'),
  new RegExp(`(?<![\\w.])${NUMBER}\\s?(?:rupees|rs|inr|usd|dollars|euros)\\b`, 'giu'),
];
const BUDGET_CUE =
  /\b(?:budget|cost|price|pay|paying|spend|afford|max(?:imum)?|limit|total|charges?|quote|rates?|amount|investment|range)\b|\bke andar\b/iu;
const NOT_THE_BUDGET =
  /\b(?:per|each|every|monthly|yearly|annual(?:ly)?|advance|deposit|instal+ments?|emi|upfront|token|hosting|domain|renewal|fee|fees)\b|\/\s?(?:month|year|mo|yr)\b/iu;

function factor(suffix: string | undefined): number {
  if (!suffix) return 1;
  const s = suffix.toLowerCase();
  if (s === 'k' || s === 'thousand') return 1_000;
  if (s.startsWith('l')) return 100_000;
  if (s.startsWith('cr')) return 10_000_000;
  return 1_000_000;
}

function amountValue(raw: string): number {
  return Number(raw.replace(/,/g, ''));
}

function amountsIn(sentence: string): Interval[] {
  const found: Interval[] = [];
  const claimed: Span[] = [];
  for (const pattern of AMOUNT_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of sentence.matchAll(pattern)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (claimed.some((span) => start < span.end && span.start < end)) continue;
      const first = match[1];
      const second = pattern === AMOUNT_PATTERNS[2] ? undefined : match[2];
      const suffix = pattern === AMOUNT_PATTERNS[2] ? undefined : match[3];
      if (first === undefined) continue;
      const scale = factor(suffix);
      const low = amountValue(first) * scale;
      const high = second === undefined ? low : amountValue(second) * scale;
      if (!Number.isFinite(low) || !Number.isFinite(high)) continue;
      claimed.push({ start, end });
      found.push({ low: Math.min(low, high), high: Math.max(low, high) });
    }
  }
  return found;
}

function hasCurrency(sentence: string): boolean {
  return new RegExp(`${CURRENCY}\\s?\\d|\\d\\s?(?:rupees|rs|inr|usd|dollars|euros)\\b`, 'iu').test(
    sentence,
  );
}

/* ---------- dates ---------- */

interface DateValue {
  month: number;
  day: number | null;
}

const MONTH_NAMES =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const MONTH_INDEX = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

function monthNumber(name: string): number {
  return MONTH_INDEX.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

const DAY_MONTH = new RegExp(
  `\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTH_NAMES})\\b`,
  'giu',
);
const MONTH_DAY = new RegExp(`\\b(${MONTH_NAMES})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'giu');
const MONTH_ONLY = new RegExp(
  `\\b(?:in|by|before|until|during|end of|early|mid|late)\\s+(?:the\\s+)?(?:month of\\s+)?(${MONTH_NAMES})\\b(?!\\.?\\s+\\d)`,
  'giu',
);
const DEADLINE_CUE =
  /\b(?:need|needs|needed|deadline|due|deliver(?:y|ed)?|ready|launch(?:ed)?|live|go[- ]live|complete(?:d)?|finish(?:ed)?|done|release|hand ?over|by|before|until)\b/iu;
const NOT_THE_DEADLINE =
  /\b(?:start|starting|begin|kick-?off|meeting|call|event|festival|wedding|birthday|anniversary|trip|holiday|vacation|exam|sale|content|photos?|images?|logo|assets?|text|copy|feedback|payment|advance|invoice|review|approval|material|send|sending)\b/iu;

function datesIn(sentence: string): DateValue[] {
  const found: DateValue[] = [];
  const claimed: Span[] = [];
  const take = (start: number, end: number, value: DateValue) => {
    if (claimed.some((span) => start < span.end && span.start < end)) return;
    if (value.month < 1 || (value.day !== null && (value.day < 1 || value.day > 31))) return;
    claimed.push({ start, end });
    found.push(value);
  };
  for (const match of sentence.matchAll(DAY_MONTH)) {
    const start = match.index ?? 0;
    take(start, start + match[0].length, { month: monthNumber(match[2]), day: Number(match[1]) });
  }
  for (const match of sentence.matchAll(MONTH_DAY)) {
    const start = match.index ?? 0;
    take(start, start + match[0].length, { month: monthNumber(match[1]), day: Number(match[2]) });
  }
  for (const match of sentence.matchAll(MONTH_ONLY)) {
    // "may" is also a verb: as a bare month it must be written "May".
    if (match[1].toLowerCase() === 'may' && match[1] !== 'May') continue;
    const start = match.index ?? 0;
    take(start, start + match[0].length, { month: monthNumber(match[1]), day: null });
  }
  return found;
}

function datesDiffer(a: DateValue, b: DateValue): boolean {
  if (a.month !== b.month) return true;
  return a.day !== null && b.day !== null && a.day !== b.day;
}

/* ---------- counts ---------- */

const COUNT = '(\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)';
const COUNT_RANGE = `(?:\\s?(?:-|–|to)\\s?${COUNT})?`;
const PAGE_COUNT = new RegExp(`\\b${COUNT}${COUNT_RANGE}[\\s-]*(?:pages?|screens?)\\b`, 'giu');
const REVISION_COUNT = new RegExp(
  `\\b${COUNT}${COUNT_RANGE}\\s+(?:rounds?\\s+of\\s+)?(?:revisions?|changes|edits|iterations)\\b`,
  'giu',
);
const UNLIMITED = /\bunlimited\s+(?:revisions?|changes|edits)\b/iu;

function countValue(raw: string): number {
  return /^\d+$/u.test(raw) ? Number(raw) : (numberFromWord(raw) ?? Number.NaN);
}

function countsIn(sentence: string, pattern: RegExp, allowUnlimited: boolean): Interval[] {
  const found: Interval[] = [];
  pattern.lastIndex = 0;
  for (const match of sentence.matchAll(pattern)) {
    const low = countValue(match[1]);
    const high = match[2] === undefined ? low : countValue(match[2]);
    if (Number.isNaN(low) || Number.isNaN(high)) continue;
    found.push({ low: Math.min(low, high), high: Math.max(low, high) });
  }
  if (allowUnlimited && UNLIMITED.test(sentence)) found.push({ low: Infinity, high: Infinity });
  return found;
}

/* ---------- pairing ---------- */

interface Mention<T> {
  sentence: Span;
  value: T;
}

function disjoint(a: Interval, b: Interval): boolean {
  return a.high < b.low || b.high < a.low;
}

/**
 * Two budget figures clash when they are disjoint, unless one is a ceiling at or above the
 * other ("Rs 20,000 ... 50k max" is a target and a limit, not a contradiction) or a floor
 * at or below it.
 */
function amountsClash(a: Amount, b: Amount): boolean {
  if (!disjoint(a, b)) return false;
  const consistent = (bounded: Amount, other: Amount) =>
    (bounded.bound === 'upper' && bounded.low >= other.high) ||
    (bounded.bound === 'lower' && bounded.high <= other.low);
  return !consistent(a, b) && !consistent(b, a);
}

function firstClash<T>(
  mentions: Array<Mention<T>>,
  differs: (a: T, b: T) => boolean,
): [Span, Span] | null {
  for (let i = 0; i < mentions.length; i += 1) {
    for (let j = i + 1; j < mentions.length; j += 1) {
      const a = mentions[i];
      const b = mentions[j];
      if (a.sentence.start === b.sentence.start) continue; // the same sentence is a range, not a clash
      if (differs(a.value, b.value)) return [a.sentence, b.sentence];
    }
  }
  return null;
}

function side(text: string, span: Span): ConflictSide {
  return { quote: text.slice(span.start, span.end), start: span.start, end: span.end };
}

const QUESTION: Record<ConflictDecision, (a: string, b: string) => string> = {
  budget: (a, b) => `You mention both "${a}" and "${b}". Which one is the budget?`,
  deadline: (a, b) =>
    `You mention both "${a}" and "${b}". Which date is the deadline, and what does the other date refer to?`,
  pages: (a, b) => `You mention both "${a}" and "${b}". How many pages should there be?`,
  revisions: (a, b) =>
    `You mention both "${a}" and "${b}". How many rounds of revisions are included?`,
};

function build(
  decisionId: ConflictDecision,
  text: string,
  [first, second]: [Span, Span],
): Conflict {
  const sides: [ConflictSide, ConflictSide] = [side(text, first), side(text, second)];
  // A long sentence makes an unreadable question; the quotes themselves are still shown in full.
  const short = (value: string) =>
    value.length > MAX_SIDE_CHARS ? `${value.slice(0, MAX_SIDE_CHARS - 1)}…` : value;
  return {
    id: `conflict-${decisionId}`,
    decisionId,
    label: LABEL[decisionId],
    sides,
    reason: `The request states two different values for this: "${short(sides[0].quote)}" and "${short(sides[1].quote)}".`,
    question: QUESTION[decisionId](short(sides[0].quote), short(sides[1].quote)),
  };
}

/** Finds at most one possible conflict per decision, in the order the request states them. */
export function findConflicts(text: string): Conflict[] {
  const parts = sentences(text);
  const conflicts: Conflict[] = [];

  const budgets: Array<Mention<Amount>> = [];
  const dates: Array<Mention<DateValue>> = [];
  const pages: Array<Mention<Interval>> = [];
  const revisions: Array<Mention<Interval>> = [];

  for (const span of parts) {
    const sentence = text.slice(span.start, span.end);
    if (!NOT_THE_BUDGET.test(sentence) && (BUDGET_CUE.test(sentence) || hasCurrency(sentence))) {
      const amounts = amountsIn(sentence);
      // One amount per sentence: several in one sentence are a list or a range, not a clash.
      if (amounts.length === 1) {
        const bound = UPPER_BOUND.test(sentence)
          ? 'upper'
          : LOWER_BOUND.test(sentence)
            ? 'lower'
            : null;
        budgets.push({ sentence: span, value: { ...amounts[0], bound } });
      }
    }
    if (DEADLINE_CUE.test(sentence) && !NOT_THE_DEADLINE.test(sentence)) {
      const found = datesIn(sentence);
      if (found.length === 1) dates.push({ sentence: span, value: found[0] });
    }
    const pageCounts = countsIn(sentence, PAGE_COUNT, false);
    if (pageCounts.length === 1) pages.push({ sentence: span, value: pageCounts[0] });
    const revisionCounts = countsIn(sentence, REVISION_COUNT, true);
    if (revisionCounts.length === 1) revisions.push({ sentence: span, value: revisionCounts[0] });
  }

  const checks: Array<[ConflictDecision, [Span, Span] | null]> = [
    ['budget', firstClash(budgets, amountsClash)],
    ['deadline', firstClash(dates, datesDiffer)],
    ['pages', firstClash(pages, disjoint)],
    ['revisions', firstClash(revisions, disjoint)],
  ];
  for (const [decisionId, clash] of checks) {
    if (clash) conflicts.push(build(decisionId, text, clash));
  }
  return conflicts.sort((a, b) => a.sides[0].start - b.sides[0].start);
}
