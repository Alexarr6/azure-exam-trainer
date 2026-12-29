import type { Prisma } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { inLibrary } from '@/lib/archive';
import { prepareQuestionsForPersistence, questionData } from '@/lib/prepared-questions';
import { storedActivity } from '@/lib/activity';
import { normalizedQuestionSchema, type ParseDocumentPayload } from '@/lib/contracts';
import { sha256 } from '@/lib/hash';
import { runParser } from '@/lib/parser';
import { prisma } from '@/lib/prisma';
import { localSource } from '@/lib/storage';
import { sourceWindows } from '@/lib/review';
import { studyQuestion, type StudyQuestion } from '@/lib/study';

export function savedReading(reasons: unknown) {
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
    sourceOrdinal: reading.sourceOrdinal,
    sourcePage: reading.sourcePage ?? null,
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


type Original = { confidenceReasons: unknown; sourcePage: number | null; sourceOrdinal: number };

function sameEditedSource(row: Original, next: ParseDocumentPayload['questions'][number]) {
  const reading = savedReading(row.confidenceReasons);
  const page = reading ? reading.sourcePage : row.sourcePage;
  if ((page ?? null) !== (next.sourcePage ?? null)) return false;
  if (!page && (reading?.sourceOrdinal ?? row.sourceOrdinal) !== next.sourceOrdinal) return false;
  if (reading && (reading.questionText !== next.questionText || reading.options.length !== next.options.length ||
      reading.options.some((option,i) => option.text !== next.options[i].text))) return false;

  const previous = readingActivity(row.confidenceReasons)?.blank;
  const blank = next.activity?.blank;
  if (previous || blank) {
    if (!previous || !blank || previous.page !== blank.page) return false;
    const coordinates = ['top','bottom','left','right'] as const;
    return coordinates.every(axis => Math.abs(previous[axis] - blank[axis]) <= 1);
  }
  const windows = readingWindows(row.confidenceReasons);
  const areas = next.regions ?? [];
  return windows.length === areas.length && windows.every((area,i) => area.page === areas[i].page &&
    Math.abs(area.top - areas[i].top) <= 1 && Math.abs(area.bottom - areas[i].bottom) <= 1);
}

export const readerVersion = '0.4.0';

export async function saveReading(id: string, digest: string, payload: ParseDocumentPayload, stamp?: string) {
  const legacy = payload.parserVersion === '0.3.0';
  if (!legacy && payload.parserVersion !== readerVersion) return false;
  const { questions, warnings } = prepareQuestionsForPersistence(payload.questions);
  if (!questions.length || questions.some(({question:q}, i) =>
    (q.sourcePage && q.sourcePage > payload.metrics.pageCount) ||
    (i > 0 && q.sourceOrdinal <= questions[i-1].question.sourceOrdinal))) return false;
  return prisma.$transaction(async tx => {
    const doc = await tx.document.findUnique({
      where: { id, ...inLibrary },
      select: {
        parserVersion: true, sha256: true, pageCount: true, updatedAt:true,
        questions: {
          select: { id:true, fingerprint:true, manuallyEdited:true, sourceOrdinal:true, sourcePage:true,
            questionText:true, confidenceReasons:true, updatedAt:true, reviewStatus:true },
          orderBy: { sourceOrdinal:'asc' },
        },
      },
    });
    if (!doc || doc.sha256 !== digest || doc.pageCount !== payload.metrics.pageCount ||
        (stamp && doc.updatedAt.toISOString() !== stamp)) return false;
    if (legacy && (doc.parserVersion !== '0.2.0' || doc.questions.length !== questions.length)) return false;
    const previous = new Map(doc.questions.map(row => [row.fingerprint, row]));
    const actions = questions.map((prepared, i) => {
      const row = legacy ? doc.questions[i] : previous.get(prepared.fingerprint);
      if (row) previous.delete(row.fingerprint);
      return {prepared, row};
    });
    if (actions.some(({prepared:{question:q},row}) => row && (
      (legacy && (row.sourceOrdinal !== q.sourceOrdinal || row.sourcePage !== q.sourcePage || !sameReadingPosition(row.questionText, q))) ||
      (row.manuallyEdited && !sameEditedSource(row, q))
    ))) return false;
    const retired = [...previous.values()].filter(row => row.reviewStatus !== 'retired');
    if (retired.some(row => row.manuallyEdited)) return false;
    for (const { prepared, row } of actions) {
      if (!row) {
        await tx.question.create({data: questionData(id, prepared)});
        continue;
      }
      const original = Array.isArray(row.confidenceReasons) ? row.confidenceReasons : [];
      const keep = original.filter(r => !(r && typeof r === 'object' && 'code' in r && r.code === 'local-reading'));
      const reading = prepared.question;
      await tx.question.update({
        where: { id: row.id, updatedAt: row.updatedAt },
        data: {
          reviewStatus: reading.needsReview ? 'needs_review' : 'approved',
          confidenceReasons: [...keep, { code:'local-reading', severity:'info', reading }] as Prisma.InputJsonValue,
        },
      });
    }
    for (const row of retired) {
      await tx.question.update({where:{id:row.id,updatedAt:row.updatedAt}, data:{reviewStatus:'retired'}});
    }
    const lowConfidenceCount = questions.filter(({question}) => question.needsReview).length;
    await tx.document.update({
      where: { id, updatedAt:doc.updatedAt },
      data: {
        parserVersion: payload.parserVersion, notes: [...payload.metrics.warnings,...warnings].join('\n') || null,
        detectedCount:questions.length, lowConfidenceCount,
        status:lowConfidenceCount ? 'needs_review' : 'parsed',
      },
    });
    return true;
  }, { timeout: 60_000 });
}

export async function updateReading(id: string, stamp: string) {
  const doc = await prisma.document.findUnique({
    where: { id, ...inLibrary }, select: { filePath: true, sha256: true, updatedAt:true },
  });
  if (!doc || doc.updatedAt.toISOString() !== stamp) return false;
  const path = await localSource(doc.filePath);
  const digest = sha256(await readFile(path));
  if (digest !== doc.sha256) return false;
  const payload = await runParser(path);
  return saveReading(id, digest, payload, stamp);
}
