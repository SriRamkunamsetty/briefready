import { z } from 'zod';

export const MAX_REQUEST_CHARS = 8000;
export const MAX_REPLY_CHARS = 4000;
export const MAX_QUOTE_CHARS = 300;

export const CATEGORIES = [
  'deliverable',
  'feature',
  'constraint',
  'date',
  'responsibility',
  'style',
  'budget',
  'other',
] as const;
export const categorySchema = z.enum(CATEGORIES);
export type Category = z.infer<typeof categorySchema>;

export const PROJECT_TYPES = ['website', 'app', 'design', 'content', 'other'] as const;
export const projectTypeSchema = z.enum(PROJECT_TYPES);
export type ProjectType = z.infer<typeof projectTypeSchema>;

/** The decisions a request must settle before work starts. Defined in code, not by the model. */
export const DECISION_IDS = [
  'pages',
  'features',
  'deadline',
  'contentOwner',
  'doneCriteria',
  'budget',
  'revisions',
  'hosting',
] as const;
export const decisionIdSchema = z.enum(DECISION_IDS);
export type DecisionId = z.infer<typeof decisionIdSchema>;

export const modelLabelSchema = z.enum(['confirmed', 'unclear', 'missing']);

/*
 * Output contract for the model. Key order matters: `sourceQuote` comes before `label`
 * so the model commits to the client's exact words before choosing a label.
 */
export const modelItemSchema = z.object({
  category: categorySchema,
  claim: z.string().min(1).max(200),
  sourceQuote: z.string().max(MAX_QUOTE_CHARS),
  label: modelLabelSchema,
  reason: z.string().max(200),
});
export type ModelItem = z.infer<typeof modelItemSchema>;

export const modelDecisionSchema = z.object({
  id: decisionIdSchema,
  sourceQuote: z.string().max(MAX_QUOTE_CHARS),
  addressed: z.boolean(),
  summary: z.string().max(200),
});
export type ModelDecision = z.infer<typeof modelDecisionSchema>;

export const modelOutputSchema = z.object({
  projectType: projectTypeSchema,
  items: z.array(modelItemSchema).max(40),
  decisions: z.array(modelDecisionSchema).max(DECISION_IDS.length),
});
export type ModelOutput = z.infer<typeof modelOutputSchema>;

export const BRIEF_FIELD_IDS = [
  'deliverables',
  'pages',
  'features',
  'style',
  'deadline',
  'contentOwner',
  'responsibilities',
  'budget',
  'revisions',
  'hosting',
  'constraints',
  'doneCriteria',
] as const;
export const briefFieldIdSchema = z.enum(BRIEF_FIELD_IDS);
export type BriefFieldId = z.infer<typeof briefFieldIdSchema>;

export const modelProposalSchema = z.object({
  fieldId: briefFieldIdSchema,
  sourceQuote: z.string().max(MAX_QUOTE_CHARS),
  value: z.string().min(1).max(200),
});
export const modelReplyOutputSchema = z.object({
  proposals: z.array(modelProposalSchema).max(BRIEF_FIELD_IDS.length),
});
export type ModelReplyOutput = z.infer<typeof modelReplyOutputSchema>;

export const analyzeRequestSchema = z.object({
  text: z.string().min(1).max(MAX_REQUEST_CHARS),
});

export const replyRequestSchema = z.object({
  request: z.string().min(1).max(MAX_REQUEST_CHARS),
  reply: z.string().min(1).max(MAX_REPLY_CHARS),
  /** Fields that still read "To be confirmed"; only these can receive proposals. */
  openFields: z
    .array(z.object({ id: briefFieldIdSchema, label: z.string().max(80) }))
    .max(BRIEF_FIELD_IDS.length),
});

export const loginRequestSchema = z.object({
  email: z.string().trim().min(3).max(254),
  password: z.string().min(1).max(128),
});
