'use client';

import { useState, type FormEvent } from 'react';
import { ZoneEditor } from '@/components/zone-editor';
import { destinationName, formKind, optionName, type Zone } from '@/lib/activity';
import { saveReview } from '@/app/documents/edit';
import { contrastLocally } from '@/lib/local-assistant';
import { correctionSchema, officialLink, optionLabel, type Correction } from '@/lib/review';
import type { Exercise } from '@/lib/native';
import type { StudyQuestion } from '@/lib/study';

type EditorKind = Correction['kind'] | 'menu';

function entries(text: string) {
  return text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

export function RevisionEditor({ question,exercise }: { question: StudyQuestion; exercise?:Exercise }) {
  const revision = question.revision;
  const activity = question.activity;
  const nativeOptions = exercise?.choices.length === 1 ? exercise.choices[0] : undefined;
  const nativeKind = exercise?.kind === 'menu' ? 'menu' : exercise?.kind === 'grid' ? 'table' : exercise?.kind === 'match' ? 'match' :
    exercise?.kind === 'sequence' && exercise.rows.length === nativeOptions?.length ? 'order' : undefined;
  const [kind, setKind] = useState<EditorKind>(revision?.choicesByRow ? 'menu' :
    revision?.kind ?? nativeKind ?? (activity ? formKind(activity) : 'choice'));
  const [lists,setLists] = useState(() => exercise?.kind === 'menu' ? exercise.choices.map(g=>g.join('\n')) : []);
  const [context,setContext] = useState(exercise?.context ?? '');
  const [zones,setZones] = useState<Zone[]>(revision?.zones ?? []);
  const [prompt, setPrompt] = useState(question.questionText);
  const [choices, setChoices] = useState((nativeOptions ?? question.options.map((o,i) => !revision && activity ? optionName(activity,i) : o.text)).join('\n'));
  const [tasks, setTasks] = useState(revision?.rows.join('\n') ?? (exercise?.kind !== 'words' ? exercise?.rows.join('\n') : undefined) ?? activity?.slots.map((_,i) => destinationName(activity,i)).join('\n') ?? '');
  const [evidence, setEvidence] = useState(revision?.evidence ?? '');
  const [url, setUrl] = useState(revision?.url ?? '');
  const [message, setMessage] = useState('');
  const [suggestion, setSuggestion] = useState('');
  const [busy, setBusy] = useState(false);
  const labels = entries(tasks);
  const groups = kind === 'menu' ? labels.slice(0,24).map((_,i)=>entries(lists[i] ?? '')) : [];
  const options = kind === 'menu' ? Array.from({length:Math.min(10,Math.max(0,...groups.map(g=>g.length)))},(_,i)=>'Posición '+optionLabel(i)) :
    kind === 'zones' ? zones.map((_,i)=>'Zona ' + optionLabel(i)) : entries(choices);
  const rows = kind === 'choice' || kind === 'zones' ? [] : kind === 'order' ?
    options.map((_, i) => 'Paso ' + (i + 1)) : labels;
  const disputed = question.flags.includes('library-conflict') || question.flags.includes('superseded');
  const article = question.referencesRaw?.split('\n').find(officialLink);
  async function assist() {
    setBusy(true);
    try {
      const values = kind === 'menu' ? groups.map((group,i)=>labels[i]+' · '+group.join(' / ')) : options;
      const result = await contrastLocally({ prompt, options: values, evidence });
      setSuggestion(result || 'Este navegador no tiene un modelo local listo para usar. Puedes seguir con la revisión manual.');
    } catch {
      setSuggestion('No se pudo consultar la IA de este dispositivo. La revisión manual sigue disponible.');
    } finally { setBusy(false); }
  }
  async function write(data: Correction | null) {
    setBusy(true);
    try {
      const ok = await saveReview(question.id, question.version!, data);
      if (ok) {
        const page = new URL(window.location.href);
        page.searchParams.set('item', String(question.sourceOrdinal));
        page.searchParams.delete('filter');
        page.hash = '';
        window.location.replace(page.href);
        return;
      }
      setMessage('La pregunta ha cambiado o no se pudo guardar. Recarga antes de continuar.');
    } catch {
      setMessage('Se perdió la conexión. Comprueba el estado antes de reintentar.');
    } finally { setBusy(false); }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const keys = String(data.get('keys') ?? '').toUpperCase().split(/[,; \n/]+/).filter(Boolean);
    const draft = correctionSchema.safeParse({ kind:kind==='menu'?'table':kind, prompt, options, rows, keys, evidence, url,
      ...(kind === 'menu' ? {choicesByRow:groups, context:context.trim() || undefined} : {}),
      ...(kind === 'zones' ? { zones } : {}) });
    if (!draft.success) {
      setMessage(draft.error.issues.find(i => i.code === 'custom')?.message ??
        'Completa el enunciado, de dos a diez opciones distintas y una clave válida en letras.');
      return;
    }
    if (disputed && !draft.data.url) {
      setMessage('Para resolver el conflicto, indica el artículo oficial y la justificación.');
      return;
    }
    void write(draft.data);
  }

  return <details className="editor">
    <summary>{revision ? 'Editar mi corrección' : 'Corregir o completar'}</summary>
    <p>La corrección se guarda en tu biblioteca privada. El PDF original se conserva.</p>
    <form onSubmit={submit}>
      <fieldset disabled={busy} className="editor-fields">
        <label>Tipo de ejercicio
          <select value={kind} onChange={e => setKind(e.target.value as EditorKind)}>
            <option value="choice">Test de una o varias respuestas</option>
            <option value="table">Tabla de opciones</option>
            <option value="menu">Listas con opciones distintas</option>
            <option value="match">Emparejar elementos</option>
            <option value="order">Ordenar pasos</option>
            {activity && <option value="zones">Hotspot · zonas de imagen</option>}
          </select>
        </label>
        <label>Enunciado
          <textarea required maxLength={12000} value={prompt} rows={4} onChange={e => setPrompt(e.target.value)} />
        </label>
        {kind === 'menu' ? <>
          <label>Nombres de las listas, uno por línea
            <textarea required value={tasks} rows={3} maxLength={29000} onChange={event=>setTasks(event.target.value)} />
          </label>
          {labels.slice(0,24).map((name,i)=><div className="list-editor" key={i}>
            <label>{name} · una opción por línea
              <textarea rows={Math.min(7,Math.max(2,groups[i].length))} maxLength={12010} value={lists[i] ?? ''} required
                onChange={event=>{
                  const next = [...lists];
                  next[i] = event.target.value;
                  setLists(next);
                }}/>
            </label>
            <div className="labels">{groups[i].slice(0,10).map((text,j)=>
              <span key={j}><b>{optionLabel(j)}</b> {text}</span>)}</div>
          </div>)}
          <label>Texto opcional con huecos [[1]], [[2]]…
            <textarea maxLength={4200} rows={3} value={context} onChange={e=>setContext(e.target.value)}/>
          </label>
        </> : kind === 'zones' ? <ZoneEditor id={question.id} zones={zones} onChange={setZones} /> :
          <label>Opciones, una por línea y sin la letra
          <textarea required maxLength={12010} value={choices} rows={5} placeholder={'Primera opción\nSegunda opción'} onChange={e => setChoices(e.target.value)} />
        </label>}
        {kind !== 'menu' && options.length > 0 && <div className="labels">{options.slice(0,10).map((text,i)=>
          <span key={i}><b>{optionLabel(i)}</b> {text}</span>)}</div>}
        {(kind === 'table' || kind === 'match') && <label>Filas o destinos, uno por línea
          <textarea rows={3} value={tasks} onChange={e => setTasks(e.target.value)} required maxLength={29000}/>
        </label>}
        <label>{!rows.length ? 'Solución en letras' : 'Una letra por fila, en el orden correcto'}
          <input required key={kind} name="keys" maxLength={100} placeholder={!rows.length ? 'A o A,C' : 'B,A,C'}
            defaultValue={kind === 'zones' && !revision?.zones ? '' : revision?.keys.join(',') ?? (question.options.length >= 2 ? question.finalAnswer ?? '' : '')}/>
        </label>
        <div className="actions">
          <a href={article || 'https://learn.microsoft.com/es-es/training/'} target="_blank" rel="noopener noreferrer" className="text-button">
            {article ? 'Consultar referencia en Microsoft Learn ↗' : 'Consultar Microsoft Learn ↗'}
          </a>
        </div>
        <label>Artículo de Microsoft Learn{disputed ? ' · necesario para resolver el conflicto' : ' · opcional'}
          <input type="url" required={disputed} maxLength={800} value={url} placeholder="https://learn.microsoft.com/…" onChange={e => setUrl(e.target.value)}/>
        </label>
        <label>Justificación o evidencia{disputed ? ' · obligatoria' : ''}
          <textarea required={disputed} maxLength={2600} rows={3} value={evidence} onChange={e => setEvidence(e.target.value)} />
        </label>
        <details className="assist">
          <summary>Ayuda con IA local</summary>
          <p>Usa un modelo ya instalado en el navegador para contrastar tu texto. Su sugerencia no cambia la nota.</p>
          <button type="button" className="button secondary" onClick={assist}>Contrastar en este dispositivo</button>
          {suggestion && <p className="note" role="status">{suggestion}</p>}
        </details>
        <label className="confirmation"><input type="checkbox" required /> He comprobado el enunciado y la solución.</label>
        <div className="actions">
          <button type="submit" className="button primary">Guardar corrección</button>
          {revision && <button className="text-button" type="button" onClick={()=>{
            if (window.confirm('¿Volver a la lectura del PDF sin tu corrección?')) void write(null);
          }}>Volver al original</button>}
        </div>
      </fieldset>
      {busy && <p role="status">Procesando…</p>}
      {message && <p role="status">{message}</p>}
    </form>
  </details>;
}
