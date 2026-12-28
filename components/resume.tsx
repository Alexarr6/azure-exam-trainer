'use client';

import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import { Icon } from '@/components/ui';

function subscribe() { return () => {}; }

function lastSession() {
  try {
    return localStorage.getItem('last-practice');
  } catch {
    return null;
  }
}

export function Resume({ ids }: { ids: string[] }) {
  const saved = useSyncExternalStore(subscribe, lastSession, () => null);
  if (!saved) return null;
  const query = new URLSearchParams(saved);
  if (query.get('start') !== '1' || !ids.includes(query.get('documentId') ?? '')) return null;
  return (
    <Link href={`/practice?${query}`} prefetch={false} className="text-button">
      Continuar la última sesión <Icon name="right" size={16} />
    </Link>
  );
}
