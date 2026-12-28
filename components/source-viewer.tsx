'use client';

import Image from 'next/image';
import { useRef, useState } from 'react';
import { sourcePage } from '@/app/documents/source';
import { Icon } from '@/components/ui';

export function SourceViewer({ id, page, total }: { id: string; page: number; total: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [number, setNumber] = useState(page);
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function show(next: number) {
    if (loading) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    setNumber(next);
    setSrc(null);
    setLoading(true);
    const image = await sourcePage(id, next).catch(() => null);
    setSrc(image);
    setLoading(false);
  }

  return (
    <>
      <button type="button" className="text-button" disabled={loading} onClick={() => show(page)}>
        <Icon name="file" size={17} /> Ver PDF · pág. {page}
      </button>
      <dialog className="viewer" ref={dialog} aria-label="Página original" onClose={() => setSrc(null)}>
        <div className="viewer-head">
          <button type="button" className="square" onClick={() => show(number - 1)} disabled={loading || number <= 1} aria-label="Página anterior"><Icon name="prev" /></button>
          <strong>{number} / {total}</strong>
          <button type="button" className="square" onClick={() => show(number + 1)} disabled={loading || number >= total} aria-label="Página siguiente"><Icon name="next" /></button>
          <button type="button" className="square close" onClick={() => dialog.current?.close()} aria-label="Cerrar PDF"><Icon name="close"/></button>
        </div>
        <div className="paper" key={number}>
          {src ? <Image unoptimized src={src} width={1100} height={1500} alt={`Original, página ${number}`} />
            : <p role="status">{loading ? 'Cargando página…' : 'No se pudo abrir la página.'}</p>}
        </div>
      </dialog>
    </>
  );
}
