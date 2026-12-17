import type { Analysis } from './analysis';
import type { ReplyResponse } from './reply';

/**
 * The privacy shield. Before a request or a client reply leaves the browser, personal contact
 * details and secrets are swapped for stable tokens such as [EMAIL_1]; when the answer comes
 * back, the originals are put back, including the character offsets of every highlight.
 *
 * It is deliberately narrow: it targets data that is both sensitive and never part of a
 * requirement (contact details, ID and card numbers, keys). Amounts, dates, counts, names of
 * products and websites are left alone because the analysis needs them. Detection is by
 * fixed patterns, so it can miss a detail (a name, an address). It is a safety net, not a
 * guarantee, and the interface says so.
 */

export const REDACTION_KINDS = ['email', 'upi', 'phone', 'card', 'id', 'secret'] as const;
export type RedactionKind = (typeof REDACTION_KINDS)[number];

const TOKEN_NAME: Record<RedactionKind, string> = {
  email: 'EMAIL',
  upi: 'UPI',
  phone: 'PHONE',
  card: 'CARD',
  id: 'ID',
  secret: 'SECRET',
};

const LABEL: Record<RedactionKind, [string, string]> = {
  email: ['email address', 'email addresses'],
  upi: ['UPI ID', 'UPI IDs'],
  phone: ['phone number', 'phone numbers'],
  card: ['card number', 'card numbers'],
  id: ['ID number', 'ID numbers'],
  secret: ['key or password', 'keys or passwords'],
};

export interface Sensitive {
  kind: RedactionKind;
  start: number;
  end: number;
}

interface Pattern {
  kind: RedactionKind;
  regex: RegExp;
  /** Which capture group holds the sensitive part; 0 is the whole match. */
  group?: number;
  accept?: (value: string, before: string, after: string) => boolean;
}

const CURRENCY_BEFORE = /(?:₹|\brs\.?|\binr|\$|\busd|\beur|€|£)\s*$/iu;
const MONEY_AFTER = /^\s*(?:rs\b|inr\b|rupees|lakhs?|lacs?|crores?|k\b|usd|dollars|euros?|%)/iu;

/** Not a phone or ID when it is plainly an amount: "Rs 9876543210", "9876543210 rupees". */
function notMoney(_value: string, before: string, after: string): boolean {
  return !CURRENCY_BEFORE.test(before) && !MONEY_AFTER.test(after);
}

/** In priority order: when two patterns match the same characters, the earlier one wins. */
const PATTERNS: Pattern[] = [
  {
    kind: 'secret',
    regex:
      /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b|\bAIza[0-9A-Za-z_-]{30,}\b|\bAKIA[0-9A-Z]{16}\b|\bgh[pousr]_[A-Za-z0-9]{30,}\b|\bxox[baprs]-[A-Za-z0-9-]{10,}\b/gu,
  },
  {
    kind: 'secret',
    regex:
      /\b(?:api[_ -]?key|access[_ -]?token|token|secret|password|passwd|pwd)\s*(?:is|[:=])\s*["']?([^\s"',;]{6,})/giu,
    group: 1,
  },
  {
    kind: 'email',
    regex:
      /(?<![\w.%+-])[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/gu,
  },
  {
    kind: 'upi',
    regex: /(?<![\w.%+@-])[A-Za-z0-9][A-Za-z0-9._-]{1,30}@[a-z]{2,15}\b(?![.@-]?\w)/gu,
  },
  // Any 13 to 19 digit run: a mistyped card number is just as sensitive, and a false alarm costs nothing.
  { kind: 'card', regex: /(?<![\d-])(?:\d[ -]?){12,18}\d(?![\d-])/gu },
  {
    kind: 'id',
    regex:
      /(?<![\w-])(?:[2-9]\d{3}\s\d{4}\s\d{4}|[2-9]\d{11}|[A-Z]{5}\d{4}[A-Z]|\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z])(?![\w-])/gu,
    accept: notMoney,
  },
  {
    kind: 'phone',
    regex:
      /(?<![\w.+-])(?:(?:\+|00)\d{1,3}[\s().-]*\d(?:[\s().-]*\d){7,11}|(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}|\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}|0\d{10})(?![\d-])/gu,
    accept: notMoney,
  },
];

/** Finds sensitive spans in the text. Overlaps are resolved in favour of the earlier pattern. */
export function findSensitive(text: string): Sensitive[] {
  const taken: Sensitive[] = [];
  for (const pattern of PATTERNS) {
    pattern.regex.lastIndex = 0;
    for (const match of text.matchAll(pattern.regex)) {
      const whole = match[0];
      const value = pattern.group ? (match[pattern.group] ?? '') : whole;
      if (value === '') continue;
      const wholeStart = match.index ?? 0;
      const start = pattern.group ? wholeStart + whole.length - value.length : wholeStart;
      const end = start + value.length;
      if (pattern.accept) {
        const before = text.slice(Math.max(0, start - 6), start);
        const after = text.slice(end, end + 14);
        if (!pattern.accept(value, before, after)) continue;
      }
      if (taken.some((other) => start < other.end && other.start < end)) continue;
      taken.push({ kind: pattern.kind, start, end });
    }
  }
  return taken.sort((a, b) => a.start - b.start);
}

