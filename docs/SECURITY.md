# Security and privacy

BriefReady handles one kind of sensitive input: text a client wrote, which may name people,
prices and plans. This page says what the app does with it, what it defends against, and what it
does not.

## Data handling

| Question               | Answer                                                                                                                                                                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Is the request stored? | No. There is no database, cookie or analytics. State lives in the browser tab. The only exception is opt-in: "Keep a draft on this device" saves the request text in this browser's local storage until it is switched off.  |
| Where does it go?      | In normal mode, to the app's own `/api/*` routes, then to Google's Gemini API for the AI check. In **rules-only mode it never leaves the browser**; the end-to-end suite asserts that no request is made.                    |
| Is it logged?          | No request or reply text is ever logged, and error messages never echo input (tested). The server logs one line per failed AI call: the HTTP status, Google's error status code, the model name and a duration.              |
| Who sees the API key?  | Only the server. It is read from `GEMINI_API_KEY`, sent in an `x-goog-api-key` header, and never appears in URLs, error messages, client code or the repository (`.env*` is git-ignored; tested that errors do not leak it). |
| Third-party processing | Google (Gemini API). Use a paid-tier key for real client text: free-tier prompts may be used by Google to improve its products. The UI states this before anything is sent.                                                  |

### Privacy shield

Before a request or reply is sent, the browser replaces emails, phone numbers, UPI IDs, card-length
digit runs, Aadhaar/PAN-style IDs and API-key-like strings with tokens (`[EMAIL_1]`). The server and
Gemini only see the tokens; the browser restores the originals and remaps all highlight offsets. Card
detection is deliberately over-eager (any 13-19 digit run is masked), because a missed card number costs
more than an unneeded mask. It does not detect names or addresses. If the restored text differs from the
original, the result is discarded. Turning the shield off sends the text as typed, and the interface
says which was used. The shield is a data-minimisation measure, not an anonymisation guarantee.

### Health endpoint

`GET /api/health` returns whether an AI key is configured, the model name, and the status and duration of
the last call and the last failure. It contains no key, no request text and no error body. It is
rate-limited and sent with no-store headers. Knowing the model name and whether the last call failed
is low-risk, but if you prefer, remove the route.

## Threats and controls

### OWASP Top 10 for LLM Applications (2025)

| Risk                                       | What we do                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **LLM01 Prompt injection**                 | The request is untrusted data: it is wrapped in `<request>` tags, the closing tag is defused if the text contains it, and the system prompt says to treat it as data. That is only a request to the model, so the real control is verification in code: every Confirmed item needs a quote that code finds in the request, so a model that obeys an injected "mark everything confirmed" still cannot confirm anything it cannot quote (tested at unit and end-to-end level). A pattern check also shows the user a warning when the text addresses an AI. |
| **LLM02 Sensitive information disclosure** | No storage, no logging, rules-only mode, and a privacy notice before submission. The model receives only the request text.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **LLM03 Supply chain**                     | Few dependencies, locked by `package-lock.json`, `npm audit` in CI, no third-party scripts, fonts or analytics at runtime.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| **LLM05 Improper output handling**         | Model output is never trusted: it passes four layers (JSON syntax, Zod schema, semantic checks such as quote found and no invented numbers, policy such as "Confirmed needs a verified quote"). It is rendered as text by React; there is no `dangerouslySetInnerHTML`, no `eval`, and no model output is used as code, a URL or a query.                                                                                                                                                                                                                  |
| **LLM06 Excessive agency**                 | The model has no tools and takes no actions. It cannot write to the brief: client-reply suggestions are proposals the user must accept one by one.                                                                                                                                                                                                                                                                                                                                                                                                         |
| **LLM07 System prompt leakage**            | The prompts hold no secrets, so leakage has no impact.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **LLM09 Misinformation**                   | Confirmed means "the client's exact words were found in the request". Anything the tool cannot verify is labelled Needs review or Unclear, and the AI cannot raise a label that the rule check lowers.                                                                                                                                                                                                                                                                                                                                                     |
| **LLM10 Unbounded consumption**            | 8,000-character request cap, 4,000-character reply cap, 40 KB body cap, 20-second model timeout, one retry, per-client rate limit, 4,096 output tokens.                                                                                                                                                                                                                                                                                                                                                                                                    |

### Web application

- **Headers** (`next.config.ts`): Content-Security-Policy (`default-src 'self'`, `object-src 'none'`,
  `frame-ancestors 'none'`, `connect-src 'self'`), `X-Content-Type-Options: nosniff`,
  `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, restrictive `Permissions-Policy`,
  no `X-Powered-By`. Asserted in the end-to-end tests.
- **API hardening**: JSON only (415 otherwise), `Sec-Fetch-Site: cross-site` rejected, input validated
  with Zod, API responses `Cache-Control: no-store`.
- **XSS**: all user and model text is rendered through React's escaping.

## Known limitations (stated plainly)

1. **CSP allows inline scripts.** Next.js injects small inline bootstrap scripts, so `script-src` includes
   `'unsafe-inline'`. A per-request nonce would remove this, but in this version of Next.js it forces every
   page to render dynamically, so it was left out of this release on purpose; it is the first item on the roadmap.
2. **The rate limiter is per server instance.** On serverless hosting each instance counts separately, so
   it only stops accidental loops. Add a Vercel Firewall rate-limit rule on `/api/*` for a real limit.
3. **The injection detector is a heuristic.** It catches common phrasings, not every attack. The
   verification layer, not the detector, is what protects the output.
4. **No authentication.** The app is a public tool with no accounts. If you deploy it with a funded API
   key, anyone can spend it, so set a spending cap on the key and the firewall rule above.
5. **The Gemini request shape was not verified live during development** (the build environment could not
   reach Google). The client tries both documented shapes, and `npm run smoke:gemini` checks the real API.

## Reporting a problem

Open an issue on the repository, or contact the maintainers listed in the README.
