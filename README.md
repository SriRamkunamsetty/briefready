# BriefReady

**Paste one messy client request. Get a brief you can trust, and the questions to ask.**

BriefReady reads a single project request and labels every point **Confirmed**, **Unclear** or
**Missing**, quoting the client's own words for each. It flags vague terms ("modern", "simple",
"ASAP"), lists the decisions nobody has made yet, drafts an editable brief and checklist from the
confirmed details only (everything else reads _To be confirmed_), and prepares a short prioritised list of
questions to send back. Built for the BriefReady (Project Brief Review) challenge by **Team SITA**.

Live demo: [briefready-two-zeta.vercel.app](https://briefready-two-zeta.vercel.app/) · Docs: [Architecture](docs/ARCHITECTURE.md) ·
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

| Problem-statement requirement                                                   | Where it lives                                                |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Paste one request, get an editable draft brief                                  | `src/ui/brief/BriefEditor.tsx`, `src/domain/brief.ts`         |
| Points labelled Confirmed / Unclear / Missing                                   | `src/domain/analysis.ts`                                      |
| Cite the phrase for Confirmed and Unclear                                       | `src/domain/verify.ts`, evidence cards in `src/ui/evidence/`  |
| Flag vague terms                                                                | `src/domain/lexicon.ts`, `src/domain/rules.ts`                |
| Identify undecided decisions                                                    | `src/domain/checklist.ts` (defined in code, per project type) |
| Brief and checklist from confirmed details only; unresolved = "To be confirmed" | `buildBrief`, `buildChecklist`                                |
| Short prioritised list of client questions to copy                              | `buildQuestions`, `src/ui/questions/QuestionsPanel.tsx`       |
| Edit and copy                                                                   | editable fields, copy as text / Markdown / chat message       |
| No integrations required                                                        | none; no accounts, no database                                |

## Screenshots

### Landing & Live Rule Preview

![Landing page with live rule-check preview](docs/screenshots/01-landing.png)

### Workspace Input & Live Privacy Shield

![Workspace input with live Privacy Shield detection](docs/screenshots/02-workspace-input.png)

### Evidence, Highlighted Request & Privacy Shield Disclosure

![Evidence tab with Privacy Shield masked payload and restored highlights](docs/screenshots/03-evidence-and-shield.png)

### Contradictions & Product Reference Detection

![Contradiction detector comparing conflicting budgets and product references](docs/screenshots/08-contradictions.png)

### Editable Draft Brief (Confirmed Only)

![Editable brief showing provenance badges and To be confirmed fields](docs/screenshots/04-brief-editor.png)

### Prioritised Client Questions

![Prioritised questions list ready to copy](docs/screenshots/05-questions.png)

### Client Reply Loop (Approve or Reject Proposals)

![Client reply tab with accepted and pending proposals](docs/screenshots/06-client-reply.png)

### Scope-Change Tracking

![Changes tab highlighting added scope and scope-creep alert](docs/screenshots/07-scope-changes.png)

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

### Added in Round 3

1. **Privacy shield** (`src/domain/redact.ts`). Before a request or reply leaves the browser, emails,
   phone numbers, UPI IDs, card-length numbers, Aadhaar/PAN-style IDs and API-key-like strings are replaced
   with tokens such as `[EMAIL_1]`. The AI works on the masked text; the browser then puts the real values
   back and remaps every highlight offset, so what you see is your original request. Amounts, dates and
   URLs are never masked, because the checks depend on them. "See exactly what the AI received" shows the
   masked copy. It does **not** detect names or street addresses, and the interface says so. A test
   proves that the restored result equals analysing the original directly.
   _Tests:_ `redact.test.ts` (37), e2e "privacy shield".
2. **Contradiction detector and product references** (`src/domain/conflicts.ts`, `references.ts`). When a
   request gives two different budgets, deadlines, page counts or revision counts, neither is Confirmed:
   both exact quotes are shown side by side with the question "which one is the budget?". It is cautious
   on purpose: ceilings and floors, per-month amounts, advances, start and meeting dates are not treated as
   clashes. "Like Swiggy" and "Zomato style" are flagged as undefined scope, with a question asking which
   screens and features are wanted and which are out.
   _Tests:_ `conflicts.test.ts` (30), `references.test.ts`, `analysis.test.ts`, eval cases, e2e.
3. **Scope-change tracking** (`src/domain/diff.ts`, Changes tab). Paste the client's revised request and
   see what was added, dropped or changed, with quotes from each version, and a plain alert when scope grew
   but the budget or deadline did not. The comparison itself makes no AI call and works in rules-only mode.
   _Tests:_ `diff.test.ts` (13), e2e "scope-change tracking".

Smaller additions: a readiness verdict (a stated rule of thumb: scope size, features, deadline and budget all
Confirmed, nothing contradictory), print or save as PDF for the brief, an offline client-reply check (the
rule layer reads a reply when the AI is off or fails, through the same safeguards), opt-in draft saving in
this browser only, and failure diagnostics: `GET /api/health` and a visible reason when the AI check falls
back (for example "out of quota (HTTP 429)"). The server logs one line per failed model call with the
status only, never any request text.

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

| Area              | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Code quality**  | TypeScript strict; ESLint with zero warnings allowed; Prettier; pure domain layer separated from UI and server by lint rules; named exports only.                                                                                                                                                                                                                                                                                                                                  |
| **Testing**       | 289 unit tests (Vitest) with a coverage gate (90% lines, 80% branches; last run 98.8% lines, 89.0% branches); 66 end-to-end tests (Playwright) against a mock Gemini server, covering the landing page, the full workflow, the stage tracker, the privacy shield, contradictions, scope-change tracking, the reply loop, failure modes and mobile layouts; CI runs everything.                                                                                                     |
| **Accessibility** | WCAG 2.2 AA target. axe scans (zero violations required) on the landing page and in every workspace state (empty, error, analysing, each results tab, reply results, contradictions, changes, warnings, mobile panes, tablet); status never shown by colour alone (icon + word + line style); keyboard-only flow tested; focus management and a live region announce results; 44 px targets; works at 360 px with no horizontal scroll; honours reduced motion and forced colours. |
| **Security**      | See [docs/SECURITY.md](docs/SECURITY.md): OWASP LLM Top 10 (2025) mapping, CSP and security headers, input caps, rate limit, no storage or logging of text, key only on the server.                                                                                                                                                                                                                                                                                                |
| **Efficiency**    | One model call per review (plus one retry only on an invalid answer), temperature 0, small structured output, no client-side framework beyond React and a lazily loaded animation library (`motion`), no third-party scripts, and fonts self-hosted from the build (no request to a font CDN).                                                                                                                                                                                     |

### Evaluation

`npm run eval` runs the rule check over 20 **synthetic**, hand-labelled requests (written for this
project; none are real client messages) and fails CI if any item is wrongly Confirmed.

| Metric (rule check only)         | Result                          |
| -------------------------------- | ------------------------------- |
| Vague-term recall / precision    | 100% / 100% (27 labelled terms) |
| Contradiction recall / false     | 2 of 2 / **0**                  |
| Decision accuracy                | 99.4% (159 of 160)              |
| Wrongly Confirmed                | **0**                           |
| Wrongly Missing (safe direction) | 1                               |

**Read these numbers honestly.** The set is small and was used while developing: the lexicon and patterns
were extended after the first run exposed gaps (three wrongly Confirmed items were found and fixed), and
four labels were corrected as mis-tagged. The four newest cases (two contradictions, one advance that is not a contradiction, one product reference) were written alongside the code that detects them, so they show the detectors work as designed, not that they generalise. These are development-set results, not a held-out benchmark.
The set is a regression guard. `npm run eval:live` runs the same cases through the real AI + rules.

## Design and interface

The interface follows the _BriefReady UI/UX blueprint_ supplied by the team: an editorial look
("Clarity before commitment."), light theme only, and purposeful motion.

- **Routes.** `/` is the landing page (headline, how it works, and a real example whose findings are the
  output of the rule layer, not mock-ups). `/workspace` is the tool.
- **Workspace.** Input, then a real analysis stage tracker, then a two-pane evidence workspace: the original
  request on the left with highlighted spans, tabs on the right (Evidence, Brief, Questions, Client reply, Changes).
  Selecting _Show in request_ on a card scrolls to and flashes the exact quoted span; _Edit in brief_ jumps to
  the matching field. Below 1024 px the panes become a Request / Results switcher.
- **Design system.** Tokens live in `src/app/globals.css`: ivory background, white cards, Royal Violet primary,
  status colours for Confirmed (green), Unclear (amber), Missing (red) and Needs review (slate blue). Type is
  Manrope (headings), Inter (body) and Instrument Serif italic (accent), self-hosted via Fontsource. Icons are
  Lucide.
- **Status is never colour alone.** Every status has an icon, a word and a line style in the request text
  (solid, wavy, dotted or double underline).
- **Motion.** CSS keyframes for page and panel entry, span reveal and citation flash; `motion` for the tab
  indicator, list staggering, copy confirmation and the verified-check draw. All of it is switched off under
  `prefers-reduced-motion`. The stage tracker only shows what really happened: the rule scan completes first,
  and the later stages stay pending until the server's answer arrives.
- **Palette deviations from the blueprint (for WCAG AA contrast).** Secondary text is `#67646C` (the blueprint's
  `#77747C` is 4.29:1 on ivory), status text uses darker shades of the blueprint colours, and form-control
  borders are `#8E8A93`. Dark mode was removed because the blueprint specifies a light theme.
- **UI folders** (`src/ui`): `landing`, `workspace`, `evidence`, `brief`, `questions`, `client-reply`,
  `components`, `animations`.

## Known limitations

- **The live AI path was not exercised against Google during development**: the build sandbox could
  not reach the Gemini API. The client, prompts and failure handling are tested against a mock and fakes.
  Run `npm run smoke:gemini` once with your key to verify the model name and request shape.
- Hinglish coverage is partial (a few words, not grammar): "photos main bhejunga" is not recognised as
  the client supplying content, so the rule check calls it Missing. Safe, but it costs a question.
- Product references are recognised from a list of well-known names plus a capitalised name after "like";
  an unusual phrasing can be missed. The contradiction detector covers budget, deadline, page and revision
  counts only, and is conservative, so some real clashes (for example across a long thread) are not flagged.
- The privacy shield does not detect names or addresses. Scope-change tracking compares what the rule scan
  recognises (features, pages, amounts, dates, revisions), so a change in wording it does not know is not shown.
- If the AI check failed, the cause is shown in the notice and at `/api/health`; the live Gemini path has
  still not been measured by this project's authors. Vercel's free plan keeps only one hour of runtime logs.
- The rate limiter is per instance; the CSP allows inline scripts (Next.js bootstrap). Both are explained,
  with mitigations, in [docs/SECURITY.md](docs/SECURITY.md).
- English-language UI only.
- Not measured: Lighthouse and Web Vitals scores, and a manual screen-reader pass (axe and keyboard tests are automated only).
- Drafts are saved only if you tick "Keep a draft on this device" (browser storage on that device only).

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
  through Claude Code, including the interface redesign. Every commit carries a `Co-Authored-By` trailer. The team directed the work,
  reviewed the output and can explain each part.
- **AI at runtime.** Google Gemini, through its REST API, for the AI check only; every output is verified
  in code.
- **Template.** The project was scaffolded with `create-next-app` (Next.js 16, TypeScript, Tailwind, ESLint),
  which produced the initial commit. Everything after that commit is original to this project.
- **Libraries.** Next.js, React, Zod, Tailwind CSS, `motion` (animation), `lucide-react` (icons), Fontsource packages for Manrope, Inter and Instrument Serif (SIL OFL fonts), Vitest, Playwright, axe-core and their dev tooling.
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
5. Speaker-aware chat import (who said what in a pasted thread), and change tracking across more than two versions.
