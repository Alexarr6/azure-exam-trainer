'use client';

import { useState } from 'react';
import { FormattedExamText, LinkifiedText } from '@/components/exam-text';
import { Icon } from '@/components/ui';
import Link from 'next/link';
import { questionFormat, formatNames } from '@/lib/formats';
import { Figure, GraphicExercise } from '@/components/graphic-exercise';
import { Placements } from '@/components/placements';
import { RevisionEditor } from '@/components/revision-editor';
import { Excerpts } from '@/components/excerpts';
import { SourceViewer } from '@/components/source-viewer';
import { activeGraphic, canGrade, evaluate, responseRows, reviewMessage, type Answer, type StudyQuestion } from '@/lib/study';

type Props = {
  question: StudyQuestion;
  answer?: Answer;
  documentId: string;
  pages: number;
  practice?: boolean;
  onCheck: (answer: Answer) => void;
};

export function QuestionReview({ question, answer, documentId, pages, practice, onCheck }: Props) {
  const [loaded, setLoaded] = useState(false);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const selected = answer?.selected ?? picked;
  const graded = canGrade(question);
  const multiple = question.options.filter(item => item.isCorrect).length > 1;
  const format = questionFormat(question);
  const feedback = answer?.outcome;
  const reveal = !!answer;
  const source = question.sourcePage;
  const graphic = activeGraphic(question);
  const fields = graphic?.slots.length ?? responseRows(question);
  const complete = fields ? selected.length === fields && selected.every(Boolean) : !!selected.length;
  const wait = (!!question.requiredExcerpt && !loaded) || (!!question.activity && !imageLoaded) ||
    (!!question.activity && !!question.excerptCount && !loaded);
  const validOptions = question.options.length > 1;

  function choose(id: string) {
    if (reveal) return;
    if (!multiple) return setPicked([id]);
    setPicked(current => current.includes(id) ? current.filter(key => key !== id) : [...current, id]);
  }

  return (
    <article className="question" aria-label={`Pregunta ${question.sourceOrdinal}`}>
      <div className="q-meta">
        <span className="kicker">Pregunta {question.sourceOrdinal}{format !== 'choice' && ' · ' + formatNames[format]}</span>
        {source && pages > 0 && <SourceViewer id={documentId} page={source} total={pages} />}
      </div>
      {question.documentTitle && practice && <p className="origin">{question.documentTitle}</p>}
      <div className="stem" id="stem"><FormattedExamText text={question.questionText} /></div>
      {!!question.excerptCount && <Excerpts id={question.id} total={question.excerptCount} onReady={setLoaded} />}
      {!graded && <p className="note"><Icon name="info" size={18}/><span><strong>Sin nota.</strong> {reviewMessage(question)}</span></p>}
      {question.conflicts?.length && !practice ? <div className="related">
        {question.conflicts.map((item, index) => <Link key={index} prefetch={false} className="text-button"
          href={'/documents/' + item.id + '?item=' + item.ordinal}>Contrastar con {item.title} · pág. {item.page}</Link>)}
      </div> : null}
      {question.activity && <GraphicExercise question={question} reveal={reveal} selected={selected}
        onChoose={choose} onSelect={setPicked} onReady={setImageLoaded} />}
      {!graphic && (fields ? <Placements question={question} selected={selected} reveal={reveal} onSelect={setPicked} /> : validOptions && (
        <fieldset className="options" aria-describedby="stem" disabled={reveal || wait}>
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
      ))}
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
      {reveal && question.activity?.solved && <Figure id={question.id} solution />}
      {reveal && (question.explanation || question.referencesRaw) && (
        <details className="rationale" open={!validOptions || !source}>
          <summary>Explicación y referencias</summary>
          {question.explanation && <FormattedExamText text={question.explanation} />}
          {question.referencesRaw?.split('\n').map((line, index) => <p key={index}><LinkifiedText text={line} /></p>)}
        </details>
      )}
      {!reveal && (
        <div className="check-row">
          <button type="button" className="button primary" disabled={graded && (wait || !complete)} onClick={() => onCheck(evaluate(question, selected))}>
            {graded ? 'Comprobar respuesta' : question.finalAnswer || question.explanation || question.activity?.solved ? 'Mostrar solución' : 'Marcar como repasada'}
          </button>
        </div>
      )}
      {!practice && question.version && <RevisionEditor question={question}/>}
    </article>
  );
}
