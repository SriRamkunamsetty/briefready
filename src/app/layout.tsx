import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import '@fontsource/instrument-serif/latin-400-italic.css';
import './globals.css';
import { MotionProvider } from '@/ui/animations/MotionProvider';

export const metadata: Metadata = {
  title: 'BriefReady: clarity before commitment',
  description:
    'Turn a vague client request into a verified project brief. See what is confirmed, unclear or missing, with the client’s own words quoted and checked, and get the questions to ask.',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#f8f7f4',
  colorScheme: 'light',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
