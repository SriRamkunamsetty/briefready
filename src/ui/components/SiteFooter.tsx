import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:justify-between">
        <div className="max-w-md">
          <p className="font-display text-lg font-extrabold">BriefReady</p>
          <p className="serif-accent text-xl">Clarity before commitment.</p>
          <p className="muted mt-3 text-sm">
            A drafting aid. It quotes the client’s words and checks them in code, but labels can be
            wrong. Read the original request and decide for yourself.
          </p>
        </div>
        <div className="muted max-w-md text-sm">
          <p className="font-semibold text-ink">Built by Team SITA</p>
          <p className="mt-1">
            Written with an AI coding assistant (Claude) and checked by the team. The AI check at
            runtime uses Google Gemini. Nothing you paste is stored by BriefReady.
          </p>
          <p className="mt-3">
            <Link href="/workspace" className="underline underline-offset-4">
              Open the workspace
            </Link>
          </p>
        </div>
      </div>
    </footer>
  );
}
