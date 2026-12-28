'use client';

import { useRef, useState } from 'react';
import { SourceImage } from '@/components/source-image';
import { Icon } from '@/components/ui';

export function SourceViewer({ id, page, total }: { id: string; page: number; total: number }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [number, setNumber] = useState<number | null>(null);

  return (
    <>
      <button type="button" className="text-button" onClick={() => {
        setNumber(page);
        dialog.current?.showModal();
      }}>
        <Icon name="file" size={17} /> Original · pág. {page}
      </button>
      <dialog className="viewer" ref={dialog} aria-label="Página original" onClose={() => setNumber(null)}>
        {number !== null && <>
          <div className="viewer-head">
            <button type="button" className="square" onClick={() => setNumber(number - 1)} disabled={number <= 1} aria-label="Página anterior"><Icon name="prev" /></button>
            <strong>{number} / {total}</strong>
            <button type="button" className="square" onClick={() => setNumber(number + 1)} disabled={number >= total} aria-label="Página siguiente"><Icon name="next" /></button>
            <button type="button" className="square close" onClick={() => dialog.current?.close()} aria-label="Cerrar PDF"><Icon name="close"/></button>
          </div>
          <div className="paper" key={number}>
            <SourceImage id={id} part={'page-' + number} alt={'Original, página ' + number} />
          </div>
        </>}
      </dialog>
    </>
  );
}
