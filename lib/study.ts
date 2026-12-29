import { questionFormat, type Format } from '@/lib/formats';
import { formKind, optionCount, type Activity } from '@/lib/activity';
import { optionLabel, type Correction } from '@/lib/review';

export type Origin = { id: string; title: string; page: number | null; ordinal: number };

export type Choice = { id: string; label: string; text: string; isCorrect: boolean };

export type StudyQuestion = {
  id: string;
  sourceOrdinal: number;
  sourcePage: number | null;
  questionText: string;
  explanation: string | null;
  referencesRaw: string | null;
  finalAnswer: string | null;
  needsReview: boolean;
  flags: string[];
  options: Choice[];
  documentId?: string;
  documentTitle?: string;
  pageCount?: number;
  excerptCount?: number;
  requiredExcerpt?: boolean;
  version?: string;
  revision?: Correction;
  activity?: Activity;
  linked?: Origin;
  conflicts?: Origin[];
  duplicates?: number;
  sharedStem?: string;
  printedVariant?: string;
};

export type Answer = { selected: string[]; outcome: 'right' | 'wrong' | 'review' };
export type Attempts = Record<string, Answer>;
export type Filter = 'all' | 'pending' | 'right' | 'wrong' | 'review' | 'conflict' | 'unscored-graphic' | Format;

export function studyQuestion({ confidenceReasons, ...fields }: Omit<StudyQuestion, 'flags'> & { confidenceReasons: unknown }): StudyQuestion {
  const flags = Array.isArray(confidenceReasons) ? confidenceReasons.flatMap(reason =>
    reason && typeof reason.code === 'string' && reason.severity !== 'info' ? [reason.code] : []
  ) : [];
  return { ...fields, flags };
}

export function activeGraphic(question: StudyQuestion) {
  const { activity, revision } = question;
  if (!activity?.slots.length) return;
  if (!revision) return activity;
  if (revision.choicesByRow) return;
  const rows = activity.kind === 'subset' ? 0 : activity.slots.length;
  const options = activity.cards.length || Math.max(...activity.slots.map(line => line.length));
  if (revision.kind === formKind(activity) && revision.rows.length === rows && revision.options.length === options) return activity;
}

export function responseRows(question: StudyQuestion) {
  return question.revision?.rows.length ?? question.activity?.slots.length ?? 0;
}

export function rowKeys(question: StudyQuestion) {
  return question.revision?.keys ?? question.activity?.keys.map(optionLabel) ?? [];
}

export function canGrade(question: StudyQuestion) {
  if (question.needsReview || !question.finalAnswer || question.options.length < 2) return false;
  if (question.requiredExcerpt && !question.excerptCount) return false;
  if (!question.questionText.trim() || question.options.some((option, i) =>
    !option.text.trim() || option.label !== optionLabel(i))) return false;
  if (new Set(question.options.map(option => option.text.normalize().trim().replace(/\s+/g,' '))).size !== question.options.length) return false;
  if (question.revision?.kind === 'zones' && !question.activity) return false;
  const graphic = activeGraphic(question);
  if (question.activity && !question.revision && (!graphic?.solved || !graphic.keys.length)) return false;
  if (responseRows(question)) {
    const keys = rowKeys(question);
    if (responseRows(question) !== keys.length || question.finalAnswer !== keys.join(',')) return false;
    return keys.every((key, index) => question.options.some(o => o.label === key) &&
      (!graphic || key.charCodeAt(0) - 65 < optionCount(graphic, index)) &&
      (!question.revision?.choicesByRow || key.charCodeAt(0) - 65 < (question.revision.choicesByRow[index]?.length ?? 0)));
  }
  const keys = question.finalAnswer.split(/[,/ ]+/).filter(Boolean);
  const correct = question.options.filter(option => option.isCorrect);
  if (new Set(keys).size !== keys.length) return false;
  return correct.length > 0 && keys.length === correct.length && correct.every(option => keys.includes(option.label));
}

export function evaluate(question: StudyQuestion, selected: string[]): Answer {
  if (!canGrade(question)) return { selected, outcome: 'review' };
  if (responseRows(question)) {
    const keys = rowKeys(question);
    const unordered = !question.revision && question.activity?.kind === 'subset';
    const right = selected.length === keys.length && keys.every((key, index) =>
      question.options.some(option => option.label === key &&
        (unordered ? selected.includes(option.id) : option.id === selected[index])));
    return { selected, outcome: right ? 'right' : 'wrong' };
  }
  const expected = question.options.filter(option => option.isCorrect);
  const right = selected.length === expected.length && expected.every(option => selected.includes(option.id));
  return { selected, outcome: right ? 'right' : 'wrong' };
}

