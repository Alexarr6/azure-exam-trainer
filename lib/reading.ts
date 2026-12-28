import type { Prisma } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { storedActivity } from '@/lib/activity';
import { normalizedQuestionSchema, type ParseDocumentPayload } from '@/lib/contracts';
import { sha256 } from '@/lib/hash';
import { runParser } from '@/lib/parser';
import { prisma } from '@/lib/prisma';
import { localSource } from '@/lib/storage';
import { sourceWindows } from '@/lib/review';
import { studyQuestion, type StudyQuestion } from '@/lib/study';

function savedReading(reasons: unknown) {
  if (!Array.isArray(reasons)) return;
  const entry = reasons.find(r => r?.code === 'local-reading');
  if (entry) return normalizedQuestionSchema.safeParse(entry.reading).data;
}

export function readingActivity(reasons: unknown) {
  const reading = savedReading(reasons);
  return reading ? reading.activity : storedActivity(reasons);
}

export function readingWindows(reasons: unknown) {
  const reading = savedReading(reasons);
  return reading ? reading.regions ?? [] : sourceWindows(reasons);
}

export function applyReading(raw: StudyQuestion, reasons: unknown): StudyQuestion {
  const reading = savedReading(reasons);
  const flags = reading?.confidenceReasons ?? reasons;
  const requiredExcerpt = Array.isArray(flags) && flags.some(r => r?.code === 'context-attached');
  const excerptCount = reading ? reading.regions?.length ?? 0 : sourceWindows(reasons).length;
  if (!reading) return { ...raw, requiredExcerpt, excerptCount, activity: storedActivity(reasons) };

  return studyQuestion({
    ...raw,
    requiredExcerpt, excerptCount, activity: reading.activity,
    questionText: reading.questionText,
    explanation: reading.explanation ?? null,
    referencesRaw: reading.references.join('\n') || null,
    finalAnswer: reading.finalAnswer ?? null,
    needsReview: reading.needsReview,
    confidenceReasons: reading.confidenceReasons,
    options: reading.options.map((o, index) => {
      const old = raw.options[index];
      const same = raw.questionText === reading.questionText && old?.label === o.label && old?.text === o.text;
      return { id: same ? old.id : raw.id + '-read-' + index, label: o.label, text: o.text, isCorrect: o.isCorrect };
    }),
  });
}

function tokens(value: string) {
  return value.normalize().trim().split(/\s+/);
}

export function sameReadingPosition(original: string, next: ParseDocumentPayload['questions'][number]) {
  const before = tokens(original);
  const after = tokens(next.questionText);
  if (before.slice(0,3).join(' ') === after.slice(0,3).join(' ')) return true;
  if (before.length < 8) return false;
  const text = [next.questionText];
  if (next.confidenceReasons.some(reason => reason.code === 'region-ocr')) {
    text.push(...next.options.map(option => option.text));
  }
  const phrases = new Set<string>();
  for (let i=0; i+8<=before.length; i++) phrases.add(before.slice(i,i+8).join(' '));
  const recovered = tokens(text.join(' '));
  for (let i=0; i+8<=recovered.length; i++) {
    const phrase = recovered.slice(i,i+8).join(' ');
    if (phrase.length >= 32 && phrases.has(phrase)) return true;
  }
  return false;
}

export async function saveReading(id: string, digest: string, payload: ParseDocumentPayload) {
  if (payload.parserVersion !== '0.3.0' || !payload.questions.length) return false;
  return prisma.$transaction(async tx => {
    const doc = await tx.document.findUnique({
      where: { id },
      select: {
        parserVersion: true, sha256: true, pageCount: true,
        questions: {
          select: { id:true, sourceOrdinal:true, sourcePage:true, questionText:true, confidenceReasons:true, updatedAt:true },
          orderBy: { sourceOrdinal:'asc' },
        },
      },
    });
    if (!doc || doc.parserVersion !== '0.2.0' || doc.sha256 !== digest || doc.pageCount !== payload.metrics.pageCount ||
        doc.questions.length !== payload.questions.length) return false;
    const matches = doc.questions.every((row, i) => {
      const q = payload.questions[i];
      return row.sourcePage === q.sourcePage && row.sourceOrdinal === q.sourceOrdinal &&
        sameReadingPosition(row.questionText,q);
    });
    if (!matches) return false;
    for (const [index, row] of doc.questions.entries()) {
      const original = Array.isArray(row.confidenceReasons) ? row.confidenceReasons : [];
      const reading = payload.questions[index];
      await tx.question.update({
        where: { id: row.id, updatedAt: row.updatedAt },
        data: { confidenceReasons: [...original, { code:'local-reading', severity:'info', reading }] as Prisma.InputJsonValue },
      });
    }
    await tx.document.update({
      where: { id }, data: { parserVersion: payload.parserVersion, notes: payload.metrics.warnings.join('\n') || null },
    });
    return true;
  }, { timeout: 60_000 });
}

export async function updateReading(id: string) {
  const doc = await prisma.document.findUnique({
    where: { id }, select: { filePath: true, sha256: true, parserVersion: true },
  });
  if (doc?.parserVersion !== '0.2.0') return false;
  const path = await localSource(doc.filePath);
  const digest = sha256(await readFile(path));
  if (digest !== doc.sha256) return false;
  const payload = await runParser(path);
  return saveReading(id, digest, payload);
}