export interface Redaction {
  token: string;
  kind: RedactionKind;
  original: string;
  /** How many times it occurs in the text that was masked. */
  count: number;
}

interface Segment {
  maskedStart: number;
  maskedEnd: number;
  originalStart: number;
  originalEnd: number;
}

export interface Masked {
  original: string;
  masked: string;
  /** Distinct details found in this text, in order of first appearance. */
  found: Redaction[];
  /** Maps an offset in the masked text to the matching offset in the original. */
  toOriginal(offset: number, edge: 'start' | 'end'): number;
}

const TOKEN_SHAPE = /\[(EMAIL|UPI|PHONE|CARD|ID|SECRET)_(\d+)\]/gu;

export interface Shield {
  /** Masks one text. Texts masked by the same shield share tokens for equal values. */
  mask(text: string): Masked;
  /** Puts the original values back into any string. Unknown tokens are left as they are. */
  restoreText(value: string): string;
  /** Returns the analysis as if it had been computed on the original text. */
  restoreAnalysis(analysis: Analysis, masked: Masked): Analysis;
  restoreReply(result: ReplyResponse, masked: Masked): ReplyResponse;
}

export function createShield(): Shield {
  const byValue = new Map<string, string>(); // "kind:original" -> token
  const byToken = new Map<string, string>(); // token -> original
  const counters = new Map<RedactionKind, number>();

  function reserveExisting(text: string): void {
    // A request that already contains something shaped like a token must not collide with ours.
    for (const match of text.matchAll(TOKEN_SHAPE)) {
      const kind = REDACTION_KINDS.find((candidate) => TOKEN_NAME[candidate] === match[1]);
      if (kind) counters.set(kind, Math.max(counters.get(kind) ?? 0, Number(match[2])));
    }
  }

  function tokenFor(kind: RedactionKind, original: string): string {
    const key = `${kind}:${original}`;
    const known = byValue.get(key);
    if (known) return known;
    const next = (counters.get(kind) ?? 0) + 1;
    counters.set(kind, next);
    const token = `[${TOKEN_NAME[kind]}_${next}]`;
    byValue.set(key, token);
    byToken.set(token, original);
    return token;
  }

  function restoreText(value: string): string {
    return value.replace(TOKEN_SHAPE, (token) => byToken.get(token) ?? token);
  }

  function mask(text: string): Masked {
    reserveExisting(text);
    const segments: Segment[] = [];
    const found = new Map<string, Redaction>();
    let out = '';
    let cursor = 0;
    for (const hit of findSensitive(text)) {
      out += text.slice(cursor, hit.start);
      const original = text.slice(hit.start, hit.end);
      const token = tokenFor(hit.kind, original);
      segments.push({
        maskedStart: out.length,
        maskedEnd: out.length + token.length,
        originalStart: hit.start,
        originalEnd: hit.end,
      });
      out += token;
      cursor = hit.end;
      const entry = found.get(token);
      if (entry) entry.count += 1;
      else found.set(token, { token, kind: hit.kind, original, count: 1 });
    }
    out += text.slice(cursor);

    function toOriginal(offset: number, edge: 'start' | 'end'): number {
      let shift = 0;
      for (const segment of segments) {
        if (offset >= segment.maskedEnd) {
          shift = segment.originalEnd - segment.maskedEnd;
          continue;
        }
        if (offset > segment.maskedStart) {
          return edge === 'start' ? segment.originalStart : segment.originalEnd;
        }
        break;
      }
      return offset + shift;
    }

    return { original: text, masked: out, found: [...found.values()], toOriginal };
  }

  /** Restores strings and maps every {start, end} span, wherever it sits in the structure. */
  function walk<T>(value: T, masked: Masked): T {
    if (typeof value === 'string') return restoreText(value) as T;
    if (Array.isArray(value)) return value.map((entry) => walk(entry, masked)) as T;
    if (value !== null && typeof value === 'object') {
      const copy: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
        copy[key] = walk(entry, masked);
      }
      if (typeof copy.start === 'number' && typeof copy.end === 'number') {
        copy.start = masked.toOriginal(copy.start, 'start');
        copy.end = masked.toOriginal(copy.end, 'end');
      }
      return copy as T;
    }
    return value;
  }

  return {
    mask,
    restoreText,
    restoreAnalysis: (analysis, masked) => walk(analysis, masked),
    restoreReply: (result, masked) => walk(result, masked),
  };
}

/** Masks an email address for UI labels (e.g. "mohan@gmail.com" -> "mo***@gmail.com"). */
export function maskEmail(email: string): string {
  const at = email.indexOf('@');
  if (at <= 0) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

/** "1 email address and 2 phone numbers" — for the interface. Empty string when nothing was found. */
export function describeFound(found: Redaction[]): string {
  const totals = new Map<RedactionKind, number>();
  for (const entry of found) totals.set(entry.kind, (totals.get(entry.kind) ?? 0) + entry.count);
  const parts = REDACTION_KINDS.filter((kind) => totals.has(kind)).map((kind) => {
    const count = totals.get(kind) ?? 0;
    return `${count} ${LABEL[kind][count === 1 ? 0 : 1]}`;
  });
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}
