import type { StudyQuestion } from '@/lib/study';

export const formatNames = {
  choice: 'Tipo test',
  exhibit: 'Test con imagen',
  hotspot: 'Hotspot y listas',
  placement: 'Arrastrar y ordenar',
};
export type Format = keyof typeof formatNames;
export type FormatCounts = Record<Format,number>;
export const formats = Object.keys(formatNames) as Format[];

export function practiceFormat(value: unknown): Format | 'all' {
  return formats.find(format => format === value) ?? 'all';
}

export function questionFormat(q: StudyQuestion): Format {
  const kind = q.revision?.kind ?? q.activity?.kind;
  if (kind === 'order' || kind === 'sequence' || kind === 'match' || q.activity?.kind === 'subset') return 'placement';
  if (kind === 'table' || kind === 'zones' || kind === 'grid' || kind === 'menu') return 'hotspot';
  if (!q.revision && (kind === 'image' || q.needsReview)) {
    if (/\b(?:drag\s*(?:and|&)?\s*drop|select and place|arrastr\w*)\b/i.test(q.questionText)) return 'placement';
    if (/\b(?:hot\s*(?:spot|area)|answer area|drop.down|zona activa|área de respuesta)\b/i.test(q.questionText)) return 'hotspot';
  }
  return q.requiredExcerpt || q.excerptCount || q.activity ? 'exhibit' : 'choice';
}

export function formatCounts(questions: StudyQuestion[]) {
  const counts: FormatCounts = { choice:0, exhibit:0, hotspot:0, placement:0 };
  for (const q of questions) counts[questionFormat(q)]++;
  return counts;
}
