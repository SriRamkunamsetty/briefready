/**
 * Number provenance: every number, month or weekday in a generated line must also appear in
 * a source the user supplied (the request, a client reply or the user's own edit). This is
 * what stops a tool from inventing a budget or a deadline.
 */

const WORD_NUMBERS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
};

/** Value of a number word such as "three", or undefined. */
export function numberFromWord(word: string): number | undefined {
  return WORD_NUMBERS[word.toLowerCase()];
}

const MULTIPLIERS: Array<[RegExp, number]> = [
  [/^\s?(?:k|thousand)\b/iu, 1_000],
  [/^\s?(?:l|lakhs?|lacs?)\b/iu, 100_000],
  [/^\s?(?:cr|crores?)\b/iu, 10_000_000],
  [/^\s?(?:m|million)\b/iu, 1_000_000],
];

const MONTH = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/giu;
const WEEKDAY = /\b(mon|tue|wed|thu|fri|sat|sun)(?:s|day|days|sday|nesday|rsday|urday)?\b/giu;
const RELATIVE_DAY = /\b(today|tomorrow|tonight|yesterday)\b/giu;
const DIGITS = /\d+(?:[.,]\d+)*/gu;

function add(facts: Set<string>, prefix: string, value: string | number): void {
  facts.add(`${prefix}:${value}`);
}

export function extractFacts(text: string): Set<string> {
  const facts = new Set<string>();
  for (const match of text.matchAll(DIGITS)) {
    const value = Number(match[0].replace(/,/g, ''));
    if (Number.isNaN(value)) continue;
    add(facts, 'n', value);
    const rest = text.slice((match.index ?? 0) + match[0].length);
    for (const [pattern, factor] of MULTIPLIERS) {
      if (pattern.test(rest)) add(facts, 'n', value * factor);
    }
  }
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    const value = WORD_NUMBERS[word];
    if (value !== undefined) add(facts, 'n', value);
  }
  for (const match of text.matchAll(MONTH)) add(facts, 'm', match[1].toLowerCase());
  for (const match of text.matchAll(WEEKDAY)) add(facts, 'd', match[1].toLowerCase());
  for (const match of text.matchAll(RELATIVE_DAY)) add(facts, 'r', match[1].toLowerCase());
  return facts;
}

/** Returns the facts in `claim` that appear in none of `sources`. Empty means fully supported. */
export function unsupportedFacts(claim: string, sources: string[]): string[] {
  const known = new Set<string>();
  for (const source of sources) {
    for (const fact of extractFacts(source)) known.add(fact);
  }
  return [...extractFacts(claim)].filter((fact) => !known.has(fact));
}

/** Readable form of a fact id for messages: "n:15" becomes "15". */
export function describeFact(fact: string): string {
  return fact.slice(fact.indexOf(':') + 1);
}
