import type { DecisionId } from './schema';

/**
 * Curated vague-term lexicon. Categories follow ISO/IEC/IEEE 29148 (subjective language,
 * ambiguous adverbs and adjectives, open-ended and non-verifiable terms), Karl Wiegers'
 * list of terms to avoid, and the NASA ARM weak phrases; a few common Hinglish terms are
 * included. Each group names the decisions its terms can leave unsettled.
 */

export type VagueKind =
  | 'style'
  | 'time'
  | 'quality'
  | 'quantity'
  | 'open-ended'
  | 'hedge'
  | 'budget'
  | 'scope'
  | 'reference';

export interface VagueGroup {
  kind: VagueKind;
  /** Short reason shown next to the flagged phrase. */
  reason: string;
  /** Question template; {term} is replaced by the matched phrase. */
  question: string;
  /** Decisions this kind of wording can leave unsettled. 'all' means any decision. */
  decisions: DecisionId[] | 'all';
  terms: string[];
}

export const VAGUE_GROUPS: VagueGroup[] = [
  {
    kind: 'style',
    reason: 'A matter of taste: two people picture different results.',
    question: 'What does "{term}" look like to you? Can you share 2 or 3 examples you like?',
    decisions: ['features'],
    terms: [
      'modern',
      'simple',
      'clean',
      'minimal',
      'minimalist',
      'professional',
      'attractive',
      'beautiful',
      'nice',
      'good looking',
      'stylish',
      'sleek',
      'elegant',
      'catchy',
      'eye catching',
      'creative',
      'unique',
      'premium',
      'fancy',
      'trendy',
      'cool',
      'aesthetic',
      'fresh',
      'classy',
      'user friendly',
      'easy to use',
      'intuitive',
      'engaging',
      'attractive looking',
      'achha',
      'accha',
      'badiya',
      'mast',
    ],
  },
  {
    kind: 'time',
    reason: 'No date or duration: "soon" means a different day to each person.',
    question: 'What exact date do you need this by?',
    decisions: ['deadline'],
    terms: [
      'quickly',
      'quick',
      'asap',
      'as soon as possible',
      'soon',
      'urgent',
      'urgently',
      'immediately',
      'right away',
      'shortly',
      'at the earliest',
      'in a hurry',
      'sometime',
      'whenever',
      'jaldi',
    ],
  },
  {
    kind: 'quality',
    reason: 'Cannot be checked: there is no number or test that shows it is met.',
    question: 'How will we know "{term}" is achieved? What would you check or measure?',
    decisions: ['features', 'doneCriteria'],
    terms: [
      'fast',
      'robust',
      'scalable',
      'secure',
      'reliable',
      'seamless',
      'flexible',
      'efficient',
      'high quality',
      'better',
      'best',
      'top notch',
      'world class',
      'perfect',
      'powerful',
      'smooth',
      'optimized',
      'optimised',
    ],
  },
  {
    kind: 'quantity',
    reason: 'No number: the amount is left to the builder to guess.',
    question: 'How many exactly, instead of "{term}"?',
    decisions: ['pages', 'revisions', 'features'],
    terms: [
      'some',
      'few',
      'a few',
      'several',
      'many',
      'multiple',
      'various',
      'numerous',
      'lots of',
      'a lot of',
      'a couple of',
      'a couple',
      'enough',
      'small',
      'large',
      'big',
      'huge',
      'handful',
      'thoda',
      'kuch',
    ],
  },
  {
    kind: 'open-ended',
    reason: 'Open-ended: the list never ends, so the scope cannot be priced.',
    question: 'Can you list everything you want included, instead of "{term}"?',
    decisions: 'all',
    terms: [
      'etc',
      'and so on',
      'and more',
      'and stuff',
      'things like',
      'or similar',
      'similar to',
      'something like',
      'kind of',
      'sort of',
      'any other',
      'whatever',
      'and/or',
    ],
  },
  {
    kind: 'hedge',
    reason: 'Hedged: it is not clear whether this is required or optional.',
    question: 'Is "{term}" required, or optional? Please confirm.',
    decisions: 'all',
    terms: [
      'maybe',
      'probably',
      'possibly',
      'if possible',
      'if needed',
      'as needed',
      'as required',
      'as appropriate',
      'where appropriate',
      'if time permits',
      'might',
      'perhaps',
      'ideally',
      'preferably',
      'tbd',
      'to be decided',
      'not sure',
    ],
  },
  {
    kind: 'budget',
    reason: 'No amount: price words mean different things to different people.',
    question: 'What is your budget as a number, instead of "{term}"?',
    decisions: ['budget'],
    terms: [
      'cheap',
      'affordable',
      'low cost',
      'budget friendly',
      'reasonable',
      'not too expensive',
      'economical',
      'competitive',
      'low budget',
      'budget is open',
      'open budget',
      'flexible budget',
    ],
  },
  {
    kind: 'scope',
    reason: 'Undefined scope: what counts as "standard" or "complete" is not stated.',
    question: 'What exactly is included in "{term}"?',
    decisions: ['pages', 'features', 'doneCriteria'],
    terms: [
      'basic',
      'standard',
      'usual',
      'normal',
      'typical',
      'regular',
      'full',
      'complete',
      'complete solution',
      'end to end',
      'everything',
      'all features',
      'full featured',
    ],
  },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
}

/** Builds a case-insensitive pattern where spaces also match hyphens and run lengths. */
export function termPattern(term: string): string {
  return escapeRegExp(term).replace(/ /g, '[\\s-]+');
}

export interface CompiledTerm {
  kind: VagueKind;
  reason: string;
  question: string;
  decisions: DecisionId[] | 'all';
  regex: RegExp;
}

const WORD_BEFORE = '(?<![\\p{L}\\p{N}])';
const WORD_AFTER = '(?![\\p{L}\\p{N}])';

export const COMPILED_TERMS: CompiledTerm[] = VAGUE_GROUPS.flatMap((group) =>
  group.terms.map((term) => ({
    kind: group.kind,
    reason: group.reason,
    question: group.question,
    decisions: group.decisions,
    // "etc" may carry a trailing dot; the pattern consumes it so the highlight is complete.
    regex: new RegExp(
      `${WORD_BEFORE}${termPattern(term)}${term === 'etc' ? '\\.?' : ''}${WORD_AFTER}`,
      'giu',
    ),
  })),
);
