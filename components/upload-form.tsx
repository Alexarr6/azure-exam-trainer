'use client';

import { useRef, useState, type FormEvent, type DragEvent } from 'react';
import { useRouter } from 'next/navigation';
import { StudyArt } from '@/components/study-art';
import { Icon } from '@/components/ui';
import { fileProblem, MAX_PDF_MIB } from '@/lib/uploads';

type Item = { file: File; id?: string; issue?: string; count?: number };

export function UploadForm({ groups }: { groups: string[] }) {
  const picker = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [queue, setQueue] = useState<Item[]>([]);
  const [step, setStep] = useState<number | null>(null);
  const [drag, setDrag] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = step !== null;
  const multiple = queue.length > 1;
  const remaining = queue.filter(x => !x.id && !fileProblem(x.file)).length;

  function select(files: FileList | null) {
    if (pending || !files?.length) return;
    const items = Array.from(files, file => ({ file, issue: fileProblem(file) ?? undefined }));
    setQueue(items);
    setNotice('');
    if (picker.current) picker.current.value = '';
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDrag(false);
    select(event.dataTransfer.files);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !remaining) return;
    const fields = new FormData(event.currentTarget);
    const result = [...queue];
    setNotice('');
    for (let i=0; i<result.length; i++) {
      const item = result[i];
      if (item.id || fileProblem(item.file)) continue;
      setStep(i);
      const body = new FormData();
      body.set('title', fields.get('title') ?? '');
      body.set('examCode', fields.get('examCode') ?? '');
      body.set('file', item.file);
      try {
        const response = await fetch('/api/documents/upload', {
          method: 'POST', body, headers: { 'X-Trainer-Origin': window.location.origin },
        });
        const data = await response.json().catch(() => null);
        result[i] = response.ok && data?.documentId ?
          { file: item.file, id: data.documentId, count: data.questionCount } :
          { file: item.file, issue: data?.error || 'No se pudo importar el archivo.' };
      } catch {
        result[i] = { file: item.file, issue: 'Se perdió la conexión con el servidor.' };
      }
      setQueue([...result]);
    }
    const done = result.filter(x => x.id).length;
    setStep(null);
    if (!multiple && done) {
      router.push('/documents/' + result[0].id);
    } else {
      setNotice(done + ' de ' + result.length + ' PDF disponibles. Los que ya estaban en la biblioteca se conservan.');
    }
    router.refresh();
  }

  return (
    <form className={'import-panel' + (drag ? ' dragging' : '') + (queue.length ? ' selected' : '')}
      onDragOver={event => {event.preventDefault(); if (!pending) setDrag(true);}}
      onDragLeave={event => {if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDrag(false);}}
      onDrop={drop} onSubmit={submit} aria-labelledby="import-title">
      <div className="import-copy">
        <h1 id="import-title">{drag ? 'Suelta tus PDF aquí' : !queue.length ? 'Del PDF al test' :
          pending ? 'Extrayendo preguntas' : multiple ? queue.length + ' documentos' : 'Tu documento'}</h1>
        <input aria-label="Seleccionar archivos PDF" ref={picker} type="file" multiple accept=".pdf,application/pdf" hidden onChange={event => select(event.target.files)} />
        {queue.length > 0 ? (
          <>
            <ul className="upload-queue">
              {queue.map(({file,id,issue,count}, i) => <li key={i}>
                <span>{file.name} · {(file.size / 1048576).toLocaleString('es', { maximumFractionDigits: 2 })} MB</span>
                {step === i ? <b>Leyendo…</b> : issue ? <b role="alert">{issue}</b> :
                  id ? <b>{count} registros</b> : multiple ? <b>En espera</b> : null}
              </li>)}
            </ul>
            {remaining > 0 && <div className="import-fields">
              {!multiple && <label className="file-title" key={queue[0].file.name}>
                Nombre <span>(opcional)</span>
                <input name="title" readOnly={pending} maxLength={50} placeholder={queue[0].file.name.replace(/\.pdf$/i, '')} autoComplete="off" />
              </label>}
              <label className="file-title">Certificación o grupo <span>(opcional)</span>
                <input name="examCode" list="known-groups" readOnly={pending} maxLength={50}
                  placeholder="Ej. AZ-104" autoComplete="off" />
                <datalist id="known-groups">{groups.filter(Boolean).map(name=><option key={name}>{name}</option>)}</datalist>
              </label>
            </div>}
            {pending ? <div role="status" className="progress-text"><span className="spinner" />
              {(step ?? 0) + 1} de {queue.length} · Deja abierta esta pestaña hasta que termine.
            </div> : <div className="actions">
              {remaining > 0 && <button className="button light" type="submit">{notice ? 'Reintentar pendientes' : 'Extraer preguntas'} <Icon name="right" /></button>}
              <button className="button cancel" type="button" onClick={() => {setQueue([]);setNotice('');}}>{notice || !remaining ? 'Cerrar' : 'Cancelar'}</button>
            </div>}
            {notice && <p role="status">{notice}</p>}
          </>
        ) : (
          <>
            <p>Arrastra uno o varios PDF para crear tu banco de preguntas y practicar sin repeticiones.</p>
            <div className="actions">
              <button type="button" className="button light" onClick={() => picker.current?.click()}><Icon name="upload" /> Elegir PDF</button>
              <span className="limit">Hasta {MAX_PDF_MIB} MB por PDF</span>
            </div>
          </>
        )}
      </div>
      <StudyArt />
    </form>
  );
}
