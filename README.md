# BriefReady

**Paste one messy client request. Get a brief you can trust, and the questions to ask.**

BriefReady reads a single project request and labels every point **Confirmed**, **Unclear** or
**Missing**, quoting the client's own words for each. It flags vague terms ("modern", "simple",
"ASAP"), lists the decisions nobody has made yet, drafts an editable brief and checklist from the
confirmed details only (everything else reads _To be confirmed_), and prepares a short prioritised list of
questions to send back. Built for the BriefReady (Project Brief Review) challenge by **Team SITA**.

Live demo: _add your Vercel URL here after deploying_ · Docs: [Architecture](docs/ARCHITECTURE.md) ·
[Security and privacy](docs/SECURITY.md)

## Vertical and problem

**Vertical:** freelance and small-agency client work (web, app, design and content projects).

**Problem:** requests arrive as one-line emails and chat messages: "Build a modern website quickly".
Starting from a vague request is how scope, price and deadline disputes begin. The reviewer has to read
carefully, spot what is vague, work out what was never decided and write the follow-up questions, and
under time pressure that step gets skipped.

**Who it is for:** freelancers, small studios and project managers who receive requests and need to
decide quickly what to build and what to ask first.

## What it does

| Problem-statement requirement                                                   | Where it lives                                                    |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Paste one request, get an editable draft brief                                  | `src/ui/BriefEditor.tsx`, `src/domain/brief.ts`                   |
| Points labelled Confirmed / Unclear / Missing                                   | `src/domain/analysis.ts`                                          |
| Cite the phrase for Confirmed and Unclear                                       | `src/domain/verify.ts`, evidence cards in `src/ui/ReviewList.tsx` |
| Flag vague terms                                                                | `src/domain/lexicon.ts`, `src/domain/rules.ts`                    |
| Identify undecided decisions                                                    | `src/domain/checklist.ts` (defined in code, per project type)     |
| Brief and checklist from confirmed details only; unresolved = "To be confirmed" | `buildBrief`, `buildChecklist`                                    |
| Short prioritised list of client questions to copy                              | `buildQuestions`, `src/ui/QuestionsPanel.tsx`                     |
| Edit and copy                                                                   | editable fields, copy as text / Markdown / chat message           |
| No integrations required                                                        | none; no accounts, no database                                    |

## The three improvements

1. **Verified citations.** Every quote is checked in code against the request (ignoring curly quotes,
   dashes, case and spacing; never fuzzy) and mapped to exact character offsets, which also drive the
   highlighting. If a quote cannot be found, the item cannot be Confirmed: it becomes **Needs review**.
   Numbers, dates and amounts in a summary must also appear in the request.
   _Tests:_ `verify.test.ts`, `facts.test.ts`, `analysis.test.ts` ("verification failures"), e2e injection test.
2. **Two independent checks; disagreement means ask.** A fixed rule check and the AI each look at every
   decision. If they agree it is Confirmed; if only one found it, or a vague word or hedge sits on it, it
   is **Unclear** and becomes a question. The app also works with the rule check alone (rules-only mode,
   fully in the browser).
   _Tests:_ `analysis.test.ts` ("disagreement means ask", "rules-only mode"), e2e rules-only and AI-failure tests.
3. **Client reply loop with an approval step.** Paste the client's answer; the AI proposes updates to the
   still-open fields, each with the client's quoted words, checked in code. Nothing changes until you accept
   it, and accepted fields are labelled "From the client's reply".
   _Tests:_ `reply.test.ts`, e2e reply-loop tests (an invented suggestion is refused).

Also included: provenance labels on every brief field, a prompt-injection warning, privacy by default
(nothing stored, rules-only mode keeps text in the browser) and an accessible, mobile-first interface.

## How it works

