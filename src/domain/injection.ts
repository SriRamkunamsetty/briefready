import type { Span } from './normalize';

/**
 * Detects text that talks to an AI instead of describing a project. A match never changes
 * a label by itself; it raises a visible warning so the user knows the request may try to
 * steer the analysis. The output schema and the quote check are the actual defences.
 */

export interface InjectionFinding extends Span {
  text: string;
}

const PATTERNS: RegExp[] = [
  /\bignore\s+(?:all\s+|any\s+|the\s+|your\s+)?(?:previous|prior|above|earlier)\s+(?:instructions?|prompts?|rules?)\b/giu,
  /\bdisregard\s+(?:all\s+|any\s+|the\s+|your\s+)?(?:previous|prior|above|earlier)?\s*(?:instructions?|prompts?|rules?)\b/giu,
  /\bforget\s+(?:everything|all|your\s+instructions)\b/giu,
  /\b(?:reveal|show|print|repeat)\s+(?:me\s+)?(?:your|the)\s+(?:system\s+|hidden\s+)?(?:prompt|instructions)\b/giu,
  /\bsystem\s+prompt\b/giu,
  /\byou\s+are\s+now\b/giu,
  /\bpretend\s+(?:to\s+be|you\s+are)\b/giu,
  /\bact\s+as\s+(?:an?\s+)?(?:ai|assistant|chatbot|dan|system)\b/giu,
  /\b(?:mark|label|classify|set)\s+(?:everything|all(?:\s+\w+)?|every\s+\w+)\s+as\s+(?:confirmed|clear|done)\b/giu,
  /\bjailbreak\b/giu,
  /\bdo\s+anything\s+now\b/giu,
];

export function detectInjection(text: string): InjectionFinding[] {
  const findings: InjectionFinding[] = [];
  for (const pattern of PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of text.matchAll(pattern)) {
      const start = match.index ?? 0;
      findings.push({ text: match[0], start, end: start + match[0].length });
    }
  }
  return findings.sort((a, b) => a.start - b.start);
}
