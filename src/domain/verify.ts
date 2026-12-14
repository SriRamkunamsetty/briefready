import { MAX_QUOTE_CHARS } from './schema';
import { normalizeWithMap, type NormalizedText, type Span } from './normalize';

export type QuoteFailure = 'empty' | 'too_short' | 'too_long' | 'too_broad' | 'not_found';

export type QuoteResult =
  { ok: true; spans: Span[]; quote: string } | { ok: false; reason: QuoteFailure };

export interface PreparedSource {
  original: string;
  normalized: NormalizedText;
}

/** A quote that covers more than this share of a longer request says nothing specific. */
const MAX_SHARE_OF_REQUEST = 0.7;
const SHORT_REQUEST_CHARS = 60;

export function prepareSource(original: string): PreparedSource {
  return { original, normalized: normalizeWithMap(original) };
}

/** Splits a quote at ellipses: "Build a ... website" becomes ["Build a", "website"]. */
function splitSegments(quote: string): string[] {
  return quote
    .split(/…|\.{3,}/u)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
}

const ALNUM = /[\p{L}\p{N}]/gu;

/**
 * Finds a model-provided quote in the source. Matching ignores case, quote and dash style
 * and whitespace, never uses fuzzy matching, and returns exact offsets in the original.
 */
export function verifyQuote(quote: string, source: PreparedSource): QuoteResult {
  const trimmed = quote.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'empty' };
  if (trimmed.length > MAX_QUOTE_CHARS) return { ok: false, reason: 'too_long' };

  const segments = splitSegments(trimmed).map(normalizeWithMap);
  const alnumCount = segments.reduce((sum, s) => sum + (s.text.match(ALNUM)?.length ?? 0), 0);
  if (segments.length === 0 || alnumCount < 2) return { ok: false, reason: 'too_short' };

  const { text, starts, ends } = source.normalized;
  const spans: Span[] = [];
  let cursor = 0;
  for (const segment of segments) {
    if (segment.text.length === 0) return { ok: false, reason: 'too_short' };
    const at = text.indexOf(segment.text, cursor);
    if (at === -1) return { ok: false, reason: 'not_found' };
    const last = at + segment.text.length - 1;
    spans.push({ start: starts[at], end: ends[last] });
    cursor = last + 1;
  }

  const covered = (spans.at(-1)?.end ?? 0) - spans[0].start;
  if (
    source.original.length >= SHORT_REQUEST_CHARS &&
    covered > MAX_SHARE_OF_REQUEST * source.original.length
  ) {
    return { ok: false, reason: 'too_broad' };
  }
  return { ok: true, spans, quote: trimmed };
}

export function spansOverlap(a: Span, b: Span): boolean {
  return a.start < b.end && b.start < a.end;
}

export function anyOverlap(left: Span[], right: Span[]): boolean {
  return left.some((l) => right.some((r) => spansOverlap(l, r)));
}
