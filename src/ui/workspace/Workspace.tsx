'use client';

import { AnimatePresence, m } from 'motion/react';
import {
  FilePlus2,
  FileText,
  ListChecks,
  MessageSquareReply,
  PencilLine,
  ScanSearch,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { buildAnalysis, type Analysis, type Status } from '@/domain/analysis';
import { buildBrief, editField, type BriefField } from '@/domain/brief';
import { buildSegments } from '@/domain/highlight';
import { canonicalize } from '@/domain/normalize';
import { createShield } from '@/domain/redact';
import { assessReadiness } from '@/domain/readiness';
import { applyProposal, type Proposal } from '@/domain/reply';
import { scanVague } from '@/domain/rules';
import type { BriefFieldId } from '@/domain/schema';
import { BriefEditor } from '@/ui/brief/BriefEditor';
import { ReadinessBanner } from '@/ui/components/ReadinessBanner';
import { ChangesPanel } from '@/ui/changes/ChangesPanel';
import { ReplyLoop } from '@/ui/client-reply/ReplyLoop';
import { Notices } from '@/ui/components/Notices';
import { ShieldNote } from '@/ui/components/ShieldNote';
import { SiteFooter } from '@/ui/components/SiteFooter';
import { SiteHeader, type HeaderUser } from '@/ui/components/SiteHeader';
import { Tabs, type TabDef } from '@/ui/components/Tabs';
import { EvidencePanel } from '@/ui/evidence/EvidencePanel';
import { HighlightedRequest, revealInRequest } from '@/ui/evidence/HighlightedRequest';
import { StatusBadge } from '@/ui/evidence/StatusBadge';
import { QuestionsPanel } from '@/ui/questions/QuestionsPanel';
import { ApiError, analyzeRemote, type SentCopy } from './api';
import { clearDraft, loadDraft, saveDraft } from './draft';
import { InputPanel } from './InputPanel';
import { StageTracker } from './StageTracker';
import { finishedStages, initialStages, type StageMap } from './stages';

const COUNT_ORDER: Status[] = ['confirmed', 'unclear', 'missing', 'needs_review'];

type Phase = 'input' | 'analysing' | 'review';
type TabId = 'evidence' | 'brief' | 'questions' | 'reply' | 'changes';
type Pane = 'request' | 'results';

/** Time the finished stage list stays visible before results replace it. Skipped for reduced motion. */
const SETTLE_MS = 700;

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function isDesktop(): boolean {
  return window.matchMedia('(min-width: 1024px)').matches;
}

/** " (2 details masked)" for the stage tracker, or nothing. */
function maskedNote(canonical: string, shielded: boolean): string {
  if (!shielded) return '';
  const count = createShield()
    .mask(canonical)
    .found.reduce((total, entry) => total + entry.count, 0);
  return count === 0 ? '' : ` (${count} personal ${count === 1 ? 'detail' : 'details'} masked)`;
}

function afterPaint(callback: () => void) {
  requestAnimationFrame(() => requestAnimationFrame(callback));
}

export function Workspace({ user = null }: { user?: HeaderUser | null }) {
  const [text, setText] = useState('');
  const [rulesOnly, setRulesOnly] = useState(false);
  /** The mode the current results were produced in; later toggling must not change the privacy promise. */
  const [ranLocalOnly, setRanLocalOnly] = useState(false);
  /** Privacy shield: mask contact details and keys before anything is sent to the AI. */
  const [shielded, setShielded] = useState(true);
  const [ranShielded, setRanShielded] = useState(true);
  const [sent, setSent] = useState<SentCopy | null>(null);
  /** Opt-in: keep the request text in this browser between visits. */
  const [keepDraft, setKeepDraft] = useState(false);
  const [phase, setPhase] = useState<Phase>('input');
  const [inputError, setInputError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [fields, setFields] = useState<BriefField[]>([]);
  const [stages, setStages] = useState<StageMap>(() => initialStages(false));
  const [scanText, setScanText] = useState('');
  const [tab, setTab] = useState<TabId>('evidence');
  const [pane, setPane] = useState<Pane>('results');
  const [runId, setRunId] = useState(0);
  const [announcement, setAnnouncement] = useState('');
  const textRef = useRef<HTMLTextAreaElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const flip = useRef(false);

  function announce(message: string) {
    // Alternating a trailing space makes screen readers repeat an identical message.
    flip.current = !flip.current;
    setAnnouncement(flip.current ? message : `${message} `);
  }

  // The review heading mounts after the previous screen has animated out, so focus it on mount.
  const focusHeading = useCallback((node: HTMLHeadingElement | null) => {
    headingRef.current = node;
    node?.focus();
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  // Restore a draft the person chose to keep. Storage is browser-only, so this waits for mount.
  useEffect(() => {
    const saved = loadDraft();
    if (saved === null) return;
    queueMicrotask(() => {
      setKeepDraft(true);
      setText(saved);
    });
  }, []);

  useEffect(() => {
    if (keepDraft) saveDraft(text);
  }, [keepDraft, text]);

  function changeKeepDraft(value: boolean) {
    setKeepDraft(value);
    if (!value) clearDraft();
  }

  async function finish(result: Analysis, modelFailed: boolean) {
    const brief = buildBrief(result);
    setFields(brief);
    setStages(finishedStages(result, brief, modelFailed));
    if (!prefersReducedMotion()) await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    setAnalysis(result);
    setTab('evidence');
    setPane('results');
    setRunId((current) => current + 1);
    setPhase('review');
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
    setRanLocalOnly(rulesOnly);
    setRanShielded(shielded);
    setSent(null);
    const canonical = canonicalize(text);
    setScanText(canonical);
    setStages(initialStages(rulesOnly));
    setPhase('analysing');
    announce('Analysing the request.');

    // Stage 1 is real and local: the fixed rule scan finishes before anything else starts.
    const hits = scanVague(canonical);
    setStages((current) => ({
      ...current,
      rules: {
        state: 'done',
        detail: `${hits.length} vague ${hits.length === 1 ? 'term' : 'terms'} flagged.`,
      },
      model: rulesOnly
        ? current.model
        : {
            state: 'active',
            detail: `Waiting for Gemini to reply…${maskedNote(canonical, shielded)}`,
          },
    }));

    if (rulesOnly) {
      await finish(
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
        false,
      );
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const remote = await analyzeRemote(text, controller.signal, shielded);
      setSent(remote.sent);
      await finish(remote.analysis, false);
    } catch (caught) {
      if (controller.signal.aborted) return;
      if (caught instanceof ApiError && !caught.retryable) {
        setPhase('input');
        setInputError(caught.message);
        announce(caught.message);
        textRef.current?.focus();
        return;
      }
      await finish(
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
        true,
      );
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function cancel() {
    abortRef.current?.abort();
    abortRef.current = null;
    setPhase('input');
    announce('Analysis cancelled. Your request is still here.');
    afterPaint(() => textRef.current?.focus());
  }

  function loadExample(example: string) {
    setText(example);
    setInputError(null);
    textRef.current?.focus();
  }

  function startOver() {
    setText('');
    setAnalysis(null);
    setFields([]);
    setInputError(null);
    setPhase('input');
    afterPaint(() => textRef.current?.focus());
  }

  function editRequest() {
    setPhase('input');
    afterPaint(() => textRef.current?.focus());
  }

  function showInRequest(markId: string) {
    const needsSwitch = !isDesktop();
    if (needsSwitch) setPane('request');
    afterPaint(() => {
      announce(
        revealInRequest(markId)
          ? 'Showing the words in your request.'
          : 'These words are covered by another highlight.',
      );
    });
  }

  function editInBrief(fieldId: BriefFieldId) {
    setTab('brief');
    setPane('results');
    afterPaint(() => document.getElementById(`brief-${fieldId}`)?.focus());
  }

  function adoptRevision(revisedText: string, revised: Analysis, revisedSent: SentCopy | null) {
    setText(revisedText);
    setScanText(revised.text);
    setSent(revisedSent);
    setFields(buildBrief(revised));
    setAnalysis(revised);
    setTab('evidence');
    setPane('results');
    setRunId((current) => current + 1);
    announce('The revised request is now the current review. The brief was rebuilt from it.');
  }

  function accept(proposal: Proposal) {
    setFields((current) => applyProposal(current, proposal));
  }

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
  const fieldLabels = Object.fromEntries(fields.map((field) => [field.id, field.label]));

  const tabs: TabDef<TabId>[] =
    analysis === null
      ? []
      : [
          {
            id: 'evidence',
            label: 'Evidence',
            count: analysis.items.length,
            panel: (
              <EvidencePanel
                analysis={analysis}
                fieldLabels={fieldLabels}
                onShow={showInRequest}
                onEdit={editInBrief}
              />
            ),
          },
          {
            id: 'brief',
            label: 'Brief',
            count: fields.filter((field) => field.value !== null).length,
            panel: (
              <BriefEditor
                fields={fields}
                items={analysis.items}
                onChange={(id, value) => setFields((current) => editField(current, id, value))}
                announce={announce}
              />
            ),
          },
          {
            id: 'questions',
            label: 'Questions',
            count: openQuestions.length,
            panel: <QuestionsPanel questions={openQuestions} announce={announce} />,
          },
          {
            id: 'reply',
            label: 'Client reply',
            panel: (
              <ReplyLoop
                key={runId}
                request={analysis.text}
                openFields={openFields}
                fields={fields}
                localOnly={ranLocalOnly}
                shielded={ranShielded}
                onAccept={accept}
                announce={announce}
              />
            ),
          },
          {
            id: 'changes',
            label: 'Changes',
            panel: (
              <ChangesPanel
                key={runId}
                baseline={analysis}
                localOnly={ranLocalOnly}
                shielded={ranShielded}
                onAdopt={adoptRevision}
                announce={announce}
              />
            ),
          },
        ];

  const scanSegments =
    phase === 'analysing'
      ? buildSegments(
          scanText,
          scanVague(scanText).map((hit, index) => ({
            id: `vague-${index}`,
            start: hit.start,
            end: hit.end,
            kind: 'vague' as const,
          })),
        )
      : [];

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <div role="status" aria-live="polite" className="sr-only" data-testid="live-region">
        {announcement}
      </div>
      <SiteHeader
        current="workspace"
        user={user}
        onSignOut={() => {
          setText('');
          setAnalysis(null);
          setFields([]);
        }}
      />

      <main
        id="main"
        className="mx-auto w-full max-w-7xl px-4 pb-28 pt-8 sm:px-6 lg:pb-16 lg:pt-12"
      >
        <AnimatePresence mode="wait" initial={false}>
          {phase === 'input' && (
            <m.div
              key="input"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
            >
              <p className="eyebrow">New brief</p>
              <h1 className="t-page mt-2 max-w-3xl">Paste one project request.</h1>
              <p className="muted mt-3 mb-8 max-w-2xl text-lg">
                See what is confirmed, unclear or missing, with the client’s own words quoted and
                checked, then get a draft brief and the questions to send back.
              </p>
              <InputPanel
                text={text}
                onText={setText}
                rulesOnly={rulesOnly}
                onRulesOnly={setRulesOnly}
                shielded={shielded}
                onShielded={setShielded}
                keepDraft={keepDraft}
                onKeepDraft={changeKeepDraft}
                error={inputError}
                onSubmit={() => void run()}
                onExample={loadExample}
                onClear={() => {
                  setText('');
                  setInputError(null);
                  textRef.current?.focus();
                }}
                textRef={textRef}
              />
            </m.div>
          )}

          {phase === 'analysing' && (
            <m.div
              key="analysing"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
              data-testid="analysing"
            >
              <p className="eyebrow">Working</p>
              <h1 className="t-page mt-2">Reading the request…</h1>
              <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
                <section aria-labelledby="scan-heading" className="card">
                  <h2 id="scan-heading" className="t-card mb-3 flex items-center gap-2">
                    <FileText size={20} aria-hidden="true" />
                    Your request
                  </h2>
                  <p className="whitespace-pre-wrap break-words text-lg leading-8">
                    {scanSegments.map((segment, index) =>
                      segment.kind === null ? (
                        <span key={segment.start}>{segment.text}</span>
                      ) : (
                        <mark
                          key={segment.start}
                          className="mark mark-vague scan-mark"
                          style={{ ['--d' as string]: `${index * 160}ms` }}
                        >
                          {segment.text}
                        </mark>
                      ),
                    )}
                  </p>
                  <p className="muted mt-4 text-sm">
                    Dotted words are vague terms found by the fixed rule scan.
                  </p>
                </section>
                <section aria-labelledby="stages-heading" className="card">
                  <h2 id="stages-heading" className="t-card mb-4 flex items-center gap-2">
                    <ScanSearch size={20} aria-hidden="true" />
                    What is happening
                  </h2>
                  <StageTracker stages={stages} />
                  <button type="button" className="btn mt-6" onClick={cancel}>
                    Cancel
                  </button>
                </section>
              </div>
            </m.div>
          )}

          {phase === 'review' && analysis !== null && (
            <m.div
              key="review"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
              data-testid="results"
            >
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="eyebrow">Review</p>
                  <h1 id="results-heading" ref={focusHeading} tabIndex={-1} className="t-page mt-2">
                    What the request says
                  </h1>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-small" onClick={editRequest}>
                    <PencilLine size={16} aria-hidden="true" />
                    Edit request
                  </button>
                  <button type="button" className="btn btn-small" onClick={startOver}>
                    <FilePlus2 size={16} aria-hidden="true" />
                    New analysis
                  </button>
                </div>
              </div>

              <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-3" aria-label="Summary">
                {COUNT_ORDER.filter(
                  (status) => status !== 'needs_review' || analysis.counts.needs_review > 0,
                ).map((status) => (
                  <li
                    key={status}
                    className="flex items-center gap-2"
                    data-testid={`count-${status}`}
                  >
                    <StatusBadge status={status} />
                    <span className="font-display text-2xl font-extrabold">
                      {analysis.counts[status]}
                    </span>
                  </li>
                ))}
              </ul>
              <ReadinessBanner verdict={assessReadiness(analysis)} />
              <p className="muted mt-3 max-w-3xl text-sm">
                {analysis.mode === 'ai'
                  ? 'Two independent checks ran: an AI and a fixed rule check. Where they disagree, the point is marked Unclear and added to the questions.'
                  : 'Only the rule check ran. No AI was used.'}
              </p>

              <div className="mt-5 flex flex-col gap-3">
                <Notices notices={analysis.notices} injection={analysis.injection} />
                {sent !== null && <ShieldNote sent={sent} subject="request" />}
              </div>

              <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                <section
                  aria-labelledby="request-heading"
                  className={`card lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-auto ${
                    pane === 'request' ? 'block' : 'hidden'
                  } lg:block`}
                >
                  <h2 id="request-heading" className="t-card mb-3 flex items-center gap-2">
                    <FileText size={20} aria-hidden="true" />
                    Original request
                  </h2>
                  <HighlightedRequest analysis={analysis} />
                </section>

                <div className={`min-w-0 ${pane === 'results' ? 'block' : 'hidden'} lg:block`}>
                  <Tabs tabs={tabs} active={tab} onChange={setTab} label="Review sections" />
                </div>
              </div>

              <nav
                aria-label="Switch between request and results"
                className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 p-2 backdrop-blur-sm lg:hidden"
              >
                <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
                  <button
                    type="button"
                    className="chip justify-center"
                    aria-pressed={pane === 'request'}
                    onClick={() => setPane('request')}
                  >
                    <FileText size={16} aria-hidden="true" />
                    Request
                  </button>
                  <button
                    type="button"
                    className="chip justify-center"
                    aria-pressed={pane === 'results'}
                    onClick={() => setPane('results')}
                  >
                    <ListChecks size={16} aria-hidden="true" />
                    Results
                    <MessageSquareReply size={0} aria-hidden="true" />
                  </button>
                </div>
              </nav>
            </m.div>
          )}
        </AnimatePresence>
      </main>
      <SiteFooter />
    </>
  );
}
