'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Icon, Wordmark } from '@/components/ui';

export function AppShell({ children }: { children: ReactNode }) {
  const practice = usePathname() === '/practice';
  return (
    <>
      <a className="skip" href="#content">Saltar al contenido</a>
      <header className="site-header">
        <div className="wrap header-inner">
          <Link href="/" aria-label="Azure Trainer, inicio"><Wordmark /></Link>
          <nav aria-label="Principal">
            <Link href="/" aria-current={!practice ? 'page' : undefined}><Icon name="book" /> Biblioteca</Link>
            <Link href="/practice" prefetch={false} aria-current={practice ? 'page' : undefined}><Icon name="play" /> Practicar</Link>
          </nav>
          <span className="local"><Icon name="lock" size={16} /> Entorno privado</span>
        </div>
      </header>
      <main id="content" className="wrap">{children}</main>
    </>
  );
}
