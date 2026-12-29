'use client';

import { useState } from 'react';
import { FormattedExamText, LinkifiedText } from '@/components/exam-text';
import { Icon } from '@/components/ui';
import Link from 'next/link';
import { questionFormat, formatNames } from '@/lib/formats';
import { Comparison, Figure, location } from '@/components/graphic-exercise';
import { DataTables, NativeExercise, useExercise } from '@/components/native-exercise';
import { nativeExercise, promptForDisplay } from '@/lib/native';
import { RevisionEditor } from '@/components/revision-editor';
import { Excerpts } from '@/components/excerpts';
import { SourceViewer } from '@/components/source-viewer';
import { canGrade, evaluate, responseRows, reviewMessage, rowKeys, type Answer, type StudyQuestion } from '@/lib/study';

type Props = {
  question: StudyQuestion;
  answer?: Answer;
  documentId: string;
  pages: number;
  practice?: boolean;
  onCheck: (answer: Answer) => void;
  onRetry: () => void;
};

export function QuestionReview({ question, answer, documentId, pages, practice, onCheck, onRetry }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [compare, setCompare] = useState(false);
  const reader = useExercise(question);
  const exercise = nativeExercise(question, reader.data?.form);
  const [picked, setPicked] = useState<string[]>([]);
  const selected = answer?.selected ?? picked;
  const graded = canGrade(question);
  const multiple = question.options.filter(item => item.isCorrect).length > 1;
  const format = questionFormat(question);
  const title = format==='exhibit' && reader.data?.tables.length && !reader.data.remaining.length
    ? 'Test con tabla' : formatNames[format];
  const feedback = answer?.outcome;
  const reveal = !!answer;
  const source = question.sourcePage;
  const fields = responseRows(question);
  const complete = fields ? selected.length === fields && selected.every(Boolean) : !!selected.length;
  const excerpts = Array.from({length:question.excerptCount ?? 0},(_,i)=>i+1);
  const parts = !reader.data || (question.requiredExcerpt && !reader.data.tables.length && !reader.data.remaining.length)
    ? excerpts : reader.data.remaining;
  const originals = excerpts.filter(part=>!parts.includes(part));
  const wait = reader.waiting || (!!question.requiredExcerpt && !!parts.length && !loaded);
  const validOptions = question.options.length > 1;
  const solution = graded && reveal && fields ? rowKeys(question).map(key =>
    question.options.find(o=>o.label===key)?.id ?? '') : undefined;
  const zones=question.revision?.zones;
  const free = !validOptions && !exercise && !zones;
  const formPage = reader.data?.formPage;
  const references = (reader.data?.referencePages ?? []).filter(page => page <= pages);
  const draft = selected[0]?.startsWith('draft:') ? selected[0].slice(6) : '';
  const pending = reader.waiting && (!validOptions || !!exercise);

  function choose(id: string) {
    if (reveal) return;
    if (!multiple) return setPicked([id]);
    setPicked(current => current.includes(id) ? current.filter(key => key !== id) : [...current, id]);
  }

  return (
    <article className="question" aria-label={`Pregunta ${question.sourceOrdinal}`}>
      <div className="q-meta">
        <span className="kicker">Pregunta {question.sourceOrdinal}{format !== 'choice' && ' · ' + title}</span>
        {source && pages > 0 && <SourceViewer id={documentId} page={source} total={pages} />}
      </div>
      {question.documentTitle && practice && <p className="origin">{question.documentTitle}</p>}
      <div className="stem" id="stem"><FormattedExamText text={promptForDisplay(question,reader.data)} /></div>
      {reader.waiting && <p className="exercise-loading" role="status">Preparando datos y opciones…</p>}
      {reader.failed && <p className="note">No se han podido leer todas las etiquetas.
        <button type="button" className="text-button" onClick={reader.retry}>Reintentar</button></p>}
      {reader.data && <DataTables tables={reader.data.tables}/>}
      {!!reader.data?.tables.length && !!originals.length &&
        <details className="comparison" onToggle={event=>setCompare(event.currentTarget.open)}>
          <summary>Contrastar datos con el original</summary>
          {compare && <Excerpts id={question.id} parts={originals}/>}
        </details>}
      {!!references.length && <div className="source-list">
        <span>Material de la pregunta</span>
        {references.map(page=><SourceViewer key={page} id={documentId} page={page} total={pages}/>)}
      </div>}
      {!!parts.length && !reader.waiting && <Excerpts key={parts.join('-')} id={question.id} parts={parts} onReady={setLoaded} />}
      {!graded && <p className="note"><Icon name="info" size={18}/><span><strong>Sin nota.</strong> {exercise?.rehearsal && !question.conflicts?.length
        ? 'Puedes practicar. Contrasta los datos dudosos con el original antes de confirmar una solución.'
        : reviewMessage(question)}</span></p>}
      {question.conflicts?.length && !practice ? <div className="related">
        {question.conflicts.map((item, index) => <Link key={index} prefetch={false} className="text-button"
          href={'/documents/' + item.id + '?item=' + item.ordinal}>Contrastar con {item.title} · pág. {item.page}</Link>)}
      </div> : null}
      {zones && <Figure id={question.id}>{zones.map((zone,i)=>{
        const option=question.options[i];
        return <button key={i} style={location(zone)} type="button" className="area custom-zone"
          disabled={reveal} aria-pressed={selected.includes(option.id)} onClick={() => choose(option.id)}
          aria-label={'Zona '+option.label}>{option.label}</button>;
      })}</Figure>}
      {exercise && !reader.waiting && <NativeExercise form={exercise} reveal={reveal} selected={selected}
        onSelect={setPicked} solution={solution}/>}
      {!pending && free && <section className="native-exercise">
        {(format==='hotspot' || format==='placement') &&
          <p className="exercise-hint">No se distinguen todas las opciones. Anota tu respuesta o completa la ficha para practicar con controles.</p>}
        <label className="free-response">
          <span>Tu respuesta</span>
          <textarea maxLength={1200} rows={3} value={draft} readOnly={reveal} placeholder="Escribe aquí tu propuesta"
            onChange={event=>setPicked(event.target.value ? ['draft:'+event.target.value] : [])}/>
        </label>
      </section>}
      {!exercise && validOptions && (
        <fieldset className="options" aria-describedby="stem" disabled={reveal}>
          <legend>{multiple ? 'Selecciona todas las opciones correctas' : 'Elige una opción'}</legend>
          {question.options.map(option => {
            const checked = selected.includes(option.id);
            const state = graded && reveal && option.isCorrect ? 'right' : graded && reveal && checked ? 'wrong' : checked ? 'picked' : '';
            return (
              <label className={`choice ${state}`} key={option.id}>
                <input className="visually-hidden" type={multiple ? 'checkbox' : 'radio'} name="answer" checked={checked} onChange={() => choose(option.id)}/>
                <span className={`letter${multiple ? ' multi' : ''}`}>{option.label}</span>
                <span>{option.text}</span>
                {state && <span className="tick">
                  <Icon name={state === 'wrong' ? 'close' : 'check'} size={18}/>
                  <span className="visually-hidden">{state === 'right' ? 'Correcta' : state === 'wrong' ? 'Incorrecta' : 'Seleccionada'}</span>
                </span>}
              </label>
            );
          })}
        </fieldset>
      )}
      {formPage && formPage <= pages && formPage !== source &&
        <div className="source-list"><span>Opciones recuperadas</span>
          <SourceViewer id={documentId} page={formPage} total={pages}/></div>}
      {question.activity && !zones && (!formPage || formPage === question.activity.blank.page) && <Comparison id={question.id}/>}
      <div role="status" aria-live="polite">
        {reveal && (
          <div className={`feedback ${feedback}`}>
            <strong><Icon name={feedback === 'right' ? 'check' : feedback === 'wrong' ? 'close' : 'book'} size={19}/>
              {feedback === 'right' ? 'Respuesta correcta' : feedback === 'wrong' ? 'Respuesta incorrecta' : 'Repasada sin nota'}
            </strong>
            {question.finalAnswer && <p>{question.revision ? 'Tu corrección' : question.linked ? 'Solución vinculada' : source ? 'Solución del PDF' : 'Solución del ejemplo'} · <b>{question.finalAnswer}</b></p>}
            {question.linked && <p>Coincide con {question.linked.title} · pág. {question.linked.page}</p>}
            {question.revision?.url && <p>Revisada por ti con una referencia de Microsoft Learn.</p>}
            {!question.finalAnswer && !question.explanation && !question.activity?.solved && <p>No se pudo identificar una solución. Puedes contrastarla con el original.</p>}
          </div>
        )}
      </div>
      {reveal && question.activity?.solved && <Comparison id={question.id} solution />}
      {reveal && (question.explanation || question.referencesRaw) && (
        <details className="rationale" open={!validOptions || !source}>
          <summary>Explicación y referencias</summary>
          {question.explanation && <FormattedExamText text={question.explanation} />}
          {question.referencesRaw?.split('\n').map((line, index) => <p key={index}><LinkifiedText text={line} /></p>)}
        </details>
      )}
      {reveal && <div className="check-row">
        <button type="button" className="button secondary" onClick={()=>{
          setPicked([]);
          onRetry();
        }}><Icon name="reset" size={17}/> Volver a intentar</button>
      </div>}
      {!reveal && (
        <div className="check-row">
          <button type="button" className="button primary" disabled={pending || (graded && (wait || !complete))} onClick={() => onCheck(evaluate(question, selected))}>
            {graded ? 'Comprobar respuesta' : question.finalAnswer || question.explanation || question.activity?.solved ? 'Mostrar solución' : 'Marcar como repasada'}
          </button>
        </div>
      )}
      {!practice && question.version && !reader.waiting && <RevisionEditor question={question} exercise={exercise}/>}
    </article>
  );
}
