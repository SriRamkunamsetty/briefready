import { findConflicts, type Conflict } from './conflicts';
import { getDecisions, type DecisionDefinition } from './checklist';
import { unsupportedFacts, describeFact } from './facts';
import { detectInjection, type InjectionFinding } from './injection';
import { canonicalize, type Span } from './normalize';
import {
  detectDecision,
  detectDeliverables,
  detectMention,
  detectProjectType,
  hitAppliesTo,
  sameSentence,
  scanVague,
  type VagueHit,
} from './rules';
import type { VagueKind } from './lexicon';
import type { BriefFieldId, Category, DecisionId, ModelOutput, ProjectType } from './schema';
import { anyOverlap, prepareSource, spansOverlap, verifyQuote, type QuoteFailure } from './verify';

export type Status = 'confirmed' | 'unclear' | 'missing' | 'needs_review';
export type CheckSource = 'rules' | 'ai';

export interface Item {
  id: string;
  kind: 'extracted' | 'decision' | 'vague';
  category: Category;
  decisionId?: DecisionId;
  fieldId: BriefFieldId;
  claim: string;
  status: Status;
  /** The client's exact words, found in the request by code. Null for Missing items. */
  quote: string | null;
  spans: Span[];
  reasons: string[];
  /** Which independent checks support this item. */
  foundBy: CheckSource[];
  question: string | null;
  priority: number;
}

export interface Question {
  id: string;
  itemId: string;
  text: string;
  priority: number;
}

export interface Notice {
  code: 'rules-only' | 'ai-unavailable' | 'ai-partial' | 'injection' | 'rate-limited';
  level: 'info' | 'warning';
  message: string;
}

export interface Analysis {
  /** Canonical request text; every span is an offset into this string. */
  text: string;
  mode: 'ai' | 'rules-only';
  projectType: ProjectType;
  items: Item[];
  hits: VagueHit[];
  /** Two different values for the same decision, each with the client's exact words. */
  conflicts: Conflict[];
  questions: Question[];
  counts: Record<Status, number>;
  injection: InjectionFinding[];
  notices: Notice[];
}

const KINDS_BY_CATEGORY: Record<Category, VagueKind[] | 'all'> = {
  deliverable: ['quantity', 'scope', 'open-ended', 'hedge', 'reference'],
  feature: ['quantity', 'scope', 'open-ended', 'hedge', 'quality', 'style', 'reference'],
  constraint: ['time', 'quality', 'quantity', 'scope', 'open-ended', 'hedge', 'reference'],
  date: ['time', 'hedge', 'open-ended'],
  responsibility: ['hedge', 'open-ended', 'quantity'],
  style: ['style', 'quality', 'hedge', 'open-ended'],
  budget: ['budget', 'hedge', 'open-ended', 'quantity'],
  other: 'all',
};

const FIELD_BY_CATEGORY: Record<Category, BriefFieldId> = {
  deliverable: 'deliverables',
  feature: 'features',
  constraint: 'constraints',
  date: 'deadline',
  responsibility: 'responsibilities',
  style: 'style',
  budget: 'budget',
  other: 'constraints',
};

const VAGUE_FIELD: Record<VagueKind, BriefFieldId> = {
  style: 'style',
  time: 'deadline',
  quality: 'constraints',
  quantity: 'constraints',
  'open-ended': 'constraints',
  hedge: 'constraints',
  budget: 'budget',
  scope: 'constraints',
  reference: 'features',
};

const VAGUE_CATEGORY: Record<VagueKind, Category> = {
  style: 'style',
  time: 'date',
  quality: 'other',
  quantity: 'other',
  'open-ended': 'other',
  hedge: 'other',
  budget: 'budget',
  scope: 'other',
  reference: 'feature',
};

/** A vague term about time or money is handled by its own decision item. */
const DECISION_FOR_KIND: Partial<Record<VagueKind, DecisionId>> = {
  time: 'deadline',
  budget: 'budget',
};

const MAX_QUESTIONS = 8;
const NEEDS_REVIEW_PRIORITY = 25;
const VAGUE_PRIORITY = 90;
/** "Like Swiggy" hides most of the scope, so it is asked about early. */
const REFERENCE_PRIORITY = 22;