export function matchesFilter(question: StudyQuestion, answer: Answer | undefined, filter: Filter) {
  if (filter === 'all') return true;
  if (filter === 'pending') return !answer;
  if (filter === 'review') return !canGrade(question);
  if (filter === 'conflict') return question.flags.includes('library-conflict');
  if (filter === 'wrong' || filter === 'right') return answer?.outcome === filter;
  const format = questionFormat(question);
  if (filter === 'unscored-graphic') return (format === 'hotspot' || format === 'placement') && !canGrade(question);
  return filter === format;
}

export function readProgress(questions: StudyQuestion[], value: string | null) {
  const attempts: Attempts = {};
  let data;
  try {
    data = value ? JSON.parse(value) : null;
  } catch {
    return { attempts, index: 0 };
  }
  const current = questions.findIndex(question => question.id === data?.current);
  for (const question of questions) {
    const ids = data?.selections?.[question.id];
    if (!Array.isArray(ids)) continue;
    const review = !canGrade(question);
    const draft = ids.length === 1 && typeof ids[0] === 'string' && ids[0].startsWith('draft:') && ids[0].length <= 1206;
    if (review && (!ids.length || (question.options.length < 2 && draft) ||
        (!question.options.length && ids.length <= 512 &&
         ids.every(id => typeof id === 'string' && /^(?:try-\d|word-\d{1,2}-\d{1,4}|check-\d{1,2}-\d{1,2})?$/.test(id))))) {
      attempts[question.id] = {selected:ids,outcome:'review'};
      continue;
    }
    const rows = responseRows(question);
    if (review && !rows && questionFormat(question)==='placement' && ids.length===question.options.length &&
        ids.every(id=>id==='' || question.options.some(o=>o.id===id)) &&
        new Set(ids.filter(Boolean)).size === ids.filter(Boolean).length) {
      attempts[question.id] = {selected:ids,outcome:'review'};
      continue;
    }
    const validCount = rows ? ids.length === rows : (ids.length > 0 || !canGrade(question)) && new Set(ids).size === ids.length;
    const valid = ids.every((id,i) => {
      const col = question.options.findIndex(option => option.id === id);
      const graphic = activeGraphic(question);
      if (!id && rows && !canGrade(question)) return true;
      return col >= 0 && (!graphic || col < optionCount(graphic,i)) &&
        (!question.revision?.choicesByRow || col < (question.revision.choicesByRow[i]?.length ?? 0));
    });
    if (validCount && valid) {
      attempts[question.id] = evaluate(question, ids);
    }
  }
  return { attempts, index: Math.max(0, current) };
}

export function saveProgress(attempts: Attempts, current: string) {
  return JSON.stringify({
    current,
    selections: Object.fromEntries(Object.entries(attempts).map(([id, answer]) => [id, answer.selected])),
  });
}

export function reviewMessage(question: StudyQuestion) {
  const { flags } = question;
  if (flags.includes('library-conflict')) {
    if (flags.includes('conflicting-keys') || question.conflicts?.some(c => c.id === question.documentId)) {
      return 'Hay distintas soluciones en este PDF. Compara los enunciados, las opciones y las claves.';
    }
    return 'Otro PDF de la biblioteca da una solución distinta para el mismo enunciado y las mismas opciones.';
  }
  if (flags.includes('ambiguous-copy')) return 'Varias preguntas comparten esta imagen y parte del enunciado. Revisa el contexto del PDF.';
  if (flags.includes('context-overflow')) return 'El caso ocupa varias páginas. Consulta las que faltan en «Original» antes de responder.';
  if (flags.includes('region-ocr')) return 'Opciones recuperadas por OCR. Contrasta el texto y la clave antes de confirmar.';
  if (flags.includes('superseded')) return 'Se ha comprobado otra solución con una referencia. Consulta la corrección del banco.';
  if (question.activity && !question.activity.keys.length) {
    return question.activity.solved
      ? 'Puedes responder y comparar con la solución original. Las marcas requieren confirmación.'
      : 'Falta una solución gráfica inequívoca. Puedes completar la clave en «Corregir o completar».';
  }
  if (flags.includes('visual-context') || flags.includes('case-context')) return 'Consulta la página original para ver el caso, la tabla o la imagen.';
  if (flags.includes('ocr')) return 'Texto reconocido en un escaneo. Compruébalo con el original.';
  if (flags.includes('conflicting-keys')) return 'Hay varias soluciones que no coinciden.';
  if (flags.includes('selection-count')) return 'La cantidad de respuestas no coincide con el enunciado.';
  if (!question.options.length && question.finalAnswer) return 'Respuesta abierta. Piensa en tu solución antes de mostrar la del PDF.';
  if (!question.finalAnswer) return 'No se ha podido asociar una solución segura a estas opciones.';
  return 'Revisa las opciones y la respuesta en la página original.';
}
