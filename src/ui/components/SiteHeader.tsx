'use client';

import { LogOut } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { getCsrfToken } from '@/ui/auth/csrf';
import { Logo } from './Logo';

export interface HeaderUser {
  maskedEmail: string;
}

export function SiteHeader({
  current,
  user = null,
  onSignOut,
}: {
  current: 'home' | 'workspace' | 'login';
  user?: HeaderUser | null;
  onSignOut?: () => void;
}) {
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    try {
      const csrf = await getCsrfToken();
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'x-csrf-token': csrf },
      });
    } catch {
      // Redirect cleanly even if the network request fails.
    } finally {
      onSignOut?.();
      window.location.assign(new URL('/login', window.location.origin).href);
    }
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/90 backdrop-blur-sm">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" aria-label="BriefReady home" className="rounded-lg">
          <Logo />
        </Link>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          <span className="hidden sm:block">
            <Link href="/#how-it-works" className="btn btn-ghost btn-small">
              How it works
            </Link>
          </span>
          {user ? (
            <>
              <span className="hidden sm:inline-flex">
                <span className="badge badge-neutral" data-testid="header-user">
                  {user.maskedEmail}
                </span>
              </span>
              {current !== 'workspace' && (
                <Link href="/workspace" className="btn btn-small btn-primary">
                  Open workspace
                </Link>
              )}
              <button
                type="button"
                className="btn btn-small"
                onClick={() => void handleLogout()}
                disabled={signingOut}
                data-testid="logout-button"
              >
                <LogOut size={15} aria-hidden="true" />
                {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
            </>
          ) : (
            <>
              {current !== 'login' && (
                <span className="hidden sm:inline-flex">
                  <Link href="/login" className="btn btn-small btn-ghost">
                    Sign in
                  </Link>
                </span>
              )}
              <Link
                href="/workspace"
                aria-current={current === 'workspace' ? 'page' : undefined}
                className={`btn btn-small ${current === 'workspace' ? '' : 'btn-primary'}`}
              >
                {current === 'workspace' ? 'Workspace' : 'Open workspace'}
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
