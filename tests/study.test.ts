import { describe, expect, it } from 'vitest';
import { exampleQuestions } from '@/lib/example';
import { practiceOrder, selectPractice } from '@/lib/practice';
import {
  canGrade, evaluate, matchesFilter, readProgress, reviewMessage, saveProgress, studyQuestion,
} from '@/lib/study';
import { fileProblem, MAX_PDF_BYTES, validSignature } from '@/lib/uploads';

const [single, , multiple] = exampleQuestions;

describe('study decisions', () => {
  it('requires the complete answer set, independently of selection order', () => {
    expect(evaluate(single, ['B']).outcome).toBe('right');
    expect(evaluate(multiple, ['C', 'A']).outcome).toBe('right');
    for (const ids of [['A'], ['A', 'A'], ['A', 'B', 'C'], []]) {
      expect(evaluate(multiple, ids).outcome).toBe('wrong');
    }
  });

  it('keeps doubtful, incomplete and inconsistent keys out of a grade', () => {
    for (const q of [
      { ...single, needsReview: true },
      { ...single, finalAnswer: null },
      { ...single, finalAnswer: 'E' },
      { ...single, finalAnswer: 'A,B' },
      { ...single, options: [single.options[1]] },
      { ...single, options: [...single.options, single.options[0]] },
      { ...multiple, finalAnswer: 'A,A' },
    ]) {
      expect(canGrade(q)).toBe(false);
      expect(matchesFilter(q, undefined, 'review')).toBe(true);
      expect(evaluate(q, ['B']).outcome).toBe('review');
    }
  });

  it('shows review reasons without internal messages or informational flags', () => {
    const question = studyQuestion({ ...single, needsReview: true, confidenceReasons: [
      { code: 'ocr', severity: 'warning', message: 'ignored' }, { severity: 'info', code: 'detected' },
    ] });
    expect(question.flags).toEqual(['ocr']);
    expect(reviewMessage(question)).toContain('escaneo');
    expect(question).not.toHaveProperty('confidenceReasons');
  });

  it('stores selections only and recomputes results from the current answer key', () => {
    const saved = saveProgress({ [single.id]: { selected: ['A'], outcome: 'right' } }, multiple.id);
    expect(saved).not.toContain('right');
    const { attempts, index } = readProgress(exampleQuestions, saved);
    expect(index).toBe(2);
    expect(matchesFilter(single, attempts[single.id], 'wrong')).toBe(true);
    expect(matchesFilter(multiple, attempts[multiple.id], 'pending')).toBe(true);
    expect(matchesFilter(multiple, attempts[multiple.id], 'right')).toBe(false);
  });

  it('ignores invalid and stale browser data', () => {
    for (const data of ['bad', null, ...[['X'], [], ['A', 'A']].map(ids =>
      JSON.stringify({ current: 'missing', selections: { [single.id]: ids } }))]) {
      expect(readProgress(exampleQuestions, data)).toEqual({ attempts: {}, index: 0 });
    }
  });
});

describe('practice selection', () => {
  const pool = Array.from({ length: 60 }, (_, i) => ({ ...single, id: String(i) }));
  const seed = '00112233-0000-4000-8000-0123456789ab';

  it('draws across the entire document without replacement and restores the same round', () => {
    const draw = selectPractice(pool, '10', practiceOrder(seed));
    expect(new Set(draw.map(q => q.id)).size).toBe(10);
    expect(draw.some(q => Number(q.id) >= 10)).toBe(true);
    expect(draw).toEqual(selectPractice(pool, '10', seed));
    expect(draw).not.toEqual(selectPractice(pool, '10', seed.replace('ab', '12')));
    expect(selectPractice(pool, 'all', seed)).toHaveLength(pool.length);
  });

  it('keeps the original order when requested and tolerates malformed links', () => {
    for (const value of ['source', null, 3, ['unexpected'], 'broken']) {
      expect(selectPractice(pool, '20', practiceOrder(value))).toEqual(pool.slice(0, 20));
    }
  });
});

describe('upload validation', () => {
  const valid = { name: 'study.PDF', type: 'application/pdf', size: MAX_PDF_BYTES };
  it('accepts a PDF at the limit even when the browser omits the MIME type', () => {
    expect(fileProblem(valid)).toBeNull();
    expect(fileProblem({ ...valid, type: '' })).toBeNull();
    expect(validSignature(Buffer.from('%PDF-1.6'))).toBe(true);
  });

  it('checks size, extension, MIME and signature independently', () => {
    for (const variant of [{ size: 0 }, { size: MAX_PDF_BYTES + 1 }, { name: 'bad.pdf.zip' }, { type: 'text/plain' }]) {
      expect(fileProblem({ ...valid, ...variant })).toBeTruthy();
    }
    expect(validSignature(Buffer.from('invalid'))).toBe(false);
  });
});

it('includes conflicting sources in both review filters without affecting a score', () => {
  const item = { ...single, flags: ['library-conflict'], needsReview: true };
  expect(matchesFilter(item, undefined, 'review')).toBe(true);
  expect(matchesFilter(item, undefined, 'conflict')).toBe(true);
  expect(matchesFilter(single, undefined, 'conflict')).toBe(false);
  expect(evaluate(item, ['A']).outcome).toBe('review');
  expect(reviewMessage(item)).toContain('Otro PDF');
});
