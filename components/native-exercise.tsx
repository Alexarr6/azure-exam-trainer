'use client';

import { useEffect, useId, useState } from 'react';
import { readExercise } from '@/app/documents/native';
import { Placements, Result, type ExerciseProps } from '@/components/placements';
import { Icon } from '@/components/ui';
import { questionFormat } from '@/lib/formats';
import { place, writtenForm, type NativeData } from '@/lib/native';
import type { StudyQuestion } from '@/lib/study';

export function useExercise(question: StudyQuestion) {
  const {id,version,excerptCount,activity,revision} = question;
  const formType = questionFormat(question);
  const recover = question.sourcePage && question.needsReview && !question.options.length &&
    (formType === 'placement' || formType === 'hotspot') && !writtenForm(question);
  const needed = !!version && (!!excerptCount || (!revision && (!!activity || !!recover)));
  const [data,setData] = useState<NativeData | null>();
  const [retry,setRetry] = useState(0);
  useEffect(()=>{
    if (!needed || !version) return;
    let cancelled=false;
    readExercise(id,version).then(result=>{if (!cancelled) setData(result);})
      .catch(()=>{if (!cancelled) setData(null);});
    return ()=>{cancelled=true;};
  },[id,needed,version,retry]);
  return {data, waiting:needed && data===undefined, failed:needed && data===null,
    retry:()=>{setData(undefined);setRetry(v=>v+1);}};
}

