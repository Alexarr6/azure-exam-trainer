import { activeQuestion, isArchived } from '@/lib/archive';
import { formatCounts } from '@/lib/formats';
import type { Prisma } from '@prisma/client';
import { buildBank, groupName, uniqueQuestions } from '@/lib/bank';
import { prisma } from '@/lib/prisma';
import { optionLabel, savedCorrection } from '@/lib/review';
import { applyReading } from '@/lib/reading';
import { canGrade, matchesFilter, studyQuestion, type StudyQuestion } from '@/lib/study';

const documentFields = {
  id: true, title: true, examCode: true, fileName: true, pageCount: true, createdAt: true,
  notes: true, parserVersion: true, updatedAt: true,
} satisfies Prisma.DocumentSelect;

const questionFields = {
  id: true, documentId: true, sourceOrdinal: true, sourcePage: true, questionText: true,
  explanation: true, referencesRaw: true, finalAnswer: true, needsReview: true,
  confidenceReasons: true, updatedAt: true,
} satisfies Prisma.QuestionSelect;

type Source = Prisma.DocumentGetPayload<{ select: typeof documentFields }>;
type Row = Prisma.QuestionGetPayload<{ select: typeof questionFields }> & { options: StudyQuestion['options'] };

async function snapshot() {
  const [documents, questions, options] = await prisma.$transaction([
    prisma.document.findMany({ select: documentFields, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] }),
    prisma.question.findMany({ where: activeQuestion, select: questionFields, orderBy: { sourceOrdinal: 'asc' } }),
    prisma.option.findMany({
      where: { question: activeQuestion },
      select: { id: true, questionId: true, label: true, text: true, isCorrect: true },
      orderBy: { displayOrder: 'asc' },
    }),
  ]);

  const rows = new Map<string, Row>();
  const sources = new Map<string, Row[]>();
  for (const question of questions) {
    const row: Row = { ...question, options: [] };
    rows.set(row.id, row);
    if (!sources.has(row.documentId)) sources.set(row.documentId, []);
    sources.get(row.documentId)!.push(row);
  }
  for (const { questionId, ...option } of options) rows.get(questionId)?.options.push(option);
  return documents.map(doc => ({ ...doc, questions: sources.get(doc.id) ?? [] }));
}

function project(doc: Source, row: Row): StudyQuestion {
  const { updatedAt, ...fields } = row;
  const question = applyReading(studyQuestion(fields), row.confidenceReasons);
  question.version = updatedAt.toISOString();
  question.documentId = doc.id;
  question.documentTitle = doc.title;
  question.pageCount = doc.pageCount ?? 0;
  const revision = savedCorrection(row.confidenceReasons);
  if (!revision) return question;
  return {
    ...question, revision, questionText: revision.prompt, explanation: revision.evidence || null,
    referencesRaw: revision.url || null, flags: [], needsReview: false,
    finalAnswer: revision.keys.join(','),
    options: revision.options.map((text, i) => ({
      id: row.id + '-' + updatedAt.getTime() + '-' + i, label: optionLabel(i), text,
      isCorrect: revision.keys.includes(optionLabel(i)),
    })),
  };
}

export async function catalog() {
  const all = await snapshot();
  const sources = all.filter(doc => !isArchived(doc.notes));
  const archived = all.filter(doc => isArchived(doc.notes)).map(doc => ({
    id: doc.id, title: doc.title, stamp: doc.updatedAt.toISOString(),
  }));
  const grouped = new Map<string, StudyQuestion[]>();
  for (const doc of sources) {
    const name = groupName(doc.examCode);
    if (!grouped.has(name)) grouped.set(name, []);
    const items = grouped.get(name)!;
    items.push(...doc.questions.map(row => project(doc, row)).sort((a,b) => a.sourceOrdinal - b.sourceOrdinal));
  }
  const banks = [...grouped].map(([name, records]) => {
    const bank = buildBank(records);
    const members = sources.filter(doc => groupName(doc.examCode) === name);
    return {
      ...bank, name, id: 'bank-' + members.map(doc => doc.id).sort()[0],
      documents: members.length, title: name || 'Sin asignar',
    };
  });
  const rows = new Map<string, StudyQuestion[]>();
  for (const bank of banks) for (const q of bank.records) {
    if (q.activity?.sketch) delete q.activity.sketch;
    if (!rows.has(q.documentId!)) rows.set(q.documentId!, []);
    rows.get(q.documentId!)!.push(q);
  }
  const documents = sources.map(doc => {
    const questions = rows.get(doc.id) ?? [];
    const conflicts = questions.filter(q => q.flags.includes('library-conflict')).length;
    const unique = uniqueQuestions(questions);
    return {
      id: doc.id, title: doc.title, fileName: doc.fileName, pageCount: doc.pageCount, createdAt: doc.createdAt,
      group: groupName(doc.examCode), version: doc.parserVersion, stamp: doc.updatedAt.toISOString(),
      detectedCount: questions.length,
      unscoredInteractive: questions.filter(q => matchesFilter(q, undefined, 'unscored-graphic')).length,
      conflicts, uniqueCount: unique.length, formats: formatCounts(unique),
      lowConfidenceCount: questions.filter(q => !canGrade(q)).length,
    };
  });
  function document(id: string) {
    const doc = documents.find(d => d.id === id);
    if (!doc) return null;
    const questions = (rows.get(id) ?? []).map(q => ({
      ...q, confidenceReasons: q.flags.map(code => ({ code, severity: 'warning' })),
    }));
    return { ...doc, notes: sources.find(d => d.id === id)?.notes, questions };
  }
  return { documents, banks, document, archived };
}

export async function librarySummary() {
  const { documents, banks, archived } = await catalog();
  return {
    documents, archived,
    banks: banks.map(({ title, id, name, records, playable, groups, conflicts, documents }) => ({
      title, id, name, groups, conflicts, documents, count: records.length, uniqueCount: playable.length,
      formats: formatCounts(playable), manual: playable.filter(q => q.revision).length,
      linked: records.filter(q => q.linked).length,
      review: records.filter(q => !canGrade(q)).length,
    })),
  };
}
