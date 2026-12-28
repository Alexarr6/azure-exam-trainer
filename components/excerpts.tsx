'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { questionExcerpts } from '@/app/documents/source';

type Pictures = NonNullable<Awaited<ReturnType<typeof questionExcerpts>>>;

export function Excerpts({ id, total, onReady }: { id: string; total: number; onReady: (ready: boolean) => void }) {
  const [pictures, setPictures] = useState<Pictures>();
  const [retry, setRetry] = useState(0);
  const loaded = useRef(new Set<number>());
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let current = true;
    questionExcerpts(id).then(images => {
      if (current) setPictures(images?.length === total ? images : []);
    }, () => { if (current) setPictures([]); });
    return () => { current = false; };
  }, [id, total, retry]);

  if (!pictures) return <p className="note" role="status">Cargando el detalle del PDF…</p>;
  if (!pictures.length) return <div className="note" role="alert">
    No se pudo mostrar el contexto. Comprueba el PDF original.
    <button className="text-button" type="button" onClick={() => {
      loaded.current.clear(); setPictures(undefined); setRetry(retry + 1); onReady(false);
    }}>Reintentar</button>
  </div>;
  return <section className="exhibits" aria-label="Contexto del PDF">
    <div className="q-meta"><strong>Detalle del PDF</strong>
      <button className="text-button" type="button" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Ajustar' : 'Ampliar'}
      </button>
    </div>
    <div className={expanded ? 'excerpt large' : 'excerpt'} tabIndex={0}>
      {pictures.map(({ url, page }, i) => <Image key={page} unoptimized src={url} alt={'Enunciado y datos de la página ' + page}
        width={1100} height={800} loading="eager" onLoad={() => {
          loaded.current.add(i);
          if (loaded.current.size === total) onReady(true);
        }} onError={() => {setPictures([]); onReady(false);}} />)}
    </div>
  </section>;
}
