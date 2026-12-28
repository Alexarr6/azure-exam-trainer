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
  linked?: Origin;
  conflicts?: Origin[];
  duplicates?: number;
};

export type Answer = { selected: string[]; outcome: 'right' | 'wrong' | 'review' };
export type Attempts = Record<string, Answer>;
export type Filter = 'all' | 'pending' | 'right' | 'wrong' | 'review' | 'conflict';

export function studyQuestion({ confidenceReasons, ...fields }: Omit<StudyQuestion, 'flags'> & { confidenceReasons: unknown }): StudyQuestion {
  const flags = Array.isArray(confidenceReasons) ? confidenceReasons.flatMap(reason =>
    reason && typeof reason.code === 'string' && reason.severity !== 'info' ? [reason.code] : []
  ) : [];
  return { ...fields, flags };
}

export function canGrade(question: StudyQuestion) {
  if (question.needsReview || !question.finalAnswer || question.options.length < 2) return false;
  if (question.requiredExcerpt && !question.excerptCount) return false;
  if (!question.questionText.trim() || question.options.some((option, i) =>
    !option.text.trim() || option.label !== optionLabel(i))) return false;
  if (new Set(question.options.map(option => option.text.normalize().trim().replace(/\s+/g,' '))).size !== question.options.length) return false;
  if (question.revision && question.revision.kind !== 'choice') {
    return question.revision.rows.length === question.revision.keys.length &&
      question.revision.keys.every(key => question.options.some(o => o.label === key));
  }
  const keys = question.finalAnswer.split(/[,/ ]+/).filter(Boolean);
  const correct = question.options.filter(option => option.isCorrect);
  if (new Set(keys).size !== keys.length) return false;
  return correct.length > 0 && keys.length === correct.length && correct.every(option => keys.includes(option.label));
}

export function evaluate(question: StudyQuestion, selected: string[]): Answer {
  if (!canGrade(question)) return { selected, outcome: 'review' };
  if (question.revision && question.revision.kind !== 'choice') {
    const keys = question.revision.keys;
    const right = selected.length === keys.length && keys.every((key, index) =>
      question.options.some(option => option.id === selected[index] && option.label === key));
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
  return answer?.outcome === filter;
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
    const rows = question.revision && question.revision.kind !== 'choice' ? question.revision.rows.length : 0;
    const validCount = rows ? ids.length === rows : (ids.length > 0 || !canGrade(question)) && new Set(ids).size === ids.length;
    if (validCount && ids.every(id => question.options.some(option => option.id === id))) {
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
  if (flags.includes('region-ocr')) return 'Opciones recuperadas por OCR. Contrasta el texto y la clave antes de confirmar.';
  if (flags.includes('superseded')) return 'Se ha comprobado otra solución con una referencia. Consulta la corrección del banco.';
  if (flags.includes('visual-context') || flags.includes('case-context')) return 'Consulta la página original para ver el caso, la tabla o la imagen.';
  if (flags.includes('ocr')) return 'Texto reconocido en un escaneo. Compruébalo con el original.';
  if (flags.includes('conflicting-keys')) return 'Hay varias soluciones que no coinciden.';
  if (flags.includes('selection-count')) return 'La cantidad de respuestas no coincide con el enunciado.';
  if (!question.options.length && question.finalAnswer) return 'Respuesta abierta. Piensa en tu solución antes de mostrar la del PDF.';
  if (!question.finalAnswer) return 'No se ha podido asociar una solución segura a estas opciones.';
  return 'Revisa las opciones y la respuesta en la página original.';
}