const QUOTE_FAILURE_TEXT: Record<QuoteFailure, string> = {
  empty: 'The AI gave no quote for this point.',
  too_short: 'The AI quote was too short to check.',
  too_long: 'The AI quote was too long to check.',
  too_broad: 'The AI quote covers most of the request, so it does not point to anything specific.',
  not_found: 'The AI quote was not found in the request.',
};

function describeHit(hit: VagueHit): string {
  return `"${hit.term}" is vague. ${hit.reason}`;
}

function compatibleHits(hits: VagueHit[], spans: Span[], category: Category): VagueHit[] {
  const kinds = KINDS_BY_CATEGORY[category];
  return hits.filter(
    (hit) =>
      (kinds === 'all' || kinds.includes(hit.kind)) &&
      spans.some((span) => spansOverlap(span, hit)),
  );
}

export interface BuildInput {
  text: string;
  /** The model's validated output, or null when running on rules alone. */
  model: ModelOutput | null;
  notices?: Notice[];
}

/**
 * Combines the two independent checks into the final labelled list. This is the only place
 * where labels are decided, and it can only lower a model label, never raise one.
 */
export function buildAnalysis({ text: rawText, model, notices = [] }: BuildInput): Analysis {
  const text = canonicalize(rawText);
  const source = prepareSource(text);
  const hits = scanVague(text);
  const projectType = model?.projectType ?? detectProjectType(text);
  const items: Item[] = [];
  let counter = 0;
  const nextId = () => `item-${(counter += 1)}`;
  const allNotices = [...notices];

  const injection = detectInjection(text);
  if (injection.length > 0) {
    allNotices.push({
      code: 'injection',
      level: 'warning',
      message:
        'This request contains text that looks like instructions to an AI. It was treated as plain text, but read the review carefully.',
    });
  }

  if (model) {
    for (const modelItem of model.items) {
      if (modelItem.label === 'missing') continue; // Missing items come from the checklist, in code.
      const result = verifyQuote(modelItem.sourceQuote, source);
      if (!result.ok) {
        items.push({
          id: nextId(),
          kind: 'extracted',
          category: modelItem.category,
          fieldId: FIELD_BY_CATEGORY[modelItem.category],
          claim: modelItem.claim,
          status: 'needs_review',
          quote: null,
          spans: [],
          reasons: [QUOTE_FAILURE_TEXT[result.reason]],
          foundBy: ['ai'],
          question: `Can you confirm this: ${modelItem.claim}?`,
          priority: NEEDS_REVIEW_PRIORITY,
        });
        continue;
      }
      const reasons = modelItem.reason ? [modelItem.reason] : [];
      let status: Status = modelItem.label === 'confirmed' ? 'confirmed' : 'unclear';
      let question: string | null = null;
      if (status === 'confirmed') {
        const unsupported = unsupportedFacts(modelItem.claim, [text]);
        if (unsupported.length > 0) {
          status = 'needs_review';
          reasons.unshift(
            `The summary contains ${unsupported.map(describeFact).join(', ')}, which the request does not state.`,
          );
          question = `Can you confirm this: ${modelItem.claim}?`;
        }
      }
      if (status !== 'needs_review') {
        const vague = compatibleHits(hits, result.spans, modelItem.category);
        if (vague.length > 0) {
          status = 'unclear';
          reasons.unshift(...vague.map(describeHit));
          question = vague[0].question;
        }
      }
      if (status === 'unclear' && question === null) {
        question = `Can you clarify this: ${modelItem.claim}?`;
      }
      items.push({
        id: nextId(),
        kind: 'extracted',
        category: modelItem.category,
        fieldId: FIELD_BY_CATEGORY[modelItem.category],
        claim: modelItem.claim,
        status,
        quote: result.quote,
        spans: result.spans,
        reasons,
        foundBy: ['ai'],
        question,
        priority: status === 'needs_review' ? NEEDS_REVIEW_PRIORITY : VAGUE_PRIORITY - 10,
      });
    }
  } else {
    for (const found of detectDeliverables(text)) {
      const vague = compatibleHits(hits, [found.span], 'deliverable');
      items.push({
        id: nextId(),
        kind: 'extracted',
        category: 'deliverable',
        fieldId: 'deliverables',
        claim: `Deliverable: ${found.quote}`,
        status: vague.length > 0 ? 'unclear' : 'confirmed',
        quote: found.quote,
        spans: [found.span],
        reasons: vague.map(describeHit),
        foundBy: ['rules'],
        question: vague[0]?.question ?? null,
        priority: VAGUE_PRIORITY - 10,
      });
    }
  }

  const conflicts = findConflicts(text);
  const decisionItems = getDecisions(projectType).map((definition) =>
    applyConflict(buildDecisionItem(definition, text, source, hits, model, nextId()), conflicts),
  );
  items.push(...decisionItems);
  for (let index = 0; index < items.length; index += 1) {
    if (items[index].kind === 'extracted') items[index] = applyConflict(items[index], conflicts);
  }

  const decisionStatus = new Map<DecisionId, Status>(
    decisionItems.map((item) => [item.decisionId as DecisionId, item.status]),
  );
  for (const hit of hits) {
    const covers = items.some(
      (item) => item.status !== 'confirmed' && anyOverlap(item.spans, [hit]),
    );
    const decision = DECISION_FOR_KIND[hit.kind];
    const handled = decision !== undefined && decisionStatus.get(decision) !== 'confirmed';
    if (covers || handled) continue;
    items.push({
      id: nextId(),
      kind: 'vague',
      category: VAGUE_CATEGORY[hit.kind],
      fieldId: VAGUE_FIELD[hit.kind],
      claim: `"${hit.term}" needs a concrete definition`,
      status: 'unclear',
      quote: hit.term,
      spans: [{ start: hit.start, end: hit.end }],
      reasons: [hit.reason],
      foundBy: ['rules'],
      question: hit.question,
      priority: hit.kind === 'reference' ? REFERENCE_PRIORITY : VAGUE_PRIORITY,
    });
  }

  const counts: Record<Status, number> = { confirmed: 0, unclear: 0, missing: 0, needs_review: 0 };
  for (const item of items) counts[item.status] += 1;

  return {
    text,
    mode: model ? 'ai' : 'rules-only',
    projectType,
    items,
    hits,
    conflicts,
    questions: buildQuestions(items),
    counts,
    injection,
    notices: allNotices,
  };
}

