import Link from 'next/link';
import { Logo } from './Logo';

export function SiteHeader({ current }: { current: 'home' | 'workspace' }) {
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
          <Link
            href="/workspace"
            aria-current={current === 'workspace' ? 'page' : undefined}
            className={`btn btn-small ${current === 'workspace' ? '' : 'btn-primary'}`}
          >
            {current === 'workspace' ? 'Workspace' : 'Open workspace'}
          </Link>
        </nav>
      </div>
    </header>
  );
}
