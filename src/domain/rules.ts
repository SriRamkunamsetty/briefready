import { COMPILED_TERMS, type VagueKind } from './lexicon';
import type { Span } from './normalize';
import { scanReferences } from './references';
import type { DecisionId, ProjectType } from './schema';

/**
 * The deterministic rule layer: the first of the two independent checks. It runs in the
 * browser, needs no network and produces the same result for the same text.
 */

export interface VagueHit extends Span {
  term: string;
  kind: VagueKind;
  reason: string;
  question: string;
  decisions: DecisionId[] | 'all';
}

/** Finds vague terms. Longer phrases win over terms they contain ("as soon as possible" over "soon"). */
export function scanVague(text: string): VagueHit[] {
  const found: VagueHit[] = [];
  for (const compiled of COMPILED_TERMS) {
    compiled.regex.lastIndex = 0;
    for (const match of text.matchAll(compiled.regex)) {
      const start = match.index ?? 0;
      found.push({
        term: match[0],
        kind: compiled.kind,
        reason: compiled.reason,
        question: compiled.question.replace('{term}', match[0].toLowerCase()),
        decisions: compiled.decisions,
        start,
        end: start + match[0].length,
      });
    }
  }
  found.push(...scanReferences(text));
  found.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const kept: VagueHit[] = [];
  for (const hit of found) {
    const last = kept.at(-1);
    if (last && hit.start < last.end) continue;
    kept.push(hit);
  }
  return kept;
}

export function hitAppliesTo(hit: VagueHit, decision: DecisionId): boolean {
  return hit.decisions === 'all' || hit.decisions.includes(decision);
}

export interface Evidence {
  quote: string;
  span: Span;
}

const COUNT_WORD =
  '(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)';
const MONTHS =
  'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const WEEKDAYS =
  'mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?';
const MONEY_SYMBOL =
  '(?:\\u20B9|rs\\.?|inr|\\$|usd|eur|\\u20AC|\\u00A3)\\s?\\d[\\d,]*(?:\\.\\d+)?(?:\\s?(?:k|l|lakhs?|lacs?|cr|crores?))?';

/** Patterns that recognise a concrete value for each decision. */
export const DECISION_PATTERNS: Record<DecisionId, RegExp[]> = {
  pages: [
    new RegExp(
      `\\b${COUNT_WORD}[\\s-]*(?:pages?|screens?|sections?|posts?|articles?|logos?|banners?|posters?|slides?|videos?|reels?|designs?|products?|screens?)\\b`,
      'giu',
    ),
    /\b(?:home|about|contact|services?|pricing|blog|gallery|faq|portfolio|shop|cart|checkout|login|dashboard)\s+(?:page|section|screen)s?\b/giu,
  ],
  features: [
    /\b(?:log[- ]?in|sign[- ]?up|payments?|checkout|cart|booking|bookings|contact form|forms?|search|chat|dashboard|admin panel|admin|newsletter|authentication|notifications?|upload|filters?|e-?commerce|reviews?|testimonials?|whatsapp button|map|multi-?language)\b/giu,
  ],
  deadline: [
    new RegExp(
      `\\bby\\s+(?:next\\s+)?(?:${WEEKDAYS}|tomorrow|tonight|today|end of (?:the\\s+)?(?:day|week|month))\\b`,
      'giu',
    ),
    new RegExp(
      `\\bby\\s+(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})\\b`,
      'giu',
    ),
    new RegExp(`\\bby\\s+(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`, 'giu'),
    /\bby\s+\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/giu,
    /\b(?:within|in)\s+\d+\s+(?:hours?|days?|weeks?|months?)\b/giu,
    /\b(?:before|on|until)\s+\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/giu,
    new RegExp(`\\b(?:${WEEKDAYS})\\s+tak\\b`, 'giu'),
    new RegExp(
      `\\b(?:deadline|due(?:\\s+date)?)\\s*(?:is|:|-)?\\s*(?:on\\s+|by\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTHS})\\b`,
      'giu',
    ),
    new RegExp(
      `\\b(?:deadline|due(?:\\s+date)?)\\s*(?:is|:|-)?\\s*(?:on\\s+|by\\s+)?(?:${MONTHS})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?\\b`,
      'giu',
    ),
  ],
  contentOwner: [
    /\b(?:i|we|you|client)\s*(?:will|'ll|shall|can)\s+(?:provide|send|share|supply|give|write|create)\b[^.\n]{0,40}/giu,
    /\b(?:content|text|copy|images?|photos?|logo|assets?|material)\s+(?:will be|is|are)\s+(?:provided|supplied|ready|ours|mine)\b/giu,
    /\b(?:you|someone)\s+(?:can\s+)?write\s+(?:the\s+)?(?:content|text|copy)\b/giu,
    /\b(?:including|include|with|need)\s+(?:the\s+)?(?:content writing|copywriting)\b/giu,
  ],
  doneCriteria: [
    /\b(?:done|complete|finished|ready)\s+when\b[^.\n]{0,60}/giu,
    /\bacceptance criteria\b/giu,
    /\bdefinition of done\b/giu,
    /\bsign[- ]?off\b/giu,
    /\bapproved by\b[^.\n]{0,30}/giu,
    /\bmust\s+(?:work|pass|support|load|handle)\b[^.\n]{0,40}/giu,
  ],
  budget: [
    new RegExp(MONEY_SYMBOL, 'giu'),
    /\b\d[\d,]*\s?(?:rupees|rs|inr|usd|dollars|euros)\b/giu,
    /\b\d[\d,.]*\s?(?:lakhs?|lacs?|crores?|thousand|million)\b(?:\s?(?:rupees|rs|inr))?/giu,
  ],
  revisions: [
    new RegExp(
      `\\b${COUNT_WORD}\\s+(?:rounds?\\s+of\\s+)?(?:revisions?|changes|edits|iterations)\\b`,
      'giu',
    ),
    /\bunlimited\s+(?:revisions?|changes|edits)\b/giu,
  ],
  hosting: [
    /\b(?:hosting|hosted|domain|wordpress|shopify|wix|squarespace|webflow|react|next\.?js|vercel|aws|firebase|android|ios|flutter|figma|photoshop|illustrator|canva|premiere|pdf|png|svg|mp4|jpe?g)\b/giu,
  ],
};

/**
 * Words that show a decision was *mentioned* without giving a usable value ("the budget is
 * open", "a few pages"). A mention can only ever make an item Unclear, never Confirmed.
 */
export const MENTION_PATTERNS: Partial<Record<DecisionId, RegExp[]>> = {
  pages: [/\b(?:pages?|screens?)\b/giu],
  features: [/\b(?:features?|functionality)\b/giu],
  deadline: [/\b(?:deadline|due date|timeline|turnaround)\b[^.!?\n]{0,40}/giu],
  budget: [/\b(?:budget|afford)\b[^.!?\n]{0,60}/giu],
  revisions: [/\b(?:revisions?|amendments?)\b[^.!?\n]{0,40}/giu],
  hosting: [/\b(?:hosting|domain|platform)\b[^.!?\n]{0,40}/giu],
};

/** First recognised concrete value for a decision, or null when the text shows none. */
export function detectDecision(text: string, decision: DecisionId): Evidence | null {
  let best: Evidence | null = null;
  for (const pattern of DECISION_PATTERNS[decision]) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      if (best === null || start < best.span.start) {
        const quote = match[0].trim();
        best = { quote, span: { start, end: start + match[0].trimEnd().length } };
      }
      break;
    }
  }
  return best;
}

