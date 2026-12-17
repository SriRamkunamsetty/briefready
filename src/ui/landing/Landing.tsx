import Link from 'next/link';
import {
  ArrowRight,
  ClipboardPaste,
  Lock,
  MessageSquareQuote,
  ScanSearch,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { SiteFooter } from '@/ui/components/SiteFooter';
import { SiteHeader, type HeaderUser } from '@/ui/components/SiteHeader';
import { StatusBadge } from '@/ui/evidence/StatusBadge';
import { HeroPreview } from './HeroPreview';
import { buildExampleAnalysis, EXAMPLE_REQUEST } from './example';

const STEPS = [
  {
    icon: ClipboardPaste,
    title: 'Paste the request',
    text: 'One email, WhatsApp message or brief, up to 8,000 characters. English and Hinglish both work.',
  },
  {
    icon: ScanSearch,
    title: 'Two checks, then proof',
    text: 'A fixed rule check and an AI check each read the request. Every quote the AI gives is searched for in your text by code. If the checks disagree, the point becomes Unclear.',
  },
  {
    icon: MessageSquareQuote,
    title: 'Review, edit, ask',
    text: 'Get an editable brief built only from confirmed details, a checklist, and a short list of questions to send back. Paste the client’s answer and approve each update.',
  },
] as const;

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    title: 'Evidence before opinion',
    text: 'Confirmed and Unclear points always show the client’s exact words, found in the request by code. A quote that cannot be found cannot be Confirmed.',
  },
  {
    icon: UserCheck,
    title: 'You stay in control',
    text: 'Nothing is sent to a client and nothing in the brief changes without you. Updates from a client reply wait for your Accept.',
  },
  {
    icon: Lock,
    title: 'Private by design',
    text: 'No account, no database, no stored requests. Rules-only mode never leaves your browser.',
  },
] as const;

export function Landing({ user = null }: { user?: HeaderUser | null }) {
  const analysis = buildExampleAnalysis();
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <SiteHeader current="home" user={user} />
      <main id="main" className="page-enter">
        <section className="hero-glow">
          <div className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)] items-center gap-12 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.05fr_0.95fr] lg:pt-24">
            <div>
              <p className="eyebrow">Clarity before commitment</p>
              <h1 className="t-hero mt-5">
                Stop guessing. Start building with <span className="serif-accent">clarity.</span>
              </h1>
              <p className="muted mt-6 max-w-xl text-lg sm:text-xl">
                Turn vague client requests into verified project briefs. Know what’s confirmed,
                what’s unclear, and what you still need to ask.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link href="/workspace" className="btn btn-primary btn-large">
                  Analyse a project brief
                  <ArrowRight size={18} aria-hidden="true" />
                </Link>
                <Link href="#how-it-works" className="btn btn-large">
                  See how it works
                </Link>
              </div>
              <ul className="muted mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <li>No sign-up</li>
                <li>Nothing stored</li>
                <li>Works on a phone</li>
              </ul>
            </div>
            <div className="flex justify-center lg:justify-end">
              <HeroPreview analysis={analysis} />
            </div>
          </div>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="mx-auto w-full max-w-7xl scroll-mt-20 px-4 py-20 sm:px-6"
        >
          <p className="eyebrow">How it works</p>
          <h2 id="how-heading" className="t-page mt-3 max-w-2xl">
            Three steps from a messy message to a clear next move.
          </h2>
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="card flex flex-col gap-3">
                <span className="flex items-center gap-3">
                  <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-[var(--primary-ink)]">
                    <step.icon size={22} aria-hidden="true" />
                  </span>
                  <span className="font-display text-sm font-bold text-[var(--ink-2)]">
                    Step {index + 1}
                  </span>
                </span>
                <h3 className="t-card">{step.title}</h3>
                <p className="muted">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="example-heading" className="bg-surface">
          <div className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6">
            <p className="eyebrow">A real example</p>
            <h2 id="example-heading" className="t-page mt-3 max-w-3xl">
              “{EXAMPLE_REQUEST}” has {analysis.counts.confirmed} confirmed fact and{' '}
              {analysis.counts.unclear + analysis.counts.missing} open decisions.
            </h2>
            <p className="muted mt-4 max-w-2xl">
              This is the actual output of BriefReady’s rule check on that request, computed in your
              browser with no AI. Nothing is filled in: whatever the client did not say reads “To be
              confirmed”.
            </p>
            <div className="mt-10 overflow-x-auto rounded-2xl border border-line">
              <table className="w-full min-w-[34rem] border-collapse text-left">
                <caption className="sr-only">Findings for the example request</caption>
                <thead className="surface-muted text-sm">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Point
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Client’s words
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.items.map((item) => (
                    <tr key={item.id} className="border-t border-line align-top">
                      <th scope="row" className="px-4 py-3 font-medium">
                        {item.claim}
                      </th>
                      <td className="px-4 py-3">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-3">
                        {item.quote === null ? (
                          <span className="muted">Not in the request</span>
                        ) : (
                          <q className="font-medium">{item.quote}</q>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="principles-heading"
          className="mx-auto w-full max-w-7xl px-4 py-20 sm:px-6"
        >
          <p className="eyebrow">Why you can trust it</p>
          <h2 id="principles-heading" className="t-page mt-3 max-w-2xl">
            It never presents a guess as a fact.
          </h2>
          <ul className="mt-12 grid gap-5 md:grid-cols-3">
            {PRINCIPLES.map((principle) => (
              <li key={principle.title} className="card-flat flex flex-col gap-3">
                <principle.icon
                  size={24}
                  aria-hidden="true"
                  className="text-[var(--primary-ink)]"
                />
                <h3 className="t-card">{principle.title}</h3>
                <p className="muted">{principle.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mx-auto w-full max-w-7xl px-4 pb-24 sm:px-6">
          <div className="rounded-[1.75rem] bg-[var(--ink)] px-6 py-14 text-center text-white sm:px-12">
            <h2 className="t-page mx-auto max-w-2xl">
              Read the request once. Ask the right questions first.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-white/80">
              Paste a client message and see the review in seconds.
            </p>
            <Link
              href="/workspace"
              className="btn btn-primary btn-large mt-8 !border-white/0 !bg-white !text-[var(--primary-ink)] hover:!bg-[var(--primary-soft)]"
            >
              Analyse a project brief
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