function Matrix(props:ExerciseProps) {
  const {form,selected,onSelect,reveal} = props;
  const group = useId();
  return <div className="matrix-wrap">
    <table className="answer-matrix">
      <caption>Elige una opción por fila</caption>
      <thead><tr><th scope="col">Enunciado</th>{form.choices[0].map((word,i)=><th key={i} scope="col">{word}</th>)}</tr></thead>
      <tbody>{form.rows.map((row,i)=><tr key={i}>
        <th scope="row">{row}<Result {...props} index={i}/></th>
        {form.choices[0].map((word,j)=>{
          const checked=selected[i]===form.ids[j];
          const expected=props.solution?.[i]===form.ids[j];
          const state=expected ? 'right' : checked && props.solution ? 'wrong' : checked ? 'picked' : '';
          return <td key={j}>
            <label className={state}>
              <input type="radio" name={group+'-'+i} checked={checked} aria-label={row+' · '+word} disabled={reveal}
                onChange={()=>onSelect(place(form,selected,i,form.ids[j]))}/>
              <span>{word}</span>
              {expected && <Icon name="check" size={16}/>}
            </label>
          </td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

function Menus(props:ExerciseProps) {
  const {form,selected,onSelect,reveal} = props;
  const group = useId();
  return <div className="list-groups">
    {form.context && <div>
      <p className="exercise-hint">El texto se completa al elegir cada opción. Toca un hueco para ir a su lista.</p>
      <pre className="native-context">{form.context.split(/(\[\[\d{1,2}\]\])/g).map((part,k)=>{
        const slot = /^\[\[(\d{1,2})\]\]$/.exec(part);
        const row = slot ? Number(slot[1])-1 : -1;
        if (!form.choices[row]) return part;
        const choice = form.choices[row][form.ids.indexOf(selected[row])];
        return <button type="button" key={k} className={choice ? 'filled' : ''} disabled={reveal}
          aria-label={'Ir a la lista '+(row+1)+(choice ? ' · '+choice : '')}
          onClick={()=>{
            const field = document.getElementById(group+'-row-'+row);
            const input=field?.querySelector<HTMLInputElement>('input:checked') ?? field?.querySelector<HTMLInputElement>('input');
            input?.focus({preventScroll:true});
            field?.scrollIntoView({block:'center'});
          }}>{choice || 'Lista '+(row+1)}</button>;
      })}</pre>
    </div>}
    {form.rows.map((row,i)=><fieldset key={i} className="list-group" id={group+'-row-'+i} disabled={reveal}>
      <legend>{form.context ? 'Lista '+(i+1) : row || 'Lista ' + (i+1)}</legend>
      <div className="list-items">{form.choices[i].map((choice,j)=>{
        const id=form.ids[j];
        const picked=selected[i]===id;
        const expected=props.solution?.[i]===id;
        return <label key={j} className={expected?'right':picked && props.solution?'wrong':picked?'picked':''}>
          <input type="radio" name={group+'-'+i} checked={picked} onChange={()=>onSelect(place(form,selected,i,id))}/>
          <span>{choice}</span>{expected && <Icon name="check" size={16}/>}
        </label>;
      })}</div>
      <Result {...props} index={i}/>
    </fieldset>)}
  </div>;
}

function CheckGroups({form,selected,onSelect,reveal}:ExerciseProps) {
  return <div className="list-groups">
    <p className="exercise-hint">Marca todas las casillas que correspondan.</p>
    {form.choices.map((choices,i)=><fieldset key={i} className="list-group" disabled={reveal}>
      <legend>{form.rows[i]}</legend>
      <div className="list-items">{choices.map((choice,j)=>{
        const id='check-'+i+'-'+j;
        const picked=selected.includes(id);
        return <label key={j} className={picked?'picked':''}>
          <input type="checkbox" checked={picked}
            onChange={()=>onSelect(picked ? selected.filter(value=>value!==id) : [...selected,id])}/>
          <span>{choice}</span>
        </label>;
      })}</div>
    </fieldset>)}
  </div>;
}

export function WordChoices({lines,selected,onSelect,reveal}: {
  lines:string[]; selected:string[]; onSelect:(ids:string[])=>void; reveal:boolean;
}) {
  return <fieldset className="word-area" disabled={reveal}>
    <legend>Marca las palabras de tu respuesta</legend>
    {!reveal && <p className="exercise-hint">Toca una palabra para marcarla y vuelve a tocarla para quitarla.</p>}
    {lines.map((line,i)=><div className="word-line" key={i}>
      {line.trim().split(/\s+/).map((token,j)=>{
        const id='word-'+i+'-'+j;
        const picked=selected.includes(id);
        return <button type="button" key={j} aria-pressed={picked}
          onClick={()=>onSelect(picked ? selected.filter(value=>value!==id) : [...selected,id])}>{token}</button>;
      })}
    </div>)}
  </fieldset>;
}

export function NativeExercise(props: ExerciseProps) {
  const {form,selected,onSelect,reveal} = props;
  const chosen=selected.filter(Boolean).length;
  return <section className="native-exercise" aria-label="Tu respuesta">
    {form.incomplete && <p className="note">Faltan etiquetas por reconocer. Puedes comprobarlas en «Original» y completar el ejercicio.</p>}
    {form.kind==='grid' ? <Matrix {...props}/> :
      form.kind==='menu' ? <Menus {...props}/> :
      form.kind==='checks' ? <CheckGroups {...props}/> :
      form.kind==='words' ? <WordChoices lines={form.rows} selected={selected} onSelect={onSelect} reveal={reveal}/> :
      <Placements {...props}/>}
    {!reveal && <div className="exercise-summary">
      <span aria-live="polite">{form.kind==='checks' ? 'Casillas marcadas · ' + chosen : form.kind==='words' ? 'Palabras marcadas · ' + chosen : chosen + ' de ' + form.rows.length + ' completadas'}</span>
      <button type="button" className="text-button" disabled={!chosen} onClick={()=>onSelect([])}>Limpiar respuesta</button>
    </div>}
  </section>;
}

export function DataTables({tables}: {tables:string[][][]}) {
  return tables.map((table,i)=><div className="data-wrap" key={i} tabIndex={0} role="region" aria-label={'Tabla de datos '+(i+1)}>
    <table><caption>Datos de la pregunta{tables.length>1 && ' · '+(i+1)}</caption>
      <tbody>{table.map((row,j)=><tr key={j}><th scope="row">{row[0]}</th>
        {row.slice(1).map((value,k)=><td key={k}>{value}</td>)}
      </tr>)}</tbody>
    </table>
  </div>);
}
