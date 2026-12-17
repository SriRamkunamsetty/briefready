'use client';

import { m } from 'motion/react';
import { ArrowRight, Check, X } from 'lucide-react';
import { useId, useState } from 'react';
import type { Notice } from '@/domain/analysis';
import { TO_BE_CONFIRMED, type BriefField } from '@/domain/brief';
import {
  reviewReplyWithRules,
  ruleReplyNotice,
  type OpenField,
  type Proposal,
  type ReplyResponse,
} from '@/domain/reply';
import { MAX_REPLY_CHARS } from '@/domain/schema';
import { riseIn, staggerList } from '@/ui/animations/variants';
import { Notices } from '@/ui/components/Notices';
import { ShieldNote } from '@/ui/components/ShieldNote';
import { ApiError, replyRemote, type SentCopy } from '@/ui/workspace/api';

interface Props {
  request: string;
  openFields: OpenField[];
  /** Current brief fields, so each suggestion can show what it would replace. */
  fields: BriefField[];
  /** True when the user chose rules-only mode: the reply is read in the browser, never sent. */
  localOnly: boolean;
  /** Whether to mask personal details before the reply goes to the AI. */
  shielded: boolean;
  onAccept: (proposal: Proposal) => void;
  announce: (message: string) => void;
}

type Decision = 'accepted' | 'rejected';

