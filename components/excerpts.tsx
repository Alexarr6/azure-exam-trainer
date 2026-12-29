'use client';

import { useRef, useState } from 'react';
import { SourceImage } from '@/components/source-image';

export function Excerpts({ id, parts, onReady }: { id: string; parts: number[]; onReady?: (ready: boolean) => void }) {
  const loaded = useRef(new Set<number>());
  const [expanded, setExpanded] = useState(false);

  return <section className="exhibits" aria-label="Contexto de la pregunta">
    <div className="q-meta"><strong>Datos de la pregunta</strong>
      <button className="text-button" type="button" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Ajustar' : 'Ampliar'}
      </button>
    </div>
    <div className={expanded ? 'excerpt large' : 'excerpt'} tabIndex={0}>
      {parts.map((part, i) =>
        <SourceImage key={part} id={id} part={'excerpt-' + part} alt={'Detalle ' + (i + 1) + ' de ' + parts.length}
          onReady={ready => {
            if (ready) loaded.current.add(i);
            else loaded.current.delete(i);
            onReady?.(loaded.current.size === parts.length);
          }}/>
      )}
    </div>
  </section>;
}
