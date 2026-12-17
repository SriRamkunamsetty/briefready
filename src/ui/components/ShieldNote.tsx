import { ShieldCheck, ShieldOff } from 'lucide-react';
import { describeFound } from '@/domain/redact';
import type { SentCopy } from '@/ui/workspace/api';

/**
 * Says what the privacy shield did for one AI call and lets the person read the exact text the
 * AI received, so the claim can be checked rather than trusted.
 */
export function ShieldNote({ sent, subject }: { sent: SentCopy; subject: 'request' | 'reply' }) {
  const summary = describeFound(sent.found);
  const Icon = sent.shielded ? ShieldCheck : ShieldOff;
  return (
    <div className="card-flat flex flex-col gap-2 text-sm" data-testid="shield-note">
      <p className="flex items-start gap-2">
        <Icon size={18} aria-hidden="true" className="mt-0.5 flex-none text-[var(--primary-ink)]" />
        <span>
          {!sent.shielded && <>The privacy shield was off, so the {subject} was sent as written.</>}
          {sent.shielded && summary !== '' && (
            <>
              <strong>Protected before AI:</strong> {summary} in your {subject} were replaced with
              placeholders before sending, and put back in these results.
            </>
          )}
          {sent.shielded && summary === '' && (
            <>
              <strong>Privacy shield on:</strong> no email addresses, phone numbers, ID or card
              numbers or keys were found in your {subject}.
            </>
          )}
        </span>
      </p>
      <details>
        <summary className="cursor-pointer font-semibold">See exactly what the AI received</summary>
        <pre
          className="mt-2 max-h-60 overflow-auto rounded-lg bg-[var(--surface-muted)] p-3 text-xs leading-6 whitespace-pre-wrap"
          data-testid="sent-copy"
        >
          {sent.text}
        </pre>
        <p className="muted mt-2">
          The shield finds contact details, ID and card numbers and keys by pattern. It cannot
          recognise names or addresses, so remove those yourself if they matter.
        </p>
      </details>
    </div>
  );
}
