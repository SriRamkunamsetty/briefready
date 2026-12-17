'use client';

import { m } from 'motion/react';
import { ArrowRight, GitCompareArrows, Replace, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { buildAnalysis, type Analysis } from '@/domain/analysis';
import {
  compareAnalyses,
  type Change,
  type ChangeKind,
  type Cited,
  type Diff,
} from '@/domain/diff';
import { MAX_REQUEST_CHARS } from '@/domain/schema';
import { riseIn, staggerList } from '@/ui/animations/variants';
import { ShieldNote } from '@/ui/components/ShieldNote';
import { ApiError, analyzeRemote, type SentCopy } from '@/ui/workspace/api';

interface Props {
  /** The analysis the person is working from now. */
  baseline: Analysis;
  /** Rules-only mode: the revised request is read in the browser and never sent. */
  localOnly: boolean;
  shielded: boolean;
  /** Makes the revised request the current one, replacing the brief. */
  onAdopt: (text: string, analysis: Analysis, sent: SentCopy | null) => void;
  announce: (message: string) => void;
}

const KIND_LABEL: Record<ChangeKind, string> = {
  'scope-added': 'Added to scope',
  'scope-removed': 'Dropped from scope',
  'value-changed': 'Changed',
  'value-added': 'Newly stated',
  'value-removed': 'No longer stated',
  'now-confirmed': 'Now confirmed',
  'no-longer-confirmed': 'No longer confirmed',
  'conflict-new': 'New contradiction',
  'conflict-resolved': 'Contradiction settled',
};

const RAIL: Record<ChangeKind, string> = {
  'scope-added': 'rail-unclear',
  'scope-removed': 'rail-missing',
  'value-changed': 'rail-unclear',
  'value-added': 'rail-confirmed',
  'value-removed': 'rail-missing',
  'now-confirmed': 'rail-confirmed',
  'no-longer-confirmed': 'rail-unclear',
  'conflict-new': 'rail-unclear',
  'conflict-resolved': 'rail-confirmed',
};

function Quotes({ label, cited }: { label: string; cited: Cited[] }) {
  if (cited.length === 0) return null;
  return (
    <blockquote className="quote">
      <span className="quote-label">{label}</span>
      <q>{cited.map((entry) => entry.quote).join(' ... ')}</q>
    </blockquote>
  );
}

function ChangeCard({ change }: { change: Change }) {
  return (
    <m.li
      variants={riseIn}
      className={`card-flat ${RAIL[change.kind]}`}
      data-testid={`change-${change.kind}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="badge badge-neutral">{KIND_LABEL[change.kind]}</span>
        <span className="font-display font-bold">{change.label}</span>
      </div>
      <p className="muted mt-2 text-sm">{change.note}</p>
      <div className="mt-2 grid items-start gap-2 sm:grid-cols-[1fr_auto_1fr]">
        <Quotes label="Earlier version" cited={change.before} />
        {change.before.length > 0 && change.after.length > 0 && (
          <ArrowRight
            size={18}
            aria-hidden="true"
            className="mx-auto mt-6 hidden text-[var(--ink-2)] sm:block"
          />
        )}
        <Quotes label="Revised version" cited={change.after} />
      </div>
    </m.li>
  );
}

export function ChangesPanel({ baseline, localOnly, shielded, onAdopt, announce }: Props) {
  const id = useId();
  const [revised, setRevised] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<{
    diff: Diff;
    analysis: Analysis;
    text: string;
    sent: SentCopy | null;
  } | null>(null);

  async function compare() {
    setBusy(true);
    setError(null);
    setOutcome(null);
    let sent: SentCopy | null = null;
    try {
      let analysis: Analysis;
      if (localOnly || baseline.mode === 'rules-only') {
        analysis = buildAnalysis({ text: revised, model: null });
      } else {
        try {
          const remote = await analyzeRemote(revised, undefined, shielded);
          analysis = remote.analysis;
          sent = remote.sent;
        } catch (caught) {
          if (caught instanceof ApiError && !caught.retryable) throw caught;
          analysis = buildAnalysis({
            text: revised,
            model: null,
            notices: [
              {
                code: 'ai-unavailable',
                level: 'warning',
                message:
                  'The server could not be reached, so the revised request used the rule check only.',
              },
            ],
          });
        }
      }
      const diff = compareAnalyses(baseline, analysis);
      setOutcome({ diff, analysis, text: revised, sent });
      announce(
        diff.identical
          ? 'The revised request is identical to the earlier one.'
          : `${diff.changes.length} ${diff.changes.length === 1 ? 'change' : 'changes'} found.${diff.alert ? ' Scope was added.' : ''}`,
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  const modesDiffer = outcome !== null && outcome.analysis.mode !== baseline.mode;
  const disabled = busy || revised.trim() === '';

  return (
    <div className="flex max-w-3xl flex-col">
      <p className="muted mb-4 text-sm">
        Clients often add to a request after it is agreed. Paste the revised version and the tool
        shows what changed, in the client’s own words, and warns when scope grew without a change to
        the budget or the deadline.
      </p>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor={`${id}-revised`} className="font-display font-bold">
          Revised request
        </label>
        <button
          type="button"
          className="btn btn-small btn-ghost"
          onClick={() => setRevised(baseline.text)}
        >
          <Replace size={16} aria-hidden="true" />
          Start from the current request
        </button>
      </div>
      <textarea
        id={`${id}-revised`}
        className="field mt-1"
        rows={7}
        maxLength={MAX_REQUEST_CHARS}
        value={revised}
        onChange={(event) => setRevised(event.target.value)}
        aria-describedby={`${id}-count`}
      />
      <p id={`${id}-count`} className="muted mt-1 text-sm">
        {revised.length} / {MAX_REQUEST_CHARS} characters
        {localOnly ? ' · read in your browser only' : ''}
      </p>
      <div className="mt-3">
        <button type="button" className="btn btn-primary" onClick={compare} disabled={disabled}>
          <GitCompareArrows size={18} aria-hidden="true" />
          {busy ? 'Comparing…' : 'Compare versions'}
        </button>
      </div>

      {error !== null && (
        <p role="alert" className="mt-3 font-semibold" style={{ color: 'var(--missing-fg)' }}>
          {error}
        </p>
      )}

      {outcome !== null && (
        <div className="mt-5 flex flex-col gap-4" data-testid="changes-results">
          {outcome.sent !== null && <ShieldNote sent={outcome.sent} subject="request" />}
          {outcome.diff.identical ? (
            <p className="card-flat">The revised request is identical to the earlier one.</p>
          ) : (
            <>
              {outcome.diff.alert !== null && (
                <p
                  role="note"
                  className="card-flat rail-unclear flex items-start gap-2 font-semibold"
                  data-testid="scope-alert"
                >
                  <TriangleAlert size={18} aria-hidden="true" className="mt-1 shrink-0" />
                  {outcome.diff.alert}
                </p>
              )}
              {modesDiffer && (
                <p className="muted text-sm" role="note">
                  The two versions were not checked the same way (one used the AI, one the rule
                  check only), so the “confirmed” changes below may be incomplete. Added and dropped
                  values come from the rule scan and are not affected.
                </p>
              )}
              {outcome.diff.changes.length === 0 ? (
                <p className="card-flat">
                  The wording changed, but no feature, page, budget, deadline or revision value was
                  added, dropped or changed.
                </p>
              ) : (
                <m.ul
                  className="flex flex-col gap-3"
                  variants={staggerList}
                  initial="hidden"
                  animate="show"
                  data-testid="change-list"
                >
                  {outcome.diff.changes.map((change) => (
                    <ChangeCard key={change.id} change={change} />
                  ))}
                </m.ul>
              )}
              <div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onAdopt(outcome.text, outcome.analysis, outcome.sent)}
                >
                  Use the revised request as the current brief
                </button>
                <p className="muted mt-2 text-sm">
                  This replaces the current review and the brief, including any edits you made.
                </p>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
