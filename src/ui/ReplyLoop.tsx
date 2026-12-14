'use client';

import { useId, useState } from 'react';
import type { Notice } from '@/domain/analysis';
import type { OpenField, Proposal, ReplyResponse } from '@/domain/reply';
import { MAX_REPLY_CHARS } from '@/domain/schema';
import { replyRemote, ApiError } from './api';
import { Notices } from './Notices';

interface Props {
  request: string;
  openFields: OpenField[];
  /** True when the user chose rules-only mode: nothing is sent to the AI. */
  rulesOnly: boolean;
  onAccept: (proposal: Proposal) => void;
  announce: (message: string) => void;
}

type Decision = 'accepted' | 'rejected';

export function ReplyLoop({ request, openFields, rulesOnly, onAccept, announce }: Props) {
  const id = useId();
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReplyResponse | null>(null);
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});

  async function check() {
    setBusy(true);
    setError(null);
    setResult(null);
    setDecisions({});
    try {
      const response = await replyRemote(request, reply, openFields);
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
    return <p>Every brief field has a value, so there is nothing left to ask.</p>;
  }

  const notices: Notice[] = result?.notices ?? [];
  const disabled = busy || reply.trim() === '' || rulesOnly;

  return (
    <div>
      <p className="mb-3 text-sm text-muted">
        When the client answers, paste their reply. The tool suggests updates and quotes the
        client’s words for each one. Nothing changes until you accept it.
      </p>
      {rulesOnly && (
        <p className="mb-3" role="note">
          Reading replies needs the AI check, which is switched off in rules-only mode.
        </p>
      )}
      <label htmlFor={`${id}-reply`} className="font-semibold">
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
      <p id={`${id}-count`} className="mt-1 text-sm text-muted">
        {reply.length} / {MAX_REPLY_CHARS} characters
      </p>
      <div className="mt-3">
        <button type="button" className="btn btn-primary" onClick={check} disabled={disabled}>
          {busy ? 'Checking reply…' : 'Check reply'}
        </button>
      </div>

      {error !== null && (
        <p role="alert" className="mt-3 font-semibold" style={{ color: 'var(--review-fg)' }}>
          {error}
        </p>
      )}

      {result !== null && (
        <div className="mt-5 flex flex-col gap-4" data-testid="reply-results">
          <Notices notices={notices} />
          {result.proposals.length === 0 && result.unresolved.length === 0 && (
            <p>The reply did not answer any open point that could be verified.</p>
          )}
          {result.proposals.length > 0 && (
            <section aria-labelledby={`${id}-proposals`}>
              <h4 id={`${id}-proposals`} className="text-lg font-bold">
                Suggested updates
              </h4>
              <ul className="mt-2 flex flex-col gap-3">
                {result.proposals.map((proposal) => {
                  const decision = decisions[proposal.id];
                  return (
                    <li key={proposal.id} className="card" data-testid="proposal">
                      <p className="font-semibold">
                        {proposal.label}: {proposal.value}
                      </p>
                      <blockquote className="quote">
                        <span className="text-sm">Client wrote: </span>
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
                            Accept<span className="sr-only"> update to {proposal.label}</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-small"
                            onClick={() => decide(proposal, 'rejected')}
                          >
                            Reject<span className="sr-only"> update to {proposal.label}</span>
                          </button>
                        </div>
                      ) : (
                        <p className="mt-2 font-semibold">
                          {decision === 'accepted' ? 'Accepted — brief updated.' : 'Rejected.'}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {result.unresolved.length > 0 && (
            <section aria-labelledby={`${id}-unresolved`}>
              <h4 id={`${id}-unresolved`} className="text-lg font-bold">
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
