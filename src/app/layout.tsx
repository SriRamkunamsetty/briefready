import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'BriefReady — turn a project request into a brief you can trust',
  description:
    'Paste one project request. See what is confirmed, unclear or missing, with the client’s own words quoted and checked. Get a draft brief and the questions to ask.',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
