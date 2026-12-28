'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

type Props = {
  id: string;
  part: string;
  alt: string;
  onReady?: (ready: boolean) => void;
};

export function SourceImage({ id, part, alt, onReady }: Props) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const retrying = state === 'failed' && attempt < 2;
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => {
      setState('loading');
      setAttempt(n => n + 1);
    }, attempt === 0 ? 500 : 1600);
    return () => clearTimeout(timer);
  }, [retrying, attempt]);

  if (state === 'failed' && !retrying) return <div className="preview-error" role="alert">
    <strong>{alt}</strong>
    <p>No se pudo abrir la imagen. Vuelve a intentarlo o abre esta pregunta desde la biblioteca.</p>
    <button className="text-button" type="button" onClick={() => {
      setAttempt(0);
      setState('loading');
    }}>Reintentar</button>
  </div>;

  const url = '/documents/media/' + encodeURIComponent(id) + '/' + part + '.jpg';
  return <>
    {state !== 'ready' && <p className="preview-loading" role="status">
      {retrying ? 'Volviendo a cargar la imagen…' : 'Cargando imagen…'}
    </p>}
    <Image key={attempt} unoptimized loading="eager" src={url + (attempt ? '?retry=' + attempt : '')}
      alt={alt} width={1100} height={780} className={state === 'ready' ? '' : 'preview-pending'}
      onLoad={() => { setState('ready'); onReady?.(true); }}
      onError={() => { setState('failed'); onReady?.(false); }} />
  </>;
}