/** The first mention of a decision, or null. Weaker than {@link detectDecision}. */
export function detectMention(text: string, decision: DecisionId): Evidence | null {
  let best: Evidence | null = null;
  for (const pattern of MENTION_PATTERNS[decision] ?? []) {
    const match = new RegExp(pattern.source, pattern.flags).exec(text);
    if (match && (best === null || match.index < best.span.start)) {
      const quote = match[0].trim();
      best = { quote, span: { start: match.index, end: match.index + match[0].trimEnd().length } };
    }
  }
  return best;
}

/** True when no sentence break lies between the two spans (they overlap or share a sentence). */
export function sameSentence(text: string, a: Span, b: Span): boolean {
  const [first, second] = a.start <= b.start ? [a, b] : [b, a];
  if (second.start <= first.end) return true;
  return !/[.!?\n]/u.test(text.slice(first.end, second.start));
}

const DELIVERABLES: Array<[RegExp, ProjectType]> = [
  [
    /\b(?:web\s?site|landing page|web app|web application|online store|e-?commerce (?:store|site)|portfolio site|blog(?!\s*posts?\b)|web page)\b/iu,
    'website',
  ],
  [/\b(?:mobile app|android app|ios app|app|application)\b/iu, 'app'],
  [
    /\b(?:logo|poster|flyer|brochure|banner|mockup|ui design|brand identity|business card|infographic|thumbnail|packaging)\b/iu,
    'design',
  ],
  [
    /\b(?:article|blog post|copywriting|content|script|newsletter|ebook|case study|press release|social media posts?)\b/iu,
    'content',
  ],
];

/** Guesses the project type from deliverable nouns; falls back to 'other'. */
export function detectProjectType(text: string): ProjectType {
  let best: { type: ProjectType; at: number } | null = null;
  for (const [pattern, type] of DELIVERABLES) {
    const at = text.search(pattern);
    if (at !== -1 && (best === null || at < best.at)) best = { type, at };
  }
  return best?.type ?? 'other';
}

export interface DeliverableEvidence extends Evidence {
  type: ProjectType;
}

/** Deliverable nouns found in the text, used when no model is available. */
export function detectDeliverables(text: string): DeliverableEvidence[] {
  const out: DeliverableEvidence[] = [];
  for (const [pattern, type] of DELIVERABLES) {
    const match = new RegExp(pattern.source, 'iu').exec(text);
    if (match) {
      out.push({
        type,
        quote: match[0],
        span: { start: match.index, end: match.index + match[0].length },
      });
    }
  }
  return out.sort((a, b) => a.span.start - b.span.start);
}
