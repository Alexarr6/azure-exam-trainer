'use client';

import { useState } from 'react';
import type { StudyQuestion } from '@/lib/study';

type Props = {
  question: StudyQuestion;
  selected: string[];
  reveal: boolean;
  onSelect: (ids: string[]) => void;
};

export function Placements({ question, selected, reveal, onSelect }: Props) {
  const [active, setActive] = useState('');
  const form = question.revision!;
  const transferable = form.kind !== 'table';

  function place(index: number, id: string) {
    if (reveal || (id && !question.options.some(o => o.id === id))) return;
    const next = form.rows.map((_, i) => selected[i] || '');
    if (form.kind === 'order' && id) {
      const previous = next.indexOf(id);
      if (previous !== -1) next[previous] = next[index];
    }
    next[index] = id;
    setActive('');
    onSelect(next);
  }
  return <fieldset className="placements" disabled={reveal}>
    <legend>{!transferable ? 'Elige una opción por fila' : 'Arrastra las opciones o usa los desplegables'}</legend>
    {transferable && !reveal && <div className="tokens">
      {question.options.map(o => <button key={o.id} type="button" className="token" aria-pressed={active===o.id}
        draggable onDragStart={e => e.dataTransfer.setData('text/plain', o.id)}
        onClick={() => setActive(active === o.id ? '' : o.id)}>{o.label} · {o.text}</button>)}
    </div>}
    {form.rows.map((row, i) => {
      const expected = question.options.find(o => o.label === form.keys[i]);
      const right = selected[i] === expected?.id;
      return <div key={i} className="destination" onDragOver={e=>e.preventDefault()} onDrop={e=>{
        e.preventDefault();
        const value = e.dataTransfer.getData('text/plain');
        if (value) place(i,value);
      }}>
        <label>{row}
          <select value={selected[i] ?? ''} onChange={e=>place(i,e.target.value)}>
            <option value="">Elegir</option>
            {question.options.map(o => <option key={o.id} value={o.id}>{o.label} · {o.text}</option>)}
          </select>
        </label>
        {active && <button type="button" className="text-button" onClick={()=>place(i,active)}>Colocar aquí</button>}
        {reveal && <span className={right ? 'good tag' : 'warm tag'}>
          {right ? 'Correcta' : 'Solución · ' + expected?.label}
        </span>}
      </div>;
    })}
  </fieldset>;
}
