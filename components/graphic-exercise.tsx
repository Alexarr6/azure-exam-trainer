'use client';

import Image from 'next/image';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { exerciseImage } from '@/app/documents/source';
import { destinationName, optionCount, optionName, type Zone } from '@/lib/activity';
import { optionLabel } from '@/lib/review';
import { activeGraphic, rowKeys, type StudyQuestion } from '@/lib/study';

export function location([left, top, right, bottom]: Zone): CSSProperties {
  return { left: left*100+'%', top: top*100+'%', width: (right-left)*100+'%', height: (bottom-top)*100+'%' };
}

export function Figure({ id, solution = false, onReady, children }: {
  id: string; solution?: boolean; onReady?: (value:boolean) => void; children?: ReactNode;
}) {
  const [url, setUrl] = useState<string | null>();
  const [zoom, setZoom] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    exerciseImage(id, solution ? 'solved' : 'blank').then(value => {
      if (current) setUrl(value);
    }, () => { if (current) setUrl(null); });
    return () => { current = false; };
  }, [id, solution, attempt]);
  if (url === undefined) return <p className="note" role="status">Cargando la imagen…</p>;
  if (!url) return <div className="note" role="alert">
    No se pudo cargar la imagen del PDF.
    <button className="text-button" type="button" onClick={() => {
      setUrl(undefined); setAttempt(attempt+1); onReady?.(false);
    }}>Reintentar</button>
  </div>;
  const title = solution ? 'Solución gráfica del PDF' : 'Área de respuesta';
  return <section className="exhibits diagram" aria-label={title}>
    <div className="q-meta"><strong>{title}</strong>
      <button className="text-button" type="button" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>
        {zoom ? 'Ajustar' : 'Ampliar'}
      </button>
    </div>
    <div className={'diagram-scroll' + (zoom ? ' zoomed' : '')} tabIndex={0}>
      <div className="diagram-surface">
        <Image unoptimized loading="eager" src={url} alt={title} width={1100} height={700}
          onLoad={() => onReady?.(true)} onError={() => { setUrl(null); onReady?.(false); }} />
        {children}
      </div>
    </div>
  </section>;
}

type Props = {
  question: StudyQuestion;
  selected: string[];
  reveal: boolean;
  onSelect: (ids: string[]) => void;
  onChoose: (id: string) => void;
  onReady: (value: boolean) => void;
};

export function GraphicExercise({ question, selected, reveal, onSelect, onChoose, onReady }: Props) {
  const [active, setActive] = useState('');
  const activity = activeGraphic(question);
  const zones = question.revision?.zones;
  const keys = rowKeys(question);
  const label = (id: string) => question.options.find(o => o.id === id)?.label;
  const movable = !!activity?.cards.length;
  const unordered = activity?.kind === 'subset';
  const assessed = reveal && !question.needsReview;

  function place(index: number, id: string) {
    if (!activity || reveal || (id && !question.options.slice(0,optionCount(activity,index)).some(o => o.id === id))) return;
    const updated = activity.slots.map((_, i) => selected[i] || '');
    if ((activity.kind === 'sequence' || unordered) && id) {
      const previous = updated.indexOf(id);
      if (previous !== -1) updated[previous] = updated[index];
    }
    updated[index] = id;
    setActive('');
    onSelect(updated);
  }

  return <div className="graphic">
    {activity && <p className="hint">{movable
      ? 'Arrastra cada tarjeta o toca una y después su destino. También puedes usar los selectores.'
      : 'Toca una opción por fila en la imagen o usa los selectores.'}</p>}
    {zones && <p className="hint">Toca las zonas de la imagen o elige las letras de abajo.</p>}
    <Figure id={question.id} onReady={onReady}>
      {zones?.map((zone, i) => {
        const option = question.options[i];
        return <button key={i} style={location(zone)} type="button" className="area custom-zone"
          disabled={reveal} aria-pressed={selected.includes(option.id)} onClick={() => onChoose(option.id)}
          aria-label={'Zona ' + option.label}>{option.label}</button>;
      })}
      {activity?.cards.map((box, i) => {
        const option = question.options[i];
        return <button type="button" key={i} disabled={reveal} className="area card-token" draggable={!reveal}
          aria-label={'Tarjeta ' + option.label} aria-pressed={active === option.id} style={location(box)}
          onDragStart={e => { e.dataTransfer.setData('text/plain', option.id); setActive(option.id); }}
          onClick={() => setActive(active === option.id ? '' : option.id)}><b>{option.label}</b></button>;
      })}
      {activity?.slots.map((row, i) => row.map((box, j) => {
        const value = selected[i];
        const picked = movable ? !!value : value === question.options[j].id;
        const text = destinationName(activity, i) + (movable
          ? (value ? ' · ' + label(value) : ' · vacío')
          : ' · ' + optionName(activity, j));
        return <button key={i+'-'+j} type="button" className={'area' + (movable ? ' receiver' : '')}
          style={location(box)} aria-label={text} aria-pressed={picked} disabled={reveal}
          onClick={() => place(i, movable ? active : question.options[j].id)}
          onDragOver={e => { if (movable) e.preventDefault(); }}
          onDrop={e => {
            e.preventDefault();
            if (movable) place(i,e.dataTransfer.getData('text/plain'));
          }}>
          {movable && <b>{label(value) || i+1}</b>}
        </button>;
      }))}
    </Figure>
    {activity && <fieldset className="graphic-picks" disabled={reveal}>
      <legend>{unordered ? 'Puedes colocarlas en cualquier orden' : 'Tus respuestas'}</legend>
      {activity.slots.map((_, i) => {
        const answer = label(selected[i]) ?? '';
        const right = unordered ? keys.includes(answer) : answer === keys[i];
        return <label key={i}>
          {destinationName(activity,i)}
          <select value={selected[i] ?? ''} onChange={e => place(i,e.target.value)}>
            <option value="">Elegir</option>
            {question.options.slice(0,optionCount(activity,i)).map((option, j) =>
              <option key={option.id} value={option.id}>{optionLabel(j)} · {optionName(activity,j)}</option>)}
          </select>
          {assessed && <span className={right ? 'good tag' : 'warm tag'}>
            {right ? 'Correcta' : unordered ? 'Revisa la selección' : 'Solución · ' + keys[i]}
          </span>}
        </label>;
      })}
    </fieldset>}
  </div>;
}
