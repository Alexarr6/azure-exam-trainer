import './globals.css';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

export const metadata = {
  title: 'Azure Exam PDF Trainer',
  description: 'Local-first PDF ingestion and practice workflow for Azure certification prep.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
