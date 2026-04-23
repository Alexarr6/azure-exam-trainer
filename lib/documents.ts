import { DocumentStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fingerprintQuestion } from '@/lib/hash';
import type { ParseDocumentPayload } from '@/lib/contracts';

export async function listDocuments() {
  return prisma.document.findMany({
    orderBy: { createdAt: 'desc' },
    include: {
      questions: {
        include: { options: true },
        orderBy: { sourceOrdinal: 'asc' },
      },
    },
  });
}

export async function getDocument(documentId: string) {
  return prisma.document.findUnique({
    where: { id: documentId },
    include: {
      questions: {
        include: { options: true },
        orderBy: { sourceOrdinal: 'asc' },
      },
    },
  });
}

type DocumentBaseInput = {
  title: string;
  examCode?: string | null;
  fileName: string;
  filePath: string;
  sha256: string;
};

export async function persistParsedDocument(input: DocumentBaseInput & {
  payload: ParseDocumentPayload;
}) {
  const { payload } = input;

  return prisma.$transaction(async (tx) => {
    const existing = await tx.document.findUnique({ where: { sha256: input.sha256 } });

    const document = existing
      ? await tx.document.update({
          where: { id: existing.id },
          data: {
            title: input.title,
            examCode: input.examCode,
            fileName: input.fileName,
            filePath: input.filePath,
            status: payload.metrics.lowConfidenceCount > 0 ? DocumentStatus.needs_review : DocumentStatus.parsed,
            parserVersion: payload.parserVersion,
            pageCount: payload.metrics.pageCount,
            detectedCount: payload.metrics.questionCount,
            lowConfidenceCount: payload.metrics.lowConfidenceCount,
            notes: payload.metrics.warnings.join('\n') || null,
          },
        })
      : await tx.document.create({
          data: {
            title: input.title,
            examCode: input.examCode,
            fileName: input.fileName,
            filePath: input.filePath,
            sha256: input.sha256,
            status: payload.metrics.lowConfidenceCount > 0 ? DocumentStatus.needs_review : DocumentStatus.parsed,
            parserVersion: payload.parserVersion,
            pageCount: payload.metrics.pageCount,
            detectedCount: payload.metrics.questionCount,
            lowConfidenceCount: payload.metrics.lowConfidenceCount,
            notes: payload.metrics.warnings.join('\n') || null,
          },
        });

    for (const question of payload.questions) {
      const fingerprint = fingerprintQuestion(
        question.questionText,
        question.options.map((option) => option.text),
      );

      await tx.question.upsert({
        where: {
          documentId_fingerprint: {
            documentId: document.id,
            fingerprint,
          },
        },
        update: {
          sourcePage: question.sourcePage ?? null,
          sourceOrdinal: question.sourceOrdinal,
          questionText: question.questionText,
          explanation: question.explanation ?? null,
          finalAnswer: question.finalAnswer ?? null,
          referencesRaw: question.references.join('\n') || null,
          references: question.references as Prisma.InputJsonValue,
          parseConfidence: question.parseConfidence,
          needsReview: question.needsReview,
          reviewStatus: question.needsReview ? 'needs_review' : 'approved',
          topic: question.topic ?? null,
          options: {
            deleteMany: {},
            create: question.options.map((option) => ({
              label: option.label,
              text: option.text,
              isCorrect: option.isCorrect,
              displayOrder: option.displayOrder,
            })),
          },
        },
        create: {
          documentId: document.id,
          sourcePage: question.sourcePage ?? null,
          sourceOrdinal: question.sourceOrdinal,
          questionText: question.questionText,
          explanation: question.explanation ?? null,
          finalAnswer: question.finalAnswer ?? null,
          referencesRaw: question.references.join('\n') || null,
          references: question.references as Prisma.InputJsonValue,
          parseConfidence: question.parseConfidence,
          needsReview: question.needsReview,
          reviewStatus: question.needsReview ? 'needs_review' : 'approved',
          topic: question.topic ?? null,
          fingerprint,
          options: {
            create: question.options.map((option) => ({
              label: option.label,
              text: option.text,
              isCorrect: option.isCorrect,
              displayOrder: option.displayOrder,
            })),
          },
        },
      });
    }

    return document;
  });
}

export async function persistParseFailure(input: DocumentBaseInput & { notes: string }) {
  const existing = await prisma.document.findUnique({ where: { sha256: input.sha256 } });

  if (existing) {
    return prisma.document.update({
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
  }

  return prisma.document.create({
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
}

export async function createPracticeSession(documentId?: string) {
  const questions = await prisma.question.findMany({
    where: {
      documentId,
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
