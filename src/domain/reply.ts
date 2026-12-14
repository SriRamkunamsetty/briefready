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

/** Applies one accepted proposal. The field is marked as coming from the client's reply. */
export function applyProposal(fields: BriefField[], proposal: Proposal): BriefField[] {
  return fields.map((field) =>
    field.id === proposal.fieldId
      ? { ...field, value: proposal.value, provenance: 'reply', quote: proposal.quote }
      : field,
  );
}
