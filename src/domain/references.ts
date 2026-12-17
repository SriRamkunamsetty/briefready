import type { VagueHit } from './rules';

/**
 * "Like Swiggy", "Zomato style", "similar to Airbnb": a reference to an existing product says
 * what the client has in mind but not which screens, features or behaviours to build, and the
 * real product has years of both. It is flagged as undefined scope with a question that asks
 * for the exact parts wanted and the parts that are out.
 */

const BRANDS = [
  'airbnb',
  'amazon',
  'apple',
  'bookmyshow',
  'booking\\.com',
  'bumble',
  'canva',
  'coursera',
  'dominos',
  'facebook',
  'fiverr',
  'flipkart',
  'google',
  'gpay',
  'instagram',
  'linkedin',
  'makemytrip',
  'medium',
  'meesho',
  'myntra',
  'netflix',
  'notion',
  'ola',
  'olx',
  'paytm',
  'phonepe',
  'pinterest',
  'shopify',
  'slack',
  'spotify',
  'swiggy',
  'tiktok',
  'tinder',
  'trello',
  'twitter',
  'uber',
  'udemy',
  'upwork',
  'whatsapp',
  'wix',
  'youtube',
  'zepto',
  'zerodha',
  'zomato',
  'zoom',
];

const BRAND = `(?:${BRANDS.join('|')})`;
const LEAD_IN =
  '(?:(?:something|a bit|a little|just|exactly|kind of|sort of)\\s+)?' +
  '(?:like|similar to|same as|inspired by|clone of|copy of|on the lines of|along the lines of|modell?ed (?:on|after)|jaisa|jaise|jaisi)';

const AFTER_LEAD_IN = new RegExp(`\\b${LEAD_IN}\\s+(?:a |an |the )?(${BRAND})\\b`, 'giu');
const BEFORE_STYLE = new RegExp(
  `\\b(${BRAND})[\\s-]+(?:style|type|like|clone|model|jaisa|jaise|jaisi|wala|wali)\\b`,
  'giu',
);
/** A capitalised name after "like" that is not a known product: "like Acme". Case matters here. */
const UNKNOWN_NAME =
  /\b(?:like|similar to|same as|inspired by|clone of)\s+([A-Z][A-Za-z0-9]{2,})\b/gu;

/** Capitalised words that follow "like" without naming a product. */
const NOT_A_PRODUCT = new Set([
  'The',
  'This',
  'That',
  'These',
  'Those',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
  'January',
  'February',
  'March',
  'April',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'English',
  'Hindi',
  'Telugu',
  'India',
  'Indian',
  'Please',
  'Yes',
  'Also',
  'Many',
  'Most',
  'Some',
  'Our',
  'Your',
  'Its',
]);

const REASON =
  'A reference to an existing product: it does not say which of its screens and features are wanted.';

function titleCase(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

function hit(term: string, start: number, name: string): VagueHit {
  return {
    term,
    kind: 'reference',
    reason: REASON,
    question: `Which exact screens and features of ${name} do you want, and what is out of scope?`,
    decisions: ['features'],
    start,
    end: start + term.length,
  };
}

export function scanReferences(text: string): VagueHit[] {
  const found: VagueHit[] = [];
  for (const match of text.matchAll(AFTER_LEAD_IN)) {
    found.push(hit(match[0], match.index ?? 0, titleCase(match[1])));
  }
  for (const match of text.matchAll(BEFORE_STYLE)) {
    found.push(hit(match[0], match.index ?? 0, titleCase(match[1])));
  }
  for (const match of text.matchAll(UNKNOWN_NAME)) {
    if (NOT_A_PRODUCT.has(match[1])) continue;
    found.push(hit(match[0], match.index ?? 0, match[1]));
  }
  return found;
}
