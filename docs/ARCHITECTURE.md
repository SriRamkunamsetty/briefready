# Architecture

```mermaid
flowchart LR
  A[Client request pasted by user] --> B[Canonicalise text]
  B --> C[Rule check<br/>vague terms, decision patterns]
  B --> D[AI check<br/>Gemini, structured output]
  D --> E[Validate: JSON syntax, schema]
  E --> F[Verify in code<br/>quote found? numbers supported?]
  C --> G[Reconcile]
  F --> G
  G --> H[Items: Confirmed / Unclear / Missing / Needs review]
  H --> I[Brief from Confirmed only]
  H --> J[Questions, prioritised]
  K[Client reply] --> L[AI proposes, code verifies] --> M[User accepts or rejects] --> I
  N[Revised request] --> O[Same analysis] --> P[Diff: added, dropped, changed]
```

Before anything is sent, the privacy shield masks contact details in the browser and restores them in the
result. Contradictions and product references come from the rule layer (`conflicts.ts`, `references.ts`) and
can only lower a label.

## Layers

| Folder       | Contents                                                                                                                                                                                                                                                                 | Rules                                                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain` | All decision logic: normalising, quote verifier, number provenance, vague-term lexicon, decision patterns, reconciler, contradiction and product-reference detectors, privacy shield, scope-change diff, readiness verdict, brief builder, reply loop, highlight builder | Pure functions. No React, no Next.js, no network. Enforced by ESLint (`no-restricted-imports`). Runs in the browser (rules-only mode) and on the server. |
| `src/server` | Gemini client (plain `fetch`), prompts, rate limiter, orchestration, request handlers                                                                                                                                                                                    | Depends on `domain`. The model is behind a `ModelClient` interface, so tests inject fakes.                                                               |
| `src/ui`     | React components, grouped by screen: `landing`, `workspace`, `evidence`, `brief`, `questions`, `client-reply`, `changes`, plus shared `components` and `animations`                                                                                                      | Depends on `domain`; never on `server`.                                                                                                                  |
| `src/app`    | Next.js pages and `/api/analyze`, `/api/reply`, `/api/health`                                                                                                                                                                                                            | Thin: wire handlers to real dependencies.                                                                                                                |

## Why the labels can be trusted

The AI can propose; only code can **confirm**.

1. **Verified citations.** A Confirmed item needs a quote that `verifyQuote` finds in the request after
   normalising curly quotes, dashes, case and spacing. `...` joins two separate parts of a sentence, in order.
   Quotes are never matched fuzzily; empty, tiny, oversized and near-whole-text quotes are rejected. Each
   quote maps to exact offsets, which is what drives the highlighting.
2. **Number provenance.** A claim may not contain a number, date or amount that is not in the request
   (`facts.ts`). Otherwise it is Needs review.
3. **Two independent checks, disagreement means ask.** The rule layer and the AI each look for every
   decision. Both agree and no vague term overlaps: Confirmed. Only one found it, or they differ: Unclear,
   and the disagreement becomes a question. Neither: Missing. A vague word (`modern`, `ASAP`) or a hedge in
   the same sentence lowers a label; nothing raises one.
4. **Missing comes from code.** The checklist of decisions is defined in code per project type. The model's
   own "missing" items are ignored.

## Request flow

1. `POST /api/analyze {text}`: validate, rate-limit, build prompt, call Gemini (temperature 0, JSON schema).
2. Parse and validate the answer; on a bad answer retry once; on failure fall back to the rule check with
   a visible notice.
3. `buildAnalysis` verifies, reconciles and returns items, vague hits, questions, counts, notices.
4. The browser renders highlights from the returned offsets, builds the brief from Confirmed items, and
   lets the user edit and copy.

Rules-only mode runs step 3 entirely in the browser with no model.
