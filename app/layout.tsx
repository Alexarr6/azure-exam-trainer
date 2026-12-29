import './globals.css';
import './exercises.css';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/app-shell';

export const metadata = {
  title: { default: 'Biblioteca · Azure Trainer', template: '%s · Azure Trainer' },
  description: 'Convierte tus PDF de estudio en sesiones de práctica y repasa las soluciones.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body><AppShell>{children}</AppShell></body>
    </html>
  );
}