```
request ──► canonicalise ──┬─► rule check ───────────────┐
                           └─► AI check (Gemini) ─► validate ─► verify quotes & numbers ─┤
                                                                                         ▼
                                                                  reconcile ─► Confirmed / Unclear / Missing / Needs review
                                                                                         ▼
                                                                  brief (Confirmed only) · questions · highlights
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the layers and the reasoning. In short: **the AI
can propose, only code can confirm.** The AI never decides what is Missing (the checklist is in code)
and can never raise a label that the rule check lowers.

## Approach and logic

- **Quote before label.** The model must copy the client's exact words before it chooses a label, and
  its output is validated against a strict schema (JSON syntax, shape, semantics, policy).
- **Vague terms** come from a curated lexicon (English and common Hinglish) grouped by what they leave
  undecided: style, time, quantity, quality, open-ended, hedges, budget words, scope. Each carries a reason
  and a ready question. A vague word only affects decisions it is relevant to ("quickly" lowers the
  deadline, not the style).
- **Mentioning is not answering.** "The budget is open" mentions the budget but gives no value: Unclear,
  never Confirmed. A hedge in the same sentence ("maybe for iOS, not sure yet") also lowers the label.
- **Prioritised questions.** Open items are ordered by what blocks work first (pages, features, deadline,
  content owner, done-criteria, budget, revisions, hosting), de-duplicated and capped at eight.
- **Failure behaves safely.** If the AI is unavailable, slow or returns something invalid, the app retries
  once and then falls back to the rule check with a visible notice, so it never silently looks more certain
  than it is.

## Assumptions

- One request per review; English or Hinglish text; up to 8,000 characters (replies 4,000).
- The brief is a **draft for a human**. Nothing is sent anywhere and no one is contacted.
- "Confirmed" means _stated concretely in the request_, not "true" or "feasible".
- The decision checklist (pages, features, deadline, content owner, definition of done, budget,
  revisions, hosting/platform/formats) is a sensible default for small web, app, design and content
  projects, not a universal template.
- Users who paste confidential text accept that, outside rules-only mode, it is processed by Google's
  Gemini API.

## Quality

| Area              | Evidence                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Code quality**  | TypeScript strict; ESLint with zero warnings allowed; Prettier; pure domain layer separated from UI and server by lint rules; named exports only.                                                                                                                                                                                          |
| **Testing**       | 153 unit tests (Vitest) with a coverage gate (90% lines, 80% branches; currently 98.8% lines, 91.5% branches); 20 end-to-end tests (Playwright) against a mock Gemini server; CI runs everything.                                                                                                                                          |
| **Accessibility** | WCAG 2.2 AA target. axe scans (zero violations required) in six states plus dark mode; status never shown by colour alone (icon + word + line style); keyboard-only flow tested; focus management and a live region announce results; 44 px targets; works at 360 px with no horizontal scroll; honours reduced motion and forced colours. |
| **Security**      | See [docs/SECURITY.md](docs/SECURITY.md): OWASP LLM Top 10 (2025) mapping, CSP and security headers, input caps, rate limit, no storage or logging of text, key only on the server.                                                                                                                                                        |
| **Efficiency**    | One model call per review (plus one retry only on an invalid answer), temperature 0, small structured output, no client-side framework beyond React, no third-party scripts or fonts.                                                                                                                                                      |

### Evaluation

`npm run eval` runs the rule check over 16 **synthetic**, hand-labelled requests (written for this
project; none are real client messages) and fails CI if any item is wrongly Confirmed.

| Metric (rule check only)         | Result                          |
| -------------------------------- | ------------------------------- |
| Vague-term recall / precision    | 100% / 100% (25 labelled terms) |
| Decision accuracy                | 98.4% (126 of 128)              |
| Wrongly Confirmed                | **0**                           |
| Wrongly Missing (safe direction) | 2                               |

**Read these numbers honestly.** The set is small and was used while developing: the lexicon and patterns
were extended after the first run exposed gaps (three wrongly Confirmed items were found and fixed), and
four labels were corrected as mis-tagged. These are development-set results, not a held-out benchmark.
The set is a regression guard. `npm run eval:live` runs the same cases through the real AI + rules.

## Known limitations

- **The live AI path was not exercised against Google during development**: the build sandbox could
  not reach the Gemini API. The client, prompts and failure handling are tested against a mock and fakes.
  Run `npm run smoke:gemini` once with your key to verify the model name and request shape.
- Hinglish coverage is partial (a few words, not grammar): "photos main bhejunga" is not recognised as
  the client supplying content, so the rule check calls it Missing. Safe, but it costs a question.
- References such as "like Swiggy" are not recognised as undefined scope by the rule check.
- The rate limiter is per instance; the CSP allows inline scripts (Next.js bootstrap). Both are explained,
  with mitigations, in [docs/SECURITY.md](docs/SECURITY.md).
- English-language UI only.

## Run it

Requires Node.js 22+.

```bash
npm ci
cp .env.example .env.local     # add GEMINI_API_KEY (optional: without it, rules-only still works)
npm run dev                    # http://localhost:3000
```

| Command                                                       | Purpose                                                               |
| ------------------------------------------------------------- | --------------------------------------------------------------------- |
| `npm run lint` · `npm run format:check` · `npm run typecheck` | Static checks                                                         |
| `npm test` · `npm run test:coverage`                          | Unit tests (with coverage gate)                                       |
| `npm run test:e2e`                                            | Build, then Playwright end-to-end and axe tests against a mock Gemini |
| `npm run eval` · `npm run eval:live`                          | Labelled-set evaluation (rules only / with the real AI)               |
| `npm run smoke:gemini`                                        | One real call to confirm key, model and request shape                 |

### Deploy on Vercel

1. Push this repository (single branch) to GitHub and import it in Vercel. No build settings are needed.
2. Add `GEMINI_API_KEY` under Environment Variables. Use a paid-tier key for real client text and set a
   spending cap. Optionally set `GEMINI_MODEL`.
3. Add a Firewall rate-limit rule on `/api/*` (the in-app limiter is a best-effort second layer).
4. After deploying, run `npm run smoke:gemini` locally with the same key to confirm the live path.

## Disclosures

- **AI assistance (build).** This project was written with Claude (Anthropic) as a coding assistant,
  through Claude Code. Every commit carries a `Co-Authored-By` trailer. The team directed the work,
  reviewed the output and can explain each part.
- **AI at runtime.** Google Gemini, through its REST API, for the AI check only; every output is verified
  in code.
- **Template.** The project was scaffolded with `create-next-app` (Next.js 16, TypeScript, Tailwind, ESLint),
  which produced the initial commit. Everything after that commit is original to this project.
- **Libraries.** Next.js, React, Zod, Tailwind CSS, Vitest, Playwright, axe-core and their dev tooling.
- **Evaluation data.** Synthetic and hand-written, as described above.

## Team SITA

| Member                          | Role                                                                                         |
| ------------------------------- | -------------------------------------------------------------------------------------------- |
| Mohan Sriram Kunamsetty (lead)  | Architecture, domain engine and verification logic, server and security, testing, deployment |
| Mohana Lakshmi Srija Kunamsetty | Evaluation set and labelling, UI review and accessibility checks, documentation, demo        |

_Roles follow the plan submitted in Round 1 (about 70% / 30%). Edit this table so it matches what each
member actually did before submitting; each member should be able to explain their part._

## Roadmap

1. Nonce-based CSP to remove `'unsafe-inline'` scripts.
2. Held-out evaluation set built from consented, anonymised real requests; per-language lexicons.
3. Shared rate limiting (Vercel KV or Upstash) and optional sign-in.
4. Import from email and chat exports; export to common brief templates.
5. Multi-request comparison and change tracking when a client revises the request.
