import type { Notice } from './analysis';
import type { BriefField } from './brief';
import { describeFact, unsupportedFacts } from './facts';
import { canonicalize, type Span } from './normalize';
import { detectDecision, hitAppliesTo, sameSentence, scanVague } from './rules';
import { DECISION_IDS, type BriefFieldId, type DecisionId, type ModelReplyOutput } from './schema';
import { prepareSource, spansOverlap, verifyQuote } from './verify';

/**
 * The client reply loop. The model proposes updates for fields that still read
 * "To be confirmed"; code checks that each proposal quotes the reply, contains no invented
 * numbers and is not still vague. The user accepts or rejects each one; nothing applies
 * on its own.
 */

export interface Proposal {
  id: string;
  fieldId: BriefFieldId;
  label: string;
  value: string;
  quote: string;
  spans: Span[];
  /** False when the rule check did not independently recognise a concrete value. */
  corroborated: boolean;
}

export interface Unresolved {
  fieldId: BriefFieldId;
  label: string;
  reason: string;
}

export interface ReplyResult {
  reply: string;
  proposals: Proposal[];
  unresolved: Unresolved[];
}

/** What the reply endpoint returns: the verified proposals plus any notices about the AI check. */
export interface ReplyResponse extends ReplyResult {
  notices: Notice[];
}

export interface OpenField {
  id: BriefFieldId;
  label: string;
}

export function buildProposals(
  rawReply: string,
  openFields: OpenField[],
  model: ModelReplyOutput | null,
  request: string,
): ReplyResult {
  const reply = canonicalize(rawReply);
  const source = prepareSource(reply);
  const hits = scanVague(reply);
  const open = new Map(openFields.map((field) => [field.id, field.label]));
  const proposals: Proposal[] = [];
  const unresolved: Unresolved[] = [];
  const handled = new Set<BriefFieldId>();

  for (const proposal of model?.proposals ?? []) {
    const label = open.get(proposal.fieldId);
    if (label === undefined || handled.has(proposal.fieldId)) continue;
    handled.add(proposal.fieldId);

    const found = verifyQuote(proposal.sourceQuote, source);
    if (!found.ok) {
      unresolved.push({
        fieldId: proposal.fieldId,
        label,
        reason: 'The suggested answer could not be matched to words in the reply.',
      });
      continue;
    }
    const invented = unsupportedFacts(proposal.value, [reply, request]);
    if (invented.length > 0) {
      unresolved.push({
        fieldId: proposal.fieldId,
        label,
        reason: `The suggested answer contains ${invented.map(describeFact).join(', ')}, which neither the reply nor the request states.`,
      });
      continue;
    }
    const isDecision = (DECISION_IDS as readonly string[]).includes(proposal.fieldId);
    const vague = hits.filter(
      (hit) =>
        found.spans.some(
          (span) =>
            spansOverlap(span, hit) || (hit.kind === 'hedge' && sameSentence(reply, span, hit)),
        ) &&
        (!isDecision || hitAppliesTo(hit, proposal.fieldId as DecisionId)),
    );
    if (vague.length > 0) {
      unresolved.push({
        fieldId: proposal.fieldId,
        label,
        reason: `"${vague[0].term}" is still vague. Ask again for a concrete answer.`,
      });
      continue;
    }
    const corroborated = isDecision
      ? detectDecision(proposal.sourceQuote, proposal.fieldId as DecisionId) !== null
      : true;
    proposals.push({
      id: `proposal-${proposals.length + 1}`,
      fieldId: proposal.fieldId,
      label,
      value: proposal.value,
      quote: found.quote,
      spans: found.spans,
      corroborated,
    });
  }
  return { reply, proposals, unresolved };
}

/** Splits text into sentences, keeping offsets so a quote can be cut from the original. */
function sentences(text: string): Span[] {
  const spans: Span[] = [];
  let start = 0;
  for (const match of text.matchAll(/[.!?\n]+/gu)) {
    const end = (match.index ?? 0) + match[0].length;
    spans.push({ start, end });
    start = end;
  }
  if (start < text.length) spans.push({ start, end: text.length });
  return spans;
}

const NEGATION =
  /\b(?:no|not|none|never|without|don'?t|doesn'?t|won'?t|can'?t|cannot|nahi|nahin|mat)\b/iu;
const MAX_RULE_QUOTE = 200;

/** Candidates from the rule check, plus the fields it saw but refused to propose for. */
export interface RuleCandidates {
  model: ModelReplyOutput;
  skipped: Unresolved[];
}

/**
 * The reply loop with no AI. For each open decision field, finds the first sentence of the
 * reply in which the fixed rule check recognises a concrete value, and proposes that sentence,
 * word for word, as both the value and its quote. Nothing is paraphrased, so nothing can be
 * invented; the proposals then go through the same checks as the AI's (quote, numbers,
 * vagueness). A sentence that is a question or contains a negation is not proposed, because a
 * keyword match cannot tell "we want login" from "we do not want login": it is listed as
 * unresolved for a person to read. Fields the rules cannot recognise (style, ...) are left alone.
 */
export function ruleProposals(rawReply: string, openFields: OpenField[]): RuleCandidates {
  const reply = canonicalize(rawReply);
  const parts = sentences(reply);
  const proposals: ModelReplyOutput['proposals'] = [];
  const skipped: Unresolved[] = [];
  for (const field of openFields) {
    if (!(DECISION_IDS as readonly string[]).includes(field.id)) continue;
    const decision = field.id as DecisionId;
    for (const part of parts) {
      const sentence = reply.slice(part.start, part.end).trim();
      if (sentence === '' || detectDecision(sentence, decision) === null) continue;
      const quote = sentence.replace(/[.!?\s]+$/u, '');
      if (sentence.endsWith('?') || NEGATION.test(quote)) {
        skipped.push({
          fieldId: field.id,
          label: field.label,
          reason: sentence.endsWith('?')
            ? 'The reply mentions this as a question, not an answer. Read it before updating the brief.'
            : 'The reply mentions this with a negation ("no", "not", "without"). Read it before updating the brief.',
        });
        break;
      }
      if (quote.length === 0 || quote.length > MAX_RULE_QUOTE) continue;
      proposals.push({ fieldId: field.id, value: quote, sourceQuote: quote });
      break;
    }
  }
  return { model: { proposals }, skipped };
}

/** The notice that goes with a reply reviewed by rules alone: why, and what that covers. */
export function ruleReplyNotice(code: Notice['code'], why: string): Notice {
  return {
    code,
    level: code === 'ai-unavailable' ? 'warning' : 'info',
    message: `${why}, so the suggestions come from the fixed rule check. It reads budget, dates, pages, features, revisions, tools, who supplies content and done criteria, and quotes the client's own sentence. Other fields need the AI check. Nothing changes until you accept it.`,
  };
}

/** Reviews a client reply entirely in code: no network, same safeguards, narrower coverage. */
export function reviewReplyWithRules(
  reply: string,
  openFields: OpenField[],
  request: string,
  notice: Notice,
): ReplyResponse {
  const { model, skipped } = ruleProposals(reply, openFields);
  const result = buildProposals(reply, openFields, model, request);
  return {
    ...result,
    unresolved: [...result.unresolved, ...skipped],
    notices: [notice],
  };
}

/** Applies one accepted proposal. The field is marked as coming from the client's reply. */
export function applyProposal(fields: BriefField[], proposal: Proposal): BriefField[] {
  return fields.map((field) =>
    field.id === proposal.fieldId
      ? { ...field, value: proposal.value, provenance: 'reply', quote: proposal.quote }
      : field,
  );
}
