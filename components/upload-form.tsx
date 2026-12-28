'use client';

import { useRef, useState, type FormEvent, type DragEvent } from 'react';
import { useRouter } from 'next/navigation';
import { StudyArt } from '@/components/study-art';
import { Icon } from '@/components/ui';
import { fileProblem, MAX_PDF_MIB } from '@/lib/uploads';

export function UploadForm() {
  const picker = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<'idle' | 'reading' | 'opening'>('idle');
  const [drag, setDrag] = useState(false);
  const [issue, setIssue] = useState('');
  const pending = phase !== 'idle';

  function select(files: FileList | null) {
    if (pending || !files?.length) return;
    const problem = files.length > 1 ? 'Selecciona solo un PDF cada vez.' : fileProblem(files[0]);
    setFile(problem ? null : files[0]);
    setIssue(problem ?? '');
    if (picker.current) picker.current.value = '';
  }

  function drop(event: DragEvent) {
    event.preventDefault();
    setDrag(false);
    select(event.dataTransfer.files);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !file) return;
    const body = new FormData(event.currentTarget);
    body.set('file', file);
    setPhase('reading');
    setIssue('');
    try {
      const response = await fetch('/api/documents/upload', { method: 'POST', body });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.documentId) {
        setIssue(result?.error || 'No se pudo importar. Comprueba el tamaño y vuelve a intentarlo.');
        setPhase('idle');
        return;
      }
      setPhase('opening');
      router.push(`/documents/${result.documentId}`);
      router.refresh();
    } catch {
      setPhase('idle');
      setIssue('Se perdió la conexión. Comprueba la red y vuelve a intentarlo.');
    }
  }

  return (
    <form className={`import-panel${drag ? ' dragging' : ''}`}
      onDragOver={event => {event.preventDefault(); if (!pending) setDrag(true);}}
      onDragLeave={event => {if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDrag(false);}}
      onDrop={drop} onSubmit={submit} aria-labelledby="import-title">
      <div className="import-copy">
        <h1 id="import-title">{drag ? 'Suelta el PDF aquí' : file ? (pending ? 'Preparando el test' : 'Tu PDF está listo') : 'Del PDF al test'}</h1>
        <input aria-label="Seleccionar un archivo PDF" ref={picker} type="file" accept=".pdf,application/pdf" hidden onChange={event => select(event.target.files)} />
        {file ? (
          <>
            <p className="filename"><Icon name="file" size={19} /><span title={file.name}>{file.name}</span> {(file.size / 1048576).toLocaleString('es', { maximumFractionDigits: 2 })} MB</p>
            {pending ? (
              <div role="status" className="progress-text"><span className="spinner" />
                {phase === 'opening' ? 'Abriendo las preguntas…' : 'Leyendo el documento y separando las preguntas…'}
              </div>
            ) : (
              <>
                <label className="file-title" key={file.name}>
                  Nombre <span>(opcional)</span>
                  <input name="examCode" maxLength={50} placeholder={file.name.replace(/\.pdf$/i, '')} autoComplete="off" />
                </label>
                <div className="actions">
                  <button className="button light" type="submit">Extraer preguntas <Icon name="right" /></button>
                  <button className="button cancel" type="button" onClick={() => {setFile(null);setIssue('');}}>Cancelar</button>
                </div>
              </>
            )}
          </>
        ) : (
          <>
            <p>Arrastra aquí tu PDF de estudio para convertir sus preguntas en una sesión de práctica.</p>
            <div className="actions">
              <button type="button" className="button light" onClick={() => picker.current?.click()}><Icon name="upload" /> Elegir PDF</button>
              <span className="limit">Hasta {MAX_PDF_MIB} MB</span>
            </div>
          </>
        )}
        {issue && <div role="alert" className="upload-error"><Icon name="info" size={18}/>{issue}</div>}
      </div>
      <StudyArt />
    </form>
  );
}
