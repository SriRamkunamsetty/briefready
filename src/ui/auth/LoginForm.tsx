'use client';

import { ArrowRight, KeyRound, Lock, ShieldCheck, Sparkles, UserCheck } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { SiteFooter } from '@/ui/components/SiteFooter';
import { SiteHeader } from '@/ui/components/SiteHeader';
import { getCsrfToken } from './csrf';

interface Props {
  nextPath: string;
  demoAvailable: boolean;
  maskedDemoEmail: string | null;
}

/** Validates internal redirect targets to prevent open-redirect vulnerabilities. */
function safeRedirectTarget(candidate: string): string {
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.startsWith('/\\')) {
    return '/workspace';
  }
  return candidate;
}

export function LoginForm({ nextPath, demoAvailable, maskedDemoEmail }: Props) {
  const id = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState<'password' | 'demo' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getCsrfToken();
  }, []);

  async function submitCredentials(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBusy('password');
    try {
      const csrf = await getCsrfToken();
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrf,
        },
        body: JSON.stringify({ email, password }),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!response.ok) {
        setError(data?.error?.message ?? 'Invalid email or password.');
        return;
      }
      window.location.assign(new URL(safeRedirectTarget(nextPath), window.location.origin).href);
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function submitDemo() {
    setError(null);
    setBusy('demo');
    try {
      const csrf = await getCsrfToken();
      const response = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': csrf,
        },
      });
      const data = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (!response.ok) {
        setError(data?.error?.message ?? 'Could not sign in with the demo account.');
        return;
      }
      window.location.assign(new URL(safeRedirectTarget(nextPath), window.location.origin).href);
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to main content
      </a>
      <SiteHeader current="login" user={null} />

      <main
        id="main"
        className="hero-glow page-enter mx-auto w-full max-w-7xl px-4 pb-20 pt-10 sm:px-6 lg:pt-16"
      >
        <p className="eyebrow">Demo access</p>
        <h1 className="t-page mt-2 max-w-2xl">
          Sign in to open the <span className="serif-accent">workspace.</span>
        </h1>
        <p className="muted mt-3 mb-8 max-w-2xl text-lg">
          Verify client requests, mask personal details with the Privacy Shield, and manage the
          reply loop.
        </p>

        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <section aria-labelledby={`${id}-heading`} className="card">
            <h2 id={`${id}-heading`} className="t-card flex items-center gap-2">
              <KeyRound size={20} aria-hidden="true" className="text-[var(--primary-ink)]" />
              Account sign in
            </h2>

            {demoAvailable && (
              <div className="mt-5 rounded-xl border border-line bg-[var(--primary-soft)]/50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-display text-sm font-bold text-ink">
                    Quick demo account
                  </span>
                  {maskedDemoEmail && (
                    <span className="badge badge-neutral" data-testid="demo-masked-email">
                      {maskedDemoEmail}
                    </span>
                  )}
                </div>
                <p className="muted mt-1.5 text-sm">
                  Sign in with one click to test the full workspace without entering credentials.
                </p>
                <button
                  type="button"
                  className="btn btn-primary mt-3 w-full sm:w-auto"
                  onClick={() => void submitDemo()}
                  disabled={busy !== null}
                  data-testid="demo-login-button"
                >
                  <Sparkles size={17} aria-hidden="true" />
                  {busy === 'demo' ? 'Signing in…' : 'Sign in with Demo Account'}
                </button>
              </div>
            )}

            <div className="my-6 flex items-center gap-3">
              <hr className="divider flex-1" />
              <span className="muted text-xs font-semibold uppercase tracking-wider">
                Or use email & password
              </span>
              <hr className="divider flex-1" />
            </div>

            <form className="flex flex-col gap-4" onSubmit={(e) => void submitCredentials(e)}>
              <div>
                <label htmlFor={`${id}-email`} className="font-display block text-sm font-bold">
                  Email address
                </label>
                <input
                  id={`${id}-email`}
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  className="field mt-1.5"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                />
              </div>

              <div>
                <label htmlFor={`${id}-password`} className="font-display block text-sm font-bold">
                  Password
                </label>
                <input
                  id={`${id}-password`}
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  className="field mt-1.5"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                />
              </div>

              {error !== null && (
                <p
                  role="alert"
                  data-testid="login-error"
                  className="text-sm font-semibold"
                  style={{ color: 'var(--missing-fg)' }}
                >
                  {error}
                </p>
              )}

              <div className="mt-1">
                <button
                  type="submit"
                  className="btn btn-primary btn-large w-full sm:w-auto"
                  disabled={busy !== null}
                >
                  {busy === 'password' ? 'Signing in…' : 'Sign in'}
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </div>
            </form>
          </section>

          <aside aria-labelledby={`${id}-aside`} className="flex flex-col gap-4">
            <h2 id={`${id}-aside`} className="t-card">
              What’s inside
            </h2>
            <ul className="flex flex-col gap-3">
              <li className="card-flat rail-confirmed">
                <p className="flex items-center gap-2 font-display font-bold">
                  <ShieldCheck
                    size={18}
                    aria-hidden="true"
                    className="text-[var(--confirmed-fg)]"
                  />
                  Verified evidence & Privacy Shield
                </p>
                <p className="muted mt-1 text-sm">
                  Every quote is checked against the client’s text in code, and personal details are
                  masked before AI processing.
                </p>
              </li>
              <li className="card-flat rail-unclear">
                <p className="flex items-center gap-2 font-display font-bold">
                  <UserCheck size={18} aria-hidden="true" className="text-[var(--unclear-fg)]" />
                  Human-approved updates
                </p>
                <p className="muted mt-1 text-sm">
                  Client replies suggest updates with quotes, and scope changes trigger alerts
                  before anything reaches your brief.
                </p>
              </li>
              <li className="card-flat">
                <p className="flex items-center gap-2 font-display font-bold">
                  <Lock size={18} aria-hidden="true" className="text-[var(--primary-ink)]" />
                  Hardened demo session
                </p>
                <p className="muted mt-1 text-sm">
                  Signed HttpOnly cookie sessions expire after 8 hours. No client requests are
                  stored on the server.
                </p>
              </li>
            </ul>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
