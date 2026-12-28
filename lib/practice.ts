import { sha256 } from '@/lib/hash';
import type { StudyQuestion } from '@/lib/study';

export function practiceOrder(value: unknown) {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)
    ? value : 'source';
}

export function selectPractice(questions: StudyQuestion[], size: string | undefined, order: string) {
  const count = ['10', '20', '50'].includes(size ?? '') ? Number(size) : questions.length;
  if (order === 'source') return questions.slice(0, count);
  return questions
    .map(question => ({ question, key: sha256(Buffer.from(`${order}:${question.id}`)) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(0, count)
    .map(entry => entry.question);
}
