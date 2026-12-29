'use client';

import { useEffect, useId, useRef, useState, type PointerEvent } from 'react';
import { Icon } from '@/components/ui';
import { place, type Exercise } from '@/lib/native';
import { optionLabel } from '@/lib/review';

export type ExerciseProps = {
  form: Exercise;
  selected: string[];
  reveal: boolean;
  onSelect: (ids: string[]) => void;
  solution?: string[];
};

export function Result({ selected, solution, form, index }: Omit<ExerciseProps,'reveal'|'onSelect'> & {index:number}) {
  if (!solution) return null;
  const chosen = selected[index];
  const unordered = form.kind === 'subset';
  const right = chosen && (unordered ? solution.includes(chosen) : chosen === solution[index]);
  const choices = form.choices[form.kind === 'menu' ? index : 0];
  const expected = choices[form.ids.indexOf(solution[index])];
  return <span className={'row-result ' + (right ? 'good' : 'warm')}>
    <Icon name={right ? 'check' : 'close'} size={15}/>
    {right ? 'Correcta' : unordered ? 'Revisa la selección' : 'Respuesta correcta · ' + expected}
  </span>;
}

export function Placements(props: ExerciseProps) {
  const {form,selected,reveal,onSelect} = props;
  const [active,setActive] = useState('');
  const [over,setOver] = useState(-1);
  const [announcement,setAnnouncement] = useState('');
  const [showLists,setShowLists] = useState(false);
  const drag = useRef<{pointer:number; x:number; y:number; moved:boolean} | null>(null);
  const ignoreClick = useRef(false);
  const [preview,setPreview] = useState<{x:number;y:number;name:string}>();
  const board = useRef<HTMLFieldSetElement>(null);
  const info = useId();
  const choices = form.choices[0];
  const multiple = form.kind === 'match';
  const text = (id:string) => choices[form.ids.indexOf(id)];

  function assign(index:number,id:string) {
    if (reveal) return;
    const updated = place(form,selected,index,id);
    if (updated === selected) return;
    onSelect(updated);
    setOver(-1);
    setActive('');
    setAnnouncement(form.rows[index] + ' · ' + (text(id) || 'Sin asignar'));
  }

  function target(x:number,y:number) {
    const node = document.elementFromPoint(x,y)?.closest('[data-destination]');
    return node && board.current?.contains(node) ? Number(node.getAttribute('data-destination')) : -1;
  }

  function finish() {
    drag.current = null;
    setPreview(undefined);
    setOver(-1);
  }

  function move(event:PointerEvent<HTMLButtonElement>,id:string) {
    const start = drag.current;
    if (!start || start.pointer !== event.pointerId) return;
    const {clientX:x,clientY:y} = event;
    if (!start.moved && Math.hypot(x-start.x,y-start.y) < 6) return;
    start.moved = true;
    setOver(target(x,y));
    setPreview({x,y,name:text(id)});
  }

  useEffect(()=>{
    if (!preview) return;
    const {x,y}=preview;
    const speed = y < 62 ? -10 : y > window.innerHeight-62 ? 10 : 0;
    if (!speed) return;
    const timer=window.setInterval(()=>{
      window.scrollBy(0,speed);
      setOver(target(x,y));
    },20);
    return ()=>window.clearInterval(timer);
  },[preview]);

  return <fieldset className="placement-board" ref={board} disabled={reveal}
    onKeyDown={e => { if (e.key === 'Escape') { setActive(''); finish(); }}}>
    <legend>{form.kind === 'sequence' ? 'Ordena los pasos' : multiple ? 'Empareja las tarjetas' : 'Elige las tarjetas'}</legend>
    {!reveal && <p className="exercise-hint" id={info}>Arrastra una tarjeta o selecciónala y toca su destino.
      {multiple ? ' Puedes repetir una tarjeta.' : form.kind === 'subset' ? ' El orden es libre.' : ' Puedes cambiar el orden.'}</p>}
    <div className={'board-columns' + (reveal ? ' checked' : '')}>
      {!reveal && <div className="deck" role="group" aria-label="Tarjetas disponibles">
        {choices.map((caption,i) => {
          const id = form.ids[i];
          const used = selected.includes(id);
          return <button type="button" className={'study-card' + (used ? ' used' : '')} key={id}
            aria-pressed={active===id} aria-describedby={info} draggable={false}
            onPointerDown={e=>{
              if (!e.isPrimary || e.button !== 0 || drag.current) return;
              ignoreClick.current = false;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = {pointer:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
            }}
            onPointerMove={e=>move(e,id)}
            onPointerUp={e=>{
              const start=drag.current;
              if (!start || start.pointer !== e.pointerId) return;
              const at=target(e.clientX,e.clientY);
              ignoreClick.current=start.moved || at >= 0;
              if (at >= 0) assign(at,id);
              finish();
            }}
            onLostPointerCapture={finish}
            onPointerCancel={finish}
            onClick={e=>{
              if (!e.detail || !ignoreClick.current) {
                setActive(active===id?'':id);
                setAnnouncement('');
              }
              ignoreClick.current=false;
            }}>
            <span className="grip" aria-hidden="true">⠿</span>
            <span><b>{optionLabel(i)}</b> {caption}</span>
            {used && <span className="used-badge"><Icon name="check" size={16}/><span className="visually-hidden">En uso</span></span>}
          </button>;
        })}
      </div>}
      <div className="destinations" role="group" aria-label="Destinos">
        {form.rows.map((row,i)=>{
          const id=selected[i];
          const value=text(id);
          return <div key={i} data-destination={i} className={'destination-box' + (over===i?' over':'') + (value?' full':'')}>
            <div className="slot-main">
              <button type="button" className="slot-target" aria-label={row + ' · ' + (value || 'Sin asignar')}
                onClick={()=>{
                  if (active) assign(i,active);
                  else if (value) setActive(id);
                  else setAnnouncement('Selecciona antes una tarjeta.');
                }}>
                <span className="slot-title">{row}</span>
                {value ? <span><b>{optionLabel(form.ids.indexOf(id))}</b> {value}</span>
                  : <span className="slot-empty">{active ? 'Colocar aquí' : 'Soltar aquí'}</span>}
              </button>
              {value && !reveal && <button type="button" className="slot-clear" aria-label={'Vaciar ' + row} onClick={()=>assign(i,'')}>
                <Icon name="close" size={16}/></button>}
            </div>
            <Result {...props} index={i}/>
          </div>;
        })}
      </div>
    </div>
    {preview && <span aria-hidden="true" className="drag-preview" style={{left:preview.x,top:preview.y}}>{preview.name}</span>}
    {!reveal && <>
      <p className="exercise-hint board-status" role="status">{active ? 'Seleccionada · ' + text(active) : announcement}</p>
      <button type="button" className="text-button" aria-expanded={showLists} onClick={()=>setShowLists(!showLists)}>
        {showLists ? 'Ocultar listas' : 'Usar listas desplegables'}</button>
      {showLists && <div className="alternate-selects">
        {form.rows.map((row,i)=><label key={i}>{row}
          <select value={selected[i] ?? ''} onChange={e=>assign(i,e.target.value)}>
            <option value="">Sin asignar</option>
            {choices.map((choice,j)=><option key={j} value={form.ids[j]}>{optionLabel(j)} · {choice}</option>)}
          </select>
        </label>)}
      </div>}
    </>}
  </fieldset>;
}
