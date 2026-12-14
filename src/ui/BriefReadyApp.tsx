'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { buildAnalysis, type Analysis, type Status } from '@/domain/analysis';
import { buildBrief, editField, type BriefField } from '@/domain/brief';
import { canonicalize } from '@/domain/normalize';
import { applyProposal, type Proposal } from '@/domain/reply';
import { MAX_REQUEST_CHARS } from '@/domain/schema';
import { ApiError, analyzeRemote } from './api';
import { BriefEditor } from './BriefEditor';
import { HighlightedRequest } from './HighlightedRequest';
import { Notices } from './Notices';
import { QuestionsPanel } from './QuestionsPanel';
import { ReplyLoop } from './ReplyLoop';
import { ReviewList } from './ReviewList';
import { StatusBadge } from './StatusBadge';

const SHORT_EXAMPLE = 'Build a modern website quickly';
const MESSY_EXAMPLE =
  'hi bro, need a simple website for my shop asap. something like zomato but small. ' +
  'budget is flexible, maybe 20-25k. i will send the photos and text later. should look premium, etc.';

const COUNT_ORDER: Status[] = ['confirmed', 'unclear', 'missing', 'needs_review'];

type Phase = 'idle' | 'loading' | 'done';

export function BriefReadyApp() {
  const textId = useId();
  const [text, setText] = useState('');
  const [rulesOnly, setRulesOnly] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [inputError, setInputError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [fields, setFields] = useState<BriefField[]>([]);
  const [runId, setRunId] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const textRef = useRef<HTMLTextAreaElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const flip = useRef(false);

  function announce(message: string) {
    // Alternating a trailing space makes screen readers repeat an identical message.
    flip.current = !flip.current;
    setAnnouncement(flip.current ? message : `${message} `);
  }

  useEffect(() => {
    if (runId > 0) resultsRef.current?.focus();
  }, [runId]);

  function show(result: Analysis) {
    setAnalysis(result);
    setFields(buildBrief(result));
    setRunId((current) => current + 1);
    setPhase('done');
    announce(
      `Review ready: ${result.counts.confirmed} confirmed, ${result.counts.unclear} unclear, ${result.counts.missing} missing` +
        (result.counts.needs_review > 0 ? `, ${result.counts.needs_review} need review.` : '.'),
    );
  }

  async function run() {
    if (text.trim() === '') {
      setInputError('Paste a project request first.');
      textRef.current?.focus();
      return;
    }
    setInputError(null);
    setPhase('loading');
    announce('Reviewing the request.');
    if (rulesOnly) {
      show(
        buildAnalysis({
          text,
          model: null,
          notices: [
            {
              code: 'rules-only',
              level: 'info',
              message:
                'Rules-only mode: nothing was sent to an AI. Results are cautious, so fewer items can be Confirmed.',
            },
          ],
        }),
      );
      return;
    }
    try {
      show(await analyzeRemote(text));
    } catch (caught) {
      if (caught instanceof ApiError && !caught.retryable) {
        setPhase(analysis === null ? 'idle' : 'done');
        setInputError(caught.message);
        announce(caught.message);
        textRef.current?.focus();
        return;
      }
      show(
        buildAnalysis({
          text,
          model: null,
          notices: [
            {
              code: 'ai-unavailable',
              level: 'warning',
              message:
                'The server could not be reached, so the rule check ran in your browser instead. Results are cautious: fewer items can be Confirmed. You can try again.',
            },
          ],
        }),
      );
    }
  }

  function loadExample(example: string) {
    setText(example);
    setInputError(null);
    textRef.current?.focus();
  }

  function accept(proposal: Proposal) {
    setFields((current) => applyProposal(current, proposal));
  }

  const stale = analysis !== null && canonicalize(text) !== analysis.text;
  const openFields = fields
    .filter((field) => field.value === null)
    .map(({ id, label }) => ({ id, label }));
  const openQuestions =
    analysis === null
      ? []
      : analysis.questions.filter((question) => {
          const item = analysis.items.find((candidate) => candidate.id === question.itemId);
          const field = fields.find((candidate) => candidate.id === item?.fieldId);
          return field === undefined || field.value === null;
        });

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <div role="status" aria-live="polite" className="sr-only" data-testid="live-region">
        {announcement}
      </div>

      <header className="mx-auto w-full max-w-6xl px-4 pb-2 pt-8 sm:px-6">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">BriefReady</h1>
        <p className="mt-2 max-w-3xl text-lg text-muted">
          Paste one project request. See what is confirmed, unclear or missing, with the client’s
          own words quoted and checked. Get a draft brief and the questions to send back.
        </p>
      </header>

      <main
        id="main"
        className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-16 pt-4 sm:px-6"
      >
        <section aria-labelledby="input-heading" className="card">
          <h2 id="input-heading" className="text-xl font-bold">
            1. Paste the project request
          </h2>
          <form
            className="mt-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run();
            }}
            noValidate
          >
            <label htmlFor={textId} className="font-semibold">
              Project request
            </label>
            <textarea
              id={textId}
              ref={textRef}
              className="field mt-1"
              rows={7}
              maxLength={MAX_REQUEST_CHARS}
              value={text}
              onChange={(event) => setText(event.target.value)}
              aria-invalid={inputError !== null}
              aria-describedby={`${textId}-help ${inputError !== null ? `${textId}-error` : ''}`.trim()}
              placeholder="Paste an email, WhatsApp message or brief from a client…"
            />
            <p id={`${textId}-help`} className="mt-1 text-sm text-muted">
              {text.length} / {MAX_REQUEST_CHARS} characters. Works with English and Hinglish.
            </p>
            {inputError !== null && (
              <p
                id={`${textId}-error`}
                role="alert"
                className="mt-2 font-semibold"
                style={{ color: 'var(--review-fg)' }}
              >
                {inputError}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-primary" disabled={phase === 'loading'}>
                {phase === 'loading' ? 'Reviewing…' : 'Review this request'}
              </button>
              <button type="button" className="btn" onClick={() => loadExample(SHORT_EXAMPLE)}>
                Try the short example
              </button>
              <button type="button" className="btn" onClick={() => loadExample(MESSY_EXAMPLE)}>
                Try a messy chat example
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setText('');
                  setInputError(null);
                  textRef.current?.focus();
                }}
                disabled={text === ''}
              >
                Clear
              </button>
            </div>

            <div className="mt-4">
              <label className="flex min-h-11 items-start gap-3">
                <input
                  type="checkbox"
                  className="mt-1 size-5"
                  checked={rulesOnly}
                  onChange={(event) => setRulesOnly(event.target.checked)}
                />
                <span>
                  <span className="font-semibold">Rules-only mode</span>
                  <span className="block text-sm text-muted">
                    Nothing leaves your browser. Uses fixed rules instead of an AI, so it is more
                    cautious and confirms less.
                  </span>
                </span>
              </label>
            </div>
          </form>
          <p className="mt-4 text-sm text-muted">
            <strong>Privacy:</strong> unless rules-only mode is on, your request is sent to Google’s
            Gemini API for the AI check. BriefReady does not store it. Do not paste anything you are
            not allowed to share with a service provider.
          </p>
        </section>

        {analysis !== null && (
          <section
            aria-labelledby="results-heading"
            className="flex flex-col gap-6"
            data-testid="results"
          >
            <div>
              <h2 id="results-heading" ref={resultsRef} tabIndex={-1} className="text-xl font-bold">
                2. Review
              </h2>
              <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2" aria-label="Summary">
                {COUNT_ORDER.filter(
                  (status) => status !== 'needs_review' || analysis.counts.needs_review > 0,
                ).map((status) => (
                  <li
                    key={status}
                    className="flex items-center gap-2"
                    data-testid={`count-${status}`}
                  >
                    <StatusBadge status={status} />
                    <span className="text-lg font-bold">{analysis.counts[status]}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-sm text-muted">
                {analysis.mode === 'ai'
                  ? 'Two independent checks ran: an AI and a fixed rule check. Where they disagree, the point is marked Unclear and added to the questions.'
                  : 'Only the rule check ran. No AI was used.'}
              </p>
              {stale && (
                <p role="note" className="mt-2 font-semibold">
                  You changed the request after this review. Review it again to update the results.
                </p>
              )}
            </div>

            <Notices notices={analysis.notices} injection={analysis.injection} />

            <div className="grid items-start gap-6 lg:grid-cols-2">
              <div className="flex flex-col gap-6">
                <section aria-labelledby="request-heading" className="card">
                  <h3 id="request-heading" className="mb-3 text-lg font-bold">
                    Your request, highlighted
                  </h3>
                  <HighlightedRequest analysis={analysis} />
                </section>
                <section aria-labelledby="findings-heading" className="card">
                  <h3 id="findings-heading" className="mb-4 text-lg font-bold">
                    What the checks found
                  </h3>
                  <ReviewList analysis={analysis} announce={announce} />
                </section>
              </div>

              <div className="flex flex-col gap-6">
                <section aria-labelledby="brief-heading" className="card">
                  <h3 id="brief-heading" className="mb-2 text-lg font-bold">
                    Draft brief and checklist
                  </h3>
                  <BriefEditor
                    fields={fields}
                    items={analysis.items}
                    onChange={(id, value) => setFields((current) => editField(current, id, value))}
                    announce={announce}
                  />
                </section>
                <section aria-labelledby="questions-heading" className="card">
                  <h3 id="questions-heading" className="mb-2 text-lg font-bold">
                    Questions to send the client
                  </h3>
                  <QuestionsPanel questions={openQuestions} announce={announce} />
                </section>
                <section aria-labelledby="reply-heading" className="card">
                  <h3 id="reply-heading" className="mb-2 text-lg font-bold">
                    3. Client replied?
                  </h3>
                  <ReplyLoop
                    key={runId}
                    request={analysis.text}
                    openFields={openFields}
                    rulesOnly={analysis.mode === 'rules-only'}
                    onAccept={accept}
                    announce={announce}
                  />
                </section>
              </div>
            </div>
          </section>
        )}
      </main>

      <footer className="mx-auto w-full max-w-6xl px-4 pb-10 text-sm text-muted sm:px-6">
        <p>
          BriefReady is a drafting aid. It quotes the client’s words and checks them in code, but
          you decide what goes in the brief.
        </p>
      </footer>
    </>
  );
}
