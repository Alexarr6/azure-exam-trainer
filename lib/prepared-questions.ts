import type { Prisma } from '@prisma/client';
import type { NormalizedQuestion } from '@/lib/contracts';
import { fingerprintQuestion } from '@/lib/hash';

export function questionData(documentId: string, {question, fingerprint}: PreparedQuestion) {
  return {
    documentId,
    sourcePage: question.sourcePage ?? null,
    sourceOrdinal: question.sourceOrdinal,
    questionText: question.questionText,
    explanation: question.explanation ?? null,
    finalAnswer: question.finalAnswer ?? null,
    referencesRaw: question.references.join('\n') || null,
    references: question.references as Prisma.InputJsonValue,
    confidenceReasons: [
      ...question.confidenceReasons,
      ...(question.activity ? [{ code: 'graphic-exercise', severity: 'info', activity: question.activity }] : []),
      ...(question.regions ? [{ code: 'source-windows', severity: 'info', windows: question.regions }] : []),
    ] as Prisma.InputJsonValue,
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
  } satisfies Prisma.QuestionUncheckedCreateInput;
}

type PreparedQuestion = {
  question: NormalizedQuestion;
  fingerprint: string;
};

export function prepareQuestionsForPersistence(questions: NormalizedQuestion[]): {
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