export function ReplyLoop({
  request,
  openFields,
  fields,
  localOnly,
  shielded,
  onAccept,
  announce,
}: Props) {
  const id = useId();
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReplyResponse | null>(null);
  const [sent, setSent] = useState<SentCopy | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});

  async function check() {
    setBusy(true);
    setError(null);
    setResult(null);
    setSent(null);
    setDecisions({});
    try {
      let response: ReplyResponse;
      if (localOnly) {
        response = reviewReplyWithRules(
          reply,
          openFields,
          request,
          ruleReplyNotice(
            'rules-only',
            'Rules-only mode is on, so this reply stayed in your browser',
          ),
        );
      } else {
        const remote = await replyRemote(request, reply, openFields, shielded);
        response = remote.response;
        setSent(remote.sent);
      }
      setResult(response);
      announce(
        `${response.proposals.length} suggested ${response.proposals.length === 1 ? 'update' : 'updates'} to review.`,
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  function decide(proposal: Proposal, decision: Decision) {
    setDecisions((current) => ({ ...current, [proposal.id]: decision }));
    if (decision === 'accepted') onAccept(proposal);
    announce(
      decision === 'accepted'
        ? `${proposal.label} updated from the client’s reply.`
        : `Suggestion for ${proposal.label} rejected.`,
    );
  }

  if (openFields.length === 0) {
    return (
      <p className="card-flat">Every brief field has a value, so there is nothing left to ask.</p>
    );
  }

  const notices: Notice[] = result?.notices ?? [];
  const disabled = busy || reply.trim() === '';

  return (
    <div className="flex max-w-3xl flex-col">
      <p className="muted mb-4 text-sm">
        When the client answers, paste their reply. The tool suggests updates and quotes the
        client’s words for each one. Nothing changes until you accept it.
      </p>
      {localOnly && (
        <p className="card-flat mb-4" role="note">
          Rules-only mode is on: the reply is read in your browser with the fixed rule check. It
          covers budget, dates, pages, features, revisions and a few more points.
        </p>
      )}
      <label htmlFor={`${id}-reply`} className="font-display font-bold">
        Client’s reply
      </label>
      <textarea
        id={`${id}-reply`}
        className="field mt-1"
        rows={5}
        maxLength={MAX_REPLY_CHARS}
        value={reply}
        onChange={(event) => setReply(event.target.value)}
        aria-describedby={`${id}-count`}
      />
      <p id={`${id}-count`} className="muted mt-1 text-sm">
        {reply.length} / {MAX_REPLY_CHARS} characters
      </p>
      <div className="mt-3">
        <button type="button" className="btn btn-primary" onClick={check} disabled={disabled}>
          {busy ? 'Checking reply…' : 'Check reply'}
        </button>
      </div>

      {error !== null && (
        <p role="alert" className="mt-3 font-semibold" style={{ color: 'var(--missing-fg)' }}>
          {error}
        </p>
      )}

      {result !== null && (
        <div className="mt-5 flex flex-col gap-4" data-testid="reply-results">
          <Notices notices={notices} />
          {sent !== null && <ShieldNote sent={sent} subject="reply" />}
          {result.proposals.length === 0 && result.unresolved.length === 0 && (
            <p>The reply did not answer any open point that could be verified.</p>
          )}
          {result.proposals.length > 0 && (
            <section aria-labelledby={`${id}-proposals`}>
              <h4 id={`${id}-proposals`} className="t-card">
                Suggested updates
              </h4>
              <m.ul
                className="mt-3 flex flex-col gap-3"
                variants={staggerList}
                initial="hidden"
                animate="show"
              >
                {result.proposals.map((proposal) => {
                  const decision = decisions[proposal.id];
                  const current = fields.find((field) => field.id === proposal.fieldId)?.value;
                  return (
                    <m.li
                      key={proposal.id}
                      variants={riseIn}
                      className={`card-flat proposal ${
                        decision === 'accepted'
                          ? 'proposal-accepted'
                          : decision === 'rejected'
                            ? 'proposal-rejected'
                            : ''
                      }`}
                      data-testid="proposal"
                    >
                      <p className="font-display font-bold">{proposal.label}</p>
                      <div className="mt-2 grid items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
                        <p className="surface-muted px-3 py-2 text-sm">
                          <span className="quote-label">Now</span>
                          {current ?? TO_BE_CONFIRMED}
                        </p>
                        <ArrowRight
                          size={18}
                          aria-hidden="true"
                          className="mx-auto hidden rotate-0 text-[var(--ink-2)] sm:block"
                        />
                        <p className="rounded-xl bg-[var(--primary-soft)] px-3 py-2">
                          <span className="quote-label">Suggested</span>
                          <span className="font-semibold">{proposal.value}</span>
                        </p>
                      </div>
                      <blockquote className="quote">
                        <span className="quote-label">Client wrote</span>
                        <q>{proposal.quote}</q>
                      </blockquote>
                      {!proposal.corroborated && (
                        <p className="mt-2 text-sm">
                          Only the AI recognised this as an answer. Read the client’s words before
                          accepting.
                        </p>
                      )}
                      {decision === undefined ? (
                        <div className="mt-3 flex flex-wrap gap-3">
                          <button
                            type="button"
                            className="btn btn-primary btn-small"
                            onClick={() => decide(proposal, 'accepted')}
                          >
                            <Check size={16} aria-hidden="true" />
                            Accept<span className="sr-only"> update to {proposal.label}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-small"
                            onClick={() => decide(proposal, 'rejected')}
                          >
                            <X size={16} aria-hidden="true" />
                            Reject<span className="sr-only"> update to {proposal.label}</span>
                          </button>
                        </div>
                      ) : (
                        <m.p
                          initial={{ opacity: 0, scale: 0.92 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.25 }}
                          className="mt-3 inline-flex items-center gap-2 font-semibold"
                        >
                          {decision === 'accepted' ? (
                            <>
                              <Check size={18} aria-hidden="true" /> Accepted: brief updated.
                            </>
                          ) : (
                            <>
                              <X size={18} aria-hidden="true" /> Rejected: brief unchanged.
                            </>
                          )}
                        </m.p>
                      )}
                    </m.li>
                  );
                })}
              </m.ul>
            </section>
          )}
          {result.unresolved.length > 0 && (
            <section aria-labelledby={`${id}-unresolved`}>
              <h4 id={`${id}-unresolved`} className="t-card">
                Still open
              </h4>
              <ul className="mt-2 list-disc pl-5">
                {result.unresolved.map((entry) => (
                  <li key={entry.fieldId}>
                    <strong>{entry.label}:</strong> {entry.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
