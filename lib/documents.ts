import { inLibrary, isArchived } from '@/lib/archive';
import { DocumentStatus, type Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { prepareQuestionsForPersistence, questionData } from '@/lib/prepared-questions';
import type { ParseDocumentPayload } from '@/lib/contracts';

import { catalog } from '@/lib/catalog';

export async function countDisputes(id: string) {
  return (await getDocument(id))?.conflicts ?? 0;
}

export async function listDocuments() {
  return (await catalog()).documents;
}

export async function getDocument(documentId: string) {
  return (await catalog()).document(documentId);
}

type DocumentBaseInput = {
  title: string;
  examCode?: string | null;
  fileName: string;
  filePath: string;
  sha256: string;
};

async function replaceableDocument(tx: Prisma.TransactionClient, digest: string, onlyEmpty = false) {
  const document = await tx.document.findUnique({
    where: { sha256: digest },
    select: {
      id: true, notes: true,
      questions: { where: onlyEmpty ? {} : { manuallyEdited: true }, select: { id: true }, take: 1 },
    },
  });
  if (document && (isArchived(document.notes) || document.questions.length)) {
    throw new Error('Restore or reindex the existing document from the library.');
  }
  return document;
}

export async function persistParsedDocument(input: DocumentBaseInput & {
  payload: ParseDocumentPayload;
  onlyEmpty?: boolean;
}) {
  const { payload } = input;
  const preparedQuestions = prepareQuestionsForPersistence(payload.questions);
  const persistenceWarnings = preparedQuestions.warnings;
  const notes = [...payload.metrics.warnings, ...persistenceWarnings].join('\n') || null;
  const lowConfidenceCount = preparedQuestions.questions.filter(({ question }) => question.needsReview).length;
  const status = lowConfidenceCount > 0 ? DocumentStatus.needs_review : DocumentStatus.parsed;

  return prisma.$transaction(async (tx) => {
    const existing = await replaceableDocument(tx, input.sha256, input.onlyEmpty);

    const document = existing
      ? await tx.document.update({
          where: { id: existing.id },
          data: {
            title: input.title,
            examCode: input.examCode,
            fileName: input.fileName,
            filePath: input.filePath,
            status,
            parserVersion: payload.parserVersion,
            pageCount: payload.metrics.pageCount,
            detectedCount: preparedQuestions.questions.length,
            lowConfidenceCount,
            notes,
          },
        })
      : await tx.document.create({
          data: {
            title: input.title,
            examCode: input.examCode,
            fileName: input.fileName,
            filePath: input.filePath,
            sha256: input.sha256,
            status,
            parserVersion: payload.parserVersion,
            pageCount: payload.metrics.pageCount,
            detectedCount: preparedQuestions.questions.length,
            lowConfidenceCount,
            notes,
          },
        });

    await tx.option.deleteMany({
      where: { question: { documentId: document.id } },
    });
    await tx.question.deleteMany({ where: { documentId: document.id } });

    for (const prepared of preparedQuestions.questions) {
      await tx.question.create({ data: questionData(document.id, prepared) });
    }

    return document;
  }, { timeout: 60_000 });
}

export async function persistParseFailure(input: DocumentBaseInput & { notes: string }) {
  return prisma.$transaction(async (tx) => {
    const existing = await replaceableDocument(tx, input.sha256);

    if (existing) {
      const document = await tx.document.update({
        where: { id: existing.id },
        data: {
          title: input.title,
          examCode: input.examCode,
          fileName: input.fileName,
          filePath: input.filePath,
          status: DocumentStatus.parse_failed,
          notes: input.notes,
          parserVersion: null,
          pageCount: null,
          detectedCount: 0,
          lowConfidenceCount: 0,
        },
      });

      await tx.option.deleteMany({
        where: { question: { documentId: document.id } },
      });
      await tx.question.deleteMany({ where: { documentId: document.id } });

      return document;
    }

    return tx.document.create({
      data: {
        title: input.title,
        examCode: input.examCode,
        fileName: input.fileName,
        filePath: input.filePath,
        sha256: input.sha256,
        status: DocumentStatus.parse_failed,
        notes: input.notes,
      },
    });
  });
}

export async function createPracticeSession(documentId?: string) {
  const questions = await prisma.question.findMany({
    where: {
      documentId,
      document: inLibrary,
      reviewStatus: { in: ['approved', 'needs_review'] },
    },
    include: { options: true },
    orderBy: { sourceOrdinal: 'asc' },
    take: 20,
  });

  const session = await prisma.practiceSession.create({
    data: {
      documentId,
      totalQuestions: questions.length,
    },
  });

  return { session, questions };
}
