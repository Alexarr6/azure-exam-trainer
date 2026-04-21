import './globals.css';
import Link from 'next/link';
import type { ReactNode } from 'react';

export const metadata = {
  title: 'Azure Exam PDF Trainer',
  description: 'Local-first PDF ingestion and practice workflow for Azure certification prep.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main>
          <nav style={{ display: 'flex', gap: 16, marginBottom: 24, fontWeight: 700 }}>
            <Link href="/">Ingest</Link>
            <Link href="/practice">Practice</Link>
          </nav>
          {children}
        </main>
      </body>
    </html>
  );
}
