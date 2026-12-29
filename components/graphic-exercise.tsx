'use client';

import { SourceImage } from '@/components/source-image';
import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Zone } from '@/lib/activity';

export function location([left, top, right, bottom]: Zone): CSSProperties {
  return { left: left*100+'%', top: top*100+'%', width: (right-left)*100+'%', height: (bottom-top)*100+'%' };
}

export function Figure({ id, solution = false, onReady, children }: {
  id: string; solution?: boolean; onReady?: (value:boolean) => void; children?: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(false);
  const title = solution ? 'Solución original' : 'Referencia original';
  return <section className="exhibits diagram" aria-label={title}>
    <div className="q-meta"><strong>{title}</strong>
      <button className="text-button" type="button" disabled={!ready} aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
        {zoom ? 'Ajustar' : 'Ampliar'}
      </button>
    </div>
    <div className={'diagram-scroll' + (zoom ? ' zoomed' : '')} tabIndex={0}>
      <div className="diagram-surface">
        <SourceImage id={id} part={solution ? 'solved' : 'blank'} alt={title}
          onReady={value => { setReady(value); onReady?.(value); }} />
        {ready && children}
      </div>
    </div>
  </section>;
}

export function Comparison({id,solution=false}: {id:string;solution?:boolean}) {
  const [expanded,setExpanded] = useState(false);
  return <details className="comparison" onToggle={e=>setExpanded(e.currentTarget.open)}>
    <summary>{solution ? 'Ver solución original' : 'Comparar con la imagen original'}</summary>
    {expanded && <Figure id={id} solution={solution}/>}
  </details>;
}
