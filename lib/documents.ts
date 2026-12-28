import { DocumentStatus, Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fingerprintQuestion } from '@/lib/hash';
import type { NormalizedQuestion, ParseDocumentPayload } from '@/lib/contracts';

async function disputedQuestions() {
  return prisma.$queryRaw<{ id: string; documentId: string }[]>`
    SELECT id, documentId
    FROM Question
    WHERE needsReview = 0 AND finalAnswer IS NOT NULL AND fingerprint IN (
      SELECT fingerprint
      FROM Question
      WHERE needsReview = 0 AND finalAnswer IS NOT NULL
      GROUP BY fingerprint
      HAVING COUNT(DISTINCT finalAnswer) > 1
    )
  `;
}

export async function countDisputes(id: string) {
  return (await disputedQuestions()).filter(row => row.documentId === id).length;
}

export async function listDocuments() {
  const documents = await prisma.document.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      title: true,
      fileName: true,
      detectedCount: true,
      lowConfidenceCount: true,
      pageCount: true,
      createdAt: true,
    },
  });
  const counts = new Map<string, number>();
  for (const { documentId } of await disputedQuestions()) {
    counts.set(documentId, (counts.get(documentId) ?? 0) + 1);
  }
  return documents.map(document => ({
    ...document,
    lowConfidenceCount: document.lowConfidenceCount + (counts.get(document.id) ?? 0),
  }));
}

export async function getDocument(documentId: string) {
  const document = await prisma.document.findUnique({
    where: { id: documentId },
    include: {
      questions: {
        select: {
          id: true, sourceOrdinal: true, sourcePage: true, questionText: true,
          explanation: true, referencesRaw: true, finalAnswer: true, needsReview: true,
          confidenceReasons: true,
          options: {
            orderBy: { displayOrder: 'asc' },
            select: { id: true, label: true, text: true, isCorrect: true },
          },
        },
        orderBy: { sourceOrdinal: 'asc' },
      },
    },
  });
  if (!document) return null;
  const conflicts = new Set((await disputedQuestions())
    .filter(row => row.documentId === documentId).map(row => row.id));
  for (const question of document.questions) {
    if (!conflicts.has(question.id)) continue;
    question.needsReview = true;
    question.confidenceReasons = [
      ...(Array.isArray(question.confidenceReasons) ? question.confidenceReasons : []),
      { code: 'library-conflict', severity: 'warning' },
    ];
  }
  return { ...document, conflicts: conflicts.size };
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
  const preparedQuestions = prepareQuestionsForPersistence(payload.questions);
  const persistenceWarnings = preparedQuestions.warnings;
  const notes = [...payload.metrics.warnings, ...persistenceWarnings].join('\n') || null;
  const lowConfidenceCount = preparedQuestions.questions.filter(({ question }) => question.needsReview).length;
  const status = lowConfidenceCount > 0 ? DocumentStatus.needs_review : DocumentStatus.parsed;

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

    for (const { question, fingerprint } of preparedQuestions.questions) {
      await tx.question.create({
        data: {
          documentId: document.id,
          sourcePage: question.sourcePage ?? null,
          sourceOrdinal: question.sourceOrdinal,
          questionText: question.questionText,
          explanation: question.explanation ?? null,
          finalAnswer: question.finalAnswer ?? null,
          referencesRaw: question.references.join('\n') || null,
          references: question.references as Prisma.InputJsonValue,
          confidenceReasons: question.confidenceReasons as Prisma.InputJsonValue,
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
  }, { timeout: 60_000 });
}

type PreparedQuestion = {
  question: NormalizedQuestion;
  fingerprint: string;
};

function prepareQuestionsForPersistence(questions: NormalizedQuestion[]): {
  questions: PreparedQuestion[];
  warnings: string[];
} {
  const prepared: PreparedQuestion[] = [];
  const warnings: string[] = [];
  const seen = new Map<string, PreparedQuestion>();
  const duplicateLowValueFingerprints = findDuplicateLowValueFingerprints(questions);

  for (const question of questions) {
    const baseFingerprint = fingerprintQuestion(
      question.questionText,
      question.options.map((option) => option.text),
    );

    if (duplicateLowValueFingerprints.has(baseFingerprint)) {
      warnings.push(
        `Skipped duplicate low-value question at ordinal ${question.sourceOrdinal}`,
      );
      continue;
    }

    const existing = seen.get(baseFingerprint);

    if (!existing) {
      const preparedQuestion = { question, fingerprint: baseFingerprint };
      prepared.push(preparedQuestion);
      seen.set(baseFingerprint, preparedQuestion);
      continue;
    }

    const collisionFingerprint = fingerprintQuestion(
      `${question.questionText}\ncollision:${question.sourceOrdinal}`,
      question.options.map((option) => option.text),
    );
    warnings.push(
      `Preserved fingerprint collision at ordinal ${question.sourceOrdinal} with deterministic collision fingerprint`,
    );
    const preparedQuestion = { question, fingerprint: collisionFingerprint };
    prepared.push(preparedQuestion);
    seen.set(collisionFingerprint, preparedQuestion);
  }

  return { questions: prepared, warnings };
}

function findDuplicateLowValueFingerprints(questions: NormalizedQuestion[]) {
  const groups = new Map<string, NormalizedQuestion[]>();

  for (const question of questions) {
    const fingerprint = fingerprintQuestion(
      question.questionText,
      question.options.map((option) => option.text),
    );
    groups.set(fingerprint, [...(groups.get(fingerprint) ?? []), question]);
  }

  return new Set(
    [...groups.entries()]
      .filter(([, groupedQuestions]) => {
        if (groupedQuestions.length < 2) {
          return false;
        }

        const [firstQuestion] = groupedQuestions;
        return (
          isLowValuePseudoQuestion(firstQuestion.questionText) &&
          groupedQuestions.every(
            (question) =>
              question.options.length === 0 &&
              normalizeDuplicateText(question.questionText) ===
                normalizeDuplicateText(firstQuestion.questionText),
          )
        );
      })
      .map(([fingerprint]) => fingerprint),
  );
}

function normalizeDuplicateText(text: string) {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

function isLowValuePseudoQuestion(text: string) {
  const normalized = normalizeDuplicateText(text);

  return [
    /^\/?(?:\d{1,2}\/){1,2}\d{2,4},?\s+\d{1,2}:\d{2}\s*(?:am|pm)?$/i,
    /^page\s+\d+\s+(?:of|\/)\s+\d+$/i,
    /^\d+\s+(?:of|\/)\s+\d+$/i,
    /^(?:examtopics|certification|actualtests|passnexam)\b/i,
  ].some((pattern) => pattern.test(normalized));
}

export async function persistParseFailure(input: DocumentBaseInput & { notes: string }) {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.document.findUnique({ where: { sha256: input.sha256 } });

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
