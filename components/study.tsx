'use client';

import { useMemo, useSyncExternalStore, useRef, useState } from 'react';
import Link from 'next/link';
import { QuestionReview } from '@/components/question-review';
import { formats, formatNames } from '@/lib/formats';
import { Icon } from '@/components/ui';
import { matchesFilter, readProgress, saveProgress, type Attempts, type Filter, type StudyQuestion } from '@/lib/study';

const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todas' }, { id: 'pending', label: 'Pendientes' },
  { id: 'wrong', label: 'Falladas' }, { id: 'right', label: 'Acertadas' },
  { id: 'review', label: 'Sin nota' }, { id: 'conflict', label: 'En conflicto' },
  { id:'unscored-graphic', label:'Interactivas sin nota' },
  ...formats.map(id => ({ id, label:formatNames[id] })),
];

type Props = {
  questions: StudyQuestion[];
  documentId: string;
  pages: number;
  practice?: boolean;
  storageKey: string;
  initialOrdinal?: number;
  initialFilter?: Filter;
};

function subscribe() { return () => {}; }

export function Study(props: Props) {
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  return hydrated ? <Session {...props} /> : <p role="status" className="loading">Cargando la sesión…</p>;
}

function Session({ questions, documentId, pages, practice = false, storageKey, initialOrdinal, initialFilter }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [initial] = useState(() => {
    try {
      return { ...readProgress(questions, localStorage.getItem(storageKey)), local: true };
    } catch {
      return { attempts: {} as Attempts, index: 0, local: false };
    }
  });
  const [stored, setAttempts] = useState<Attempts>(initial.attempts);
  const attempts = useMemo(() => readProgress(questions, saveProgress(stored, '')).attempts, [questions, stored]);
  const active = questions.findIndex(q => q.sourceOrdinal === initialOrdinal);
  const review = initialFilter ? questions.findIndex(q => matchesFilter(q, undefined, initialFilter)) : -1;
  const [position, setIndex] = useState(active >= 0 ? active : review >= 0 ? review : initial.index);
  const index = Math.min(position, questions.length - 1);
  const [chosenFilter, setFilter] = useState<Filter>(review >= 0 && initialFilter ? initialFilter : 'all');
  const [local, setLocal] = useState(initial.local);
  const [finished, setFinished] = useState(false);
  const [jump, setJump] = useState(false);
  const current = questions[index];

  function persist(values: Attempts, position: number) {
    try {
      localStorage.setItem(storageKey, saveProgress(values, questions[position].id));
      if (practice && documentId) localStorage.setItem('last-practice', window.location.search);
      setLocal(true);
    } catch { setLocal(false); }
  }

  const indexes = questions.map((_, i) => i);
  const matching = (mode: Filter) => indexes.filter(i => matchesFilter(questions[i], attempts[questions[i].id], mode));
  const filter = !['all','right','wrong','pending'].includes(chosenFilter) && !matching(chosenFilter).length ? 'all' : chosenFilter;
  const visible = matching(filter);
  const previous = visible.filter(i => i < index).at(-1);
  const next = visible.find(i => i > index);
  const checked = attempts[current.id];
  const pending = matching('pending');
  const answered = questions.length - pending.length;
  const correct = matching('right').length;
  const incorrect = matching('wrong');
  const score = correct + incorrect.length;
  const complete = answered === questions.length;

  function navigate(i: number, values = attempts) {
    persist(values, i);
    setJump(false);
    setFinished(false);
    setIndex(i);
    root.current?.focus({ preventScroll: true });
    if ((root.current?.getBoundingClientRect().top ?? 0) < 0) root.current?.scrollIntoView({ block: 'start' });
  }

  function selectFilter(mode: Filter) {
    const first = matching(mode)[0];
    if (first === undefined) return;
    setFilter(mode);
    navigate(first);
  }

  function reset() {
    if (answered && !window.confirm('¿Reiniciar tus respuestas de esta sesión en este dispositivo?')) return;
    setAttempts({});
    setFilter('all');
    navigate(0, {});
  }

  if (finished) {
    return (
      <section className="sheet results">
        <span className="kicker">Sesión completada</span>
        <h2>{score ? `Aciertos · ${correct} de ${score}` : 'Repaso completado'}</h2>
        <p>{score ? `${Math.round(100 * correct / score)} % de acierto en las preguntas con nota.` : 'Todas las preguntas eran de revisión.'}</p>
        <div className="actions">
          {!!incorrect.length && <button className="button primary" onClick={() => selectFilter('wrong')}>Ver fallos ({incorrect.length})</button>}
          <button className="button secondary" onClick={reset}><Icon name="reset"/> Repetir</button>
          {practice && documentId && <Link className="text-button" href={`/practice?documentId=${documentId}`}>Nueva sesión</Link>}
          <Link className="text-button" href="/">Biblioteca</Link>
        </div>
      </section>
    );
  }

  return (
    <div ref={root} tabIndex={-1} className="study">
      <div className="progress-info">
        <strong>Repasadas · {answered} de {questions.length}</strong>
        <span>{correct} {correct === 1 ? 'acierto' : 'aciertos'} · {incorrect.length} {incorrect.length === 1 ? 'fallo' : 'fallos'}</span>
      </div>
      <progress value={answered} max={questions.length} aria-label="Preguntas repasadas"/>
      <div className="toolbar">
        <button className="button secondary" aria-expanded={jump} onClick={() => setJump(!jump)}><Icon name="grid" size={17}/> {index + 1} / {questions.length}</button>
        <select value={filter} aria-label="Filtrar preguntas" onChange={event => selectFilter(event.target.value as Filter)}>
          {filters.filter(f => {
            if (f.id === 'review') return !practice;
            if (['all','pending','right','wrong'].includes(f.id)) return true;
            const size = matching(f.id).length;
            return size > 0 && (size !== questions.length || f.id === filter || f.id === 'conflict' || f.id === 'unscored-graphic');
          }).map(f => {
            const count = matching(f.id).length;
            return <option key={f.id} value={f.id} disabled={!count}>{f.label} ({count})</option>;
          })}
        </select>
        <button type="button" className="text-button" disabled={!answered} onClick={reset} aria-label="Reiniciar respuestas"><Icon name="reset" size={17}/><span className="wide"> Reiniciar</span></button>
      </div>
      {jump && <div className="jump sheet" aria-label="Ir a pregunta">
        {visible.map(i => <button key={i} className={attempts[questions[i].id]?.outcome} aria-current={i===index ? 'step':undefined} onClick={() => navigate(i)}>{i+1}</button>)}
        {!visible.length && <p>Has terminado esta selección.</p>}
      </div>}
      <div className="sheet question-sheet">
        <QuestionReview key={current.id + current.version} question={current} answer={checked}
          documentId={current.documentId ?? documentId} pages={current.pageCount ?? pages} practice={practice}
          onRetry={() => {
            const updated = { ...attempts };
            delete updated[current.id];
            setAttempts(updated);
            if (filter === 'right' || filter === 'wrong') setFilter('all');
            navigate(index, updated);
          }}
          onCheck={answer => {
            const updated = { ...attempts, [current.id]: answer };
            setAttempts(updated);
            persist(updated, index);
          }}/>
        <div className="navigation">
          <button className="text-button" disabled={previous === undefined} onClick={() => navigate(previous ?? 0)}><Icon name="prev" size={18}/> Anterior</button>
          {complete && next === undefined ? (
            <button type="button" className="button primary" onClick={() => setFinished(true)}>Ver resultado <Icon name="right" /></button>
          ) : next !== undefined ? (
            <button type="button" className={checked ? 'button primary' : 'text-button'} onClick={() => navigate(next)}>Siguiente <Icon name="next" size={18}/></button>
          ) : pending.some(i => i !== index) ? (
            <button type="button" className="text-button" onClick={() => selectFilter('pending')}>Ir a pendientes <Icon name="next" size={18}/></button>
          ) : null}
        </div>
      </div>
      <p className="privacy">{local ? 'Progreso guardado en este navegador.' : 'El navegador no ha podido guardar tu progreso.'}</p>
    </div>
  );
}
