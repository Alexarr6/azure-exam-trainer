'use client';

import { useState } from 'react';
import { FormattedExamText, LinkifiedText } from '@/components/exam-text';
import { Icon } from '@/components/ui';
import { SourceViewer } from '@/components/source-viewer';
import { canGrade, evaluate, reviewMessage, type Answer, type StudyQuestion } from '@/lib/study';

type Props = {
  question: StudyQuestion;
  answer?: Answer;
  documentId: string;
  pages: number;
  onCheck: (answer: Answer) => void;
};

export function QuestionReview({ question, answer, documentId, pages, onCheck }: Props) {
  const [picked, setPicked] = useState<string[]>([]);
  const selected = answer?.selected ?? picked;
  const graded = canGrade(question);
  const multiple = question.options.filter(item => item.isCorrect).length > 1;
  const feedback = answer?.outcome;
  const reveal = !!answer;
  const source = question.sourcePage;
  const validOptions = question.options.length > 1;

  function choose(id: string) {
    if (reveal) return;
    if (!multiple) return setPicked([id]);
    setPicked(current => current.includes(id) ? current.filter(key => key !== id) : [...current, id]);
  }

  return (
    <article className="question" aria-label={`Pregunta ${question.sourceOrdinal}`}>
      <div className="q-meta">
        <span className="kicker">Pregunta {question.sourceOrdinal}</span>
        {source && pages > 0 && <SourceViewer id={documentId} page={source} total={pages} />}
      </div>
      <div className="stem" id="stem"><FormattedExamText text={question.questionText} /></div>
      {!graded && <p className="note"><Icon name="info" size={18}/><span><strong>Sin nota.</strong> {reviewMessage(question)}</span></p>}
      {validOptions && (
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
      <div role="status" aria-live="polite">
        {reveal && (
          <div className={`feedback ${feedback}`}>
            <strong><Icon name={feedback === 'right' ? 'check' : feedback === 'wrong' ? 'close' : 'book'} size={19}/>
              {feedback === 'right' ? 'Respuesta correcta' : feedback === 'wrong' ? 'Respuesta incorrecta' : 'Repasada sin nota'}
            </strong>
            {question.finalAnswer && <p>{source ? 'Solución del PDF' : 'Solución del ejemplo'} · <b>{question.finalAnswer}</b></p>}
            {!question.finalAnswer && !question.explanation && <p>No se pudo identificar una solución. Puedes contrastarla con el original.</p>}
          </div>
        )}
      </div>
      {reveal && (question.explanation || question.referencesRaw) && (
        <details className="rationale" open={!validOptions || !source}>
          <summary>Explicación y referencias</summary>
          {question.explanation && <FormattedExamText text={question.explanation} />}
          {question.referencesRaw?.split('\n').map((line, index) => <p key={index}><LinkifiedText text={line} /></p>)}
        </details>
      )}
      {!reveal && (
        <div className="check-row">
          <button type="button" className="button primary" disabled={graded && !selected.length} onClick={() => onCheck(evaluate(question, selected))}>
            {graded ? 'Comprobar respuesta' : question.finalAnswer || question.explanation ? 'Mostrar solución' : 'Marcar como repasada'}
          </button>
        </div>
      )}
    </article>
  );
}