const CONFLICT_PRIORITY = 5;

/**
 * A decision with two different values in the request cannot be confirmed. The item becomes
 * Unclear, quotes both sides and asks which one applies. It never picks a side.
 */
function applyConflict(item: Item, conflicts: Conflict[]): Item {
  const conflict = conflicts.find((candidate) => {
    if (candidate.decisionId !== item.fieldId) return false;
    if (item.kind === 'decision') return true;
    // An extracted item is only affected when it quotes one of the two sides.
    return item.spans.some((span) => candidate.sides.some((side) => spansOverlap(span, side)));
  });
  if (!conflict) return item;
  return {
    ...item,
    status: 'unclear',
    quote: conflict.sides.map((side) => side.quote).join(' ... '),
    spans: conflict.sides.map(({ start, end }) => ({ start, end })),
    reasons: [conflict.reason, ...item.reasons.filter((reason) => reason !== conflict.reason)],
    foundBy: item.foundBy.includes('rules') ? item.foundBy : [...item.foundBy, 'rules'],
    question: conflict.question,
    priority: Math.min(item.priority, CONFLICT_PRIORITY),
  };
}

function buildDecisionItem(
  definition: DecisionDefinition,
  text: string,
  source: ReturnType<typeof prepareSource>,
  hits: VagueHit[],
  model: ModelOutput | null,
  id: string,
): Item {
  const rule = detectDecision(text, definition.id);
  const modelDecision = model?.decisions.find((d) => d.id === definition.id);
  const modelQuote = modelDecision?.addressed
    ? verifyQuote(modelDecision.sourceQuote, source)
    : null;
  const modelOk = modelQuote?.ok === true ? modelQuote : null;

  const base = {
    id,
    kind: 'decision' as const,
    category: 'other' as Category,
    decisionId: definition.id,
    fieldId: definition.id as BriefFieldId,
    priority: definition.priority,
  };

  const evidence = modelOk
    ? { quote: modelOk.quote, spans: modelOk.spans, foundBy: ['ai'] as CheckSource[] }
    : rule
      ? { quote: rule.quote, spans: [rule.span], foundBy: ['rules'] as CheckSource[] }
      : null;

  if (!evidence) {
    const reasons = ['The request does not say.'];
    if (modelDecision?.addressed && modelQuote && !modelQuote.ok) {
      reasons.push(QUOTE_FAILURE_TEXT[modelQuote.reason]);
    }
    const vagueKind = (Object.keys(DECISION_FOR_KIND) as VagueKind[]).find(
      (kind) => DECISION_FOR_KIND[kind] === definition.id,
    );
    const mention = detectMention(text, definition.id);
    const near = hits.filter(
      (hit) =>
        hit.kind === vagueKind ||
        // "Like Swiggy" says something about scope even when no scope word appears.
        (hit.kind === 'reference' && hitAppliesTo(hit, definition.id)) ||
        (mention !== null &&
          hitAppliesTo(hit, definition.id) &&
          sameSentence(text, mention.span, hit)),
    );
    if (mention !== null || near.length > 0) {
      // The client said something ("ASAP", "the budget is open"), just nothing usable: Unclear, in their words.
      return {
        ...base,
        claim: `${definition.label}: ${mention ? 'mentioned but not defined' : 'only vaguely stated'}`,
        status: 'unclear',
        quote: mention ? mention.quote : near.map((hit) => hit.term).join(' ... '),
        spans: mention ? [mention.span] : near.map(({ start, end }) => ({ start, end })),
        reasons: [
          ...(mention ? ['Mentioned, but no concrete value was found.'] : []),
          ...reasons.slice(1),
          ...near.map(describeHit),
        ],
        foundBy: ['rules'],
        question: near[0]?.question ?? definition.question,
      };
    }
    return {
      ...base,
      claim: `${definition.label}: not stated`,
      status: 'missing',
      quote: null,
      spans: [],
      reasons,
      foundBy: [],
      question: definition.question,
    };
  }

  const claim =
    modelOk && modelDecision?.summary
      ? modelDecision.summary
      : `${definition.label}: ${evidence.quote}`;
  const foundBy: CheckSource[] = [...evidence.foundBy];
  if (model && modelOk && rule) foundBy.push('rules');

  // A hedge in the same sentence ("maybe for iOS, not sure yet") undermines the evidence too.
  const vague = hits.filter(
    (hit) =>
      hitAppliesTo(hit, definition.id) &&
      evidence.spans.some(
        (span) =>
          spansOverlap(span, hit) || (hit.kind === 'hedge' && sameSentence(text, span, hit)),
      ),
  );
  if (vague.length > 0) {
    return {
      ...base,
      claim,
      status: 'unclear',
      quote: evidence.quote,
      spans: evidence.spans,
      reasons: vague.map(describeHit),
      foundBy,
      question: vague[0].question,
    };
  }

  if (modelOk) {
    const unsupported = unsupportedFacts(claim, [text]);
    if (unsupported.length > 0) {
      return {
        ...base,
        claim,
        status: 'needs_review',
        quote: evidence.quote,
        spans: evidence.spans,
        reasons: [
          `The summary contains ${unsupported.map(describeFact).join(', ')}, which the request does not state.`,
        ],
        foundBy,
        question: `Can you confirm this: ${claim}?`,
        priority: NEEDS_REVIEW_PRIORITY,
      };
    }
  }

  const bothChecksAgree = model === null || (modelOk !== null && rule !== null);
  if (bothChecksAgree) {
    return {
      ...base,
      claim,
      status: 'confirmed',
      quote: evidence.quote,
      spans: evidence.spans,
      reasons: [],
      foundBy,
      question: null,
    };
  }

  return {
    ...base,
    claim,
    status: 'unclear',
    quote: evidence.quote,
    spans: evidence.spans,
    reasons: [
      modelOk
        ? 'The AI found this, but the rule check did not recognise a concrete value. Please confirm.'
        : 'The rule check found this, but the AI did not. Please confirm.',
    ],
    foundBy,
    question: definition.question,
  };
}

export function buildQuestions(items: Item[]): Question[] {
  const seen = new Set<string>();
  const questions: Question[] = [];
  const open = items
    .filter((item) => item.status !== 'confirmed' && item.question)
    .sort((a, b) => a.priority - b.priority);
  for (const item of open) {
    const text = item.question as string;
    if (seen.has(text)) continue;
    seen.add(text);
    questions.push({
      id: `q-${questions.length + 1}`,
      itemId: item.id,
      text,
      priority: item.priority,
    });
    if (questions.length === MAX_QUESTIONS) break;
  }
  return questions;
}
