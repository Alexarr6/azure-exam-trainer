import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PrismaClient } from '@prisma/client';
import type { ParseDocumentPayload } from '@/lib/contracts';

type PersistParsedDocument = typeof import('@/lib/documents')['persistParsedDocument'];

let prisma: PrismaClient;
let persistParsedDocument: PersistParsedDocument;
let tempDir: string;

function payload(questions: ParseDocumentPayload['questions']): ParseDocumentPayload {
  return {
    parserVersion: 'test-parser',
    metrics: {
      pageCount: 1,
      questionCount: questions.length,
      lowConfidenceCount: 0,
      warnings: [],
      ocrAvailable: false,
    },
    questions,
  };
}

function question(
  overrides: Partial<ParseDocumentPayload['questions'][number]>,
): ParseDocumentPayload['questions'][number] {
  return {
    sourcePage: 1,
    sourceOrdinal: 1,
    questionText: 'Which Azure service stores blobs?',
    options: [
      { label: 'A', text: 'Azure Functions', isCorrect: false, displayOrder: 1 },
      { label: 'B', text: 'Azure Blob Storage', isCorrect: true, displayOrder: 2 },
    ],
    finalAnswer: 'B',
    explanation: 'Blob Storage stores object data.',
    references: [],
    parseConfidence: 0.95,
    confidenceReasons: [],
    needsReview: false,
    topic: null,
    ...overrides,
  };
}

beforeAll(async () => {
  tempDir = mkdtempSync(join(tmpdir(), 'azure-exam-persistence-'));
  process.env.DATABASE_URL = `file:${join(tempDir, 'test.db')}`;

  execFileSync('pnpm', ['exec', 'prisma', 'db', 'push', '--skip-generate'], {
    cwd: process.cwd(),
    env: { ...process.env },
    stdio: 'pipe',
  });

  ({ prisma } = await import('@/lib/prisma'));
  ({ persistParsedDocument } = await import('@/lib/documents'));
});

