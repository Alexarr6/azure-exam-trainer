'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const navItems = [
  { href: '/', label: 'Documents' },
  { href: '/practice', label: 'Practice' },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <>
      <header className="app-header">
        <div className="app-header-inner">
          <Link className="brand" href="/" aria-label="Azure Exam PDF Trainer home">
            <span className="brand-mark">AZ</span>
            <span>Azure Exam PDF Trainer</span>
          </Link>
          <nav className="top-nav" aria-label="Primary navigation">
            {navItems.map((item) => {
              const active = item.href === '/' ? pathname === '/' || pathname.startsWith('/documents') : pathname.startsWith(item.href);
              return (
                <Link key={item.href} href={item.href} className={active ? 'nav-link nav-link-active' : 'nav-link'} aria-current={active ? 'page' : undefined}>
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <main className="app-main">{children}</main>
    </>
  );
}
