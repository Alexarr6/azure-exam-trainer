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
});