afterAll(async () => {
  await prisma?.$disconnect();
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('persistParsedDocument', () => {
  it('replaces existing questions and options when reparsing the same document sha256', async () => {
    const documentInput = {
      title: 'AZ-900 snapshot test',
      examCode: 'AZ-900',
      fileName: 'az-900.pdf',
      filePath: 'var/uploads/az-900.pdf',
      sha256: 'same-document-sha256',
    };

    const firstDocument = await persistParsedDocument({
      ...documentInput,
      payload: payload([
        {
          sourcePage: 1,
          sourceOrdinal: 1,
          questionText: 'Which Azure service stores blobs?',
          options: [
            { label: 'A', text: 'Azure Functions', isCorrect: false, displayOrder: 1 },
            { label: 'B', text: 'Azure Blob Storage', isCorrect: true, displayOrder: 2 },
          ],
          finalAnswer: 'B',
          explanation: 'Blob Storage stores object data.',
          references: ['https://learn.microsoft.com/azure/storage/blobs/'],
          parseConfidence: 0.95,
          confidenceReasons: [],
          needsReview: false,
          topic: 'Storage',
        },
        {
          sourcePage: 1,
          sourceOrdinal: 2,
          questionText: 'Obsolete contaminated question from the previous parse',
          options: [
            { label: 'A', text: 'Stale option should disappear', isCorrect: true, displayOrder: 1 },
          ],
          finalAnswer: 'A',
          explanation: null,
          references: [],
          parseConfidence: 0.4,
          confidenceReasons: [],
          needsReview: true,
          topic: null,
        },
      ]),
    });

    await persistParsedDocument({
      ...documentInput,
      title: 'AZ-900 snapshot test reparsed',
      payload: payload([
        {
          sourcePage: 1,
          sourceOrdinal: 1,
          questionText: 'Which Azure service stores blobs?',
          options: [
            { label: 'A', text: 'Azure Blob Storage', isCorrect: true, displayOrder: 1 },
            { label: 'B', text: 'Azure Queue Storage', isCorrect: false, displayOrder: 2 },
          ],
          finalAnswer: 'A',
          explanation: 'The clean reparse has different options and answer ordering.',
          references: ['https://learn.microsoft.com/azure/storage/blobs/storage-blobs-introduction'],
          parseConfidence: 0.98,
          confidenceReasons: [],
          needsReview: false,
          topic: 'Storage',
        },
      ]),
    });

    const reparsed = await prisma.document.findUniqueOrThrow({
      where: { sha256: documentInput.sha256 },
      include: {
        questions: {
          include: { options: { orderBy: { displayOrder: 'asc' } } },
          orderBy: { sourceOrdinal: 'asc' },
        },
      },
    });

    expect(reparsed.id).toBe(firstDocument.id);
    expect(reparsed.title).toBe('AZ-900 snapshot test reparsed');
    expect(reparsed.questions).toHaveLength(1);
    expect(reparsed.questions[0].questionText).toBe('Which Azure service stores blobs?');
    expect(reparsed.questions[0].finalAnswer).toBe('A');
    expect(reparsed.questions[0].options.map((option) => option.text)).toEqual([
      'Azure Blob Storage',
      'Azure Queue Storage',
    ]);

    const allPersistedOptionText = reparsed.questions.flatMap((question) =>
      question.options.map((option) => option.text),
    );
    expect(allPersistedOptionText).not.toContain('Stale option should disappear');
    expect(allPersistedOptionText).not.toContain('Azure Functions');
  });

  it('skips repeated low-value no-option questions with duplicate fingerprints', async () => {
    const documentInput = {
      title: 'AZ-104 footer duplicate test',
      examCode: 'AZ-104',
      fileName: 'az_104_sample_10p.pdf',
      filePath: 'var/uploads/az_104_sample_10p.pdf',
      sha256: 'duplicate-low-value-question-sha256',
    };

    await persistParsedDocument({
      ...documentInput,
      payload: payload([
        question({
          sourceOrdinal: 1,
          questionText: '/19/23, 8:47 AM',
          options: [],
          finalAnswer: null,
          explanation: null,
          parseConfidence: 0.2,
          needsReview: true,
        }),
        question({
          sourceOrdinal: 2,
          questionText: '/19/23, 8:47 AM',
          options: [],
          finalAnswer: null,
          explanation: null,
          parseConfidence: 0.2,
          needsReview: true,
        }),
        question({ sourceOrdinal: 3 }),
      ]),
    });

    const persisted = await prisma.document.findUniqueOrThrow({
      where: { sha256: documentInput.sha256 },
      include: { questions: { orderBy: { sourceOrdinal: 'asc' } } },
    });

    expect(persisted.detectedCount).toBe(1);
    expect(persisted.questions.map((persistedQuestion) => persistedQuestion.questionText)).toEqual([
      'Which Azure service stores blobs?',
    ]);
    expect(persisted.notes).toContain('Skipped duplicate low-value question at ordinal 1');
    expect(persisted.notes).toContain('Skipped duplicate low-value question at ordinal 2');
  });

  it('preserves non-low-value duplicate fingerprints with deterministic collision fingerprints', async () => {
    const documentInput = {
      title: 'AZ-104 fingerprint collision test',
      examCode: 'AZ-104',
      fileName: 'az-104.pdf',
      filePath: 'var/uploads/az-104.pdf',
      sha256: 'duplicate-non-low-value-question-sha256',
    };

    await persistParsedDocument({
      ...documentInput,
      payload: payload([
        question({ sourceOrdinal: 1, explanation: 'First explanation.' }),
        question({ sourceOrdinal: 2, explanation: 'Second explanation.' }),
      ]),
    });

    const persisted = await prisma.document.findUniqueOrThrow({
      where: { sha256: documentInput.sha256 },
      include: { questions: { orderBy: { sourceOrdinal: 'asc' } } },
    });

    expect(persisted.detectedCount).toBe(2);
    expect(persisted.questions).toHaveLength(2);
    expect(new Set(persisted.questions.map((persistedQuestion) => persistedQuestion.fingerprint)).size).toBe(2);
    expect(persisted.notes).toContain('Preserved fingerprint collision at ordinal 2');
  });
});
