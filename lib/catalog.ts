import type { Prisma } from '@prisma/client';
import { buildBank, groupName, uniqueQuestions } from '@/lib/bank';
import { prisma } from '@/lib/prisma';
import { optionLabel, savedCorrection, sourceWindows } from '@/lib/review';
import { canGrade, studyQuestion, type StudyQuestion } from '@/lib/study';

const selection = {
  id: true, title: true, examCode: true, fileName: true, pageCount: true, createdAt: true,
  notes: true, parserVersion: true,
  questions: {
    select: {
      id: true, sourceOrdinal: true, sourcePage: true, questionText: true,
      explanation: true, referencesRaw: true, finalAnswer: true, needsReview: true,
      confidenceReasons: true, updatedAt: true,
      options: {
        orderBy: { displayOrder: 'asc' },
        select: { id: true, label: true, text: true, isCorrect: true },
      },
    },
    orderBy: { sourceOrdinal: 'asc' },
  },
} satisfies Prisma.DocumentSelect;

type Snapshot = Prisma.DocumentGetPayload<{ select: typeof selection }>;

function project(doc: Snapshot, row: Snapshot['questions'][number]): StudyQuestion {
  const { updatedAt, ...fields } = row;
  const question = studyQuestion(fields);
  question.version = updatedAt.toISOString();
  question.documentId = doc.id;
  question.documentTitle = doc.title;
  question.pageCount = doc.pageCount ?? 0;
  question.excerptCount = sourceWindows(row.confidenceReasons).length;
  question.requiredExcerpt = Array.isArray(row.confidenceReasons) &&
    row.confidenceReasons.some(r => r && typeof r === 'object' && 'code' in r && r.code === 'context-attached');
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
  const sources = await prisma.document.findMany({ select: selection, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
  const grouped = new Map<string, StudyQuestion[]>();
  for (const doc of sources) {
    const name = groupName(doc.examCode);
    if (!grouped.has(name)) grouped.set(name, []);
    const items = grouped.get(name)!;
    for (const row of doc.questions) items.push(project(doc, row));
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
    if (!rows.has(q.documentId!)) rows.set(q.documentId!, []);
    rows.get(q.documentId!)!.push(q);
  }
  const documents = sources.map(doc => {
    const questions = rows.get(doc.id) ?? [];
    const conflicts = questions.filter(q => q.flags.includes('library-conflict')).length;
    return {
      id: doc.id, title: doc.title, fileName: doc.fileName, pageCount: doc.pageCount, createdAt: doc.createdAt,
      group: groupName(doc.examCode), version: doc.parserVersion,
      detectedCount: questions.length,
      conflicts, uniqueCount: uniqueQuestions(questions).length,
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
  return { documents, banks, document };
}

export async function librarySummary() {
  const { documents, banks } = await catalog();
  return {
    documents,
    banks: banks.map(({ title, id, name, records, playable, groups, conflicts, documents }) => ({
      title, id, name, groups, conflicts, documents, count: records.length, uniqueCount: playable.length,
      linked: records.filter(q => q.linked).length,
      review: records.filter(q => !canGrade(q)).length,
    })),
  };
}
