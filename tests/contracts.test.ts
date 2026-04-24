import { describe, expect, it } from 'vitest';
import { llmNormalizationOutputSchema, parseDocumentPayloadSchema } from '@/lib/contracts';

describe('parseDocumentPayloadSchema', () => {
  it('accepts normalized parser payloads', () => {
    const payload = parseDocumentPayloadSchema.parse({
      parserVersion: '0.1.0',
      metrics: {
        pageCount: 1,
        questionCount: 1,
        lowConfidenceCount: 1,
        warnings: [],
        ocrAvailable: false,
      },
      questions: [
        {
          sourcePage: 1,
          sourceOrdinal: 1,
          questionText: 'Which service stores blobs?',
          options: [
            { label: 'A', text: 'Blob Storage', isCorrect: true, displayOrder: 1 },
          ],
          finalAnswer: 'A',
          explanation: 'Blob Storage stores unstructured object data.',
          references: ['https://learn.microsoft.com/azure/storage/blobs/storage-blobs-introduction'],
          parseConfidence: 0.9,
          confidenceReasons: [
            { code: 'stem-present', message: 'Question stem was assembled successfully', severity: 'info' },
          ],
          needsReview: false,
          topic: 'Storage',
        },
      ],
      decision: {
        status: 'completed',
        overallConfidence: 0.9,
        reasons: [
          { code: 'all-questions-complete', message: 'All normalized questions cleared the review threshold', severity: 'info' },
        ],
      },
    });

    expect(payload.questions[0].topic).toBe('Storage');
    expect(payload.decision?.status).toBe('completed');
  });

  it('accepts reviewable questions without detected options', () => {
    const payload = parseDocumentPayloadSchema.parse({
      parserVersion: '0.1.0',
      metrics: {
        pageCount: 1,
        questionCount: 1,
        lowConfidenceCount: 1,
        warnings: ['Page 1: question 1 has no options'],
        ocrAvailable: false,
      },
      questions: [
        {
          sourcePage: 1,
          sourceOrdinal: 1,
          questionText: 'You need to identify the correct Azure service.',
          options: [],
          finalAnswer: null,
          explanation: null,
          references: [],
          parseConfidence: 0.4,
          confidenceReasons: [
            { code: 'options-missing', message: 'No answer options were detected', severity: 'error', pageNumber: 1 },
          ],
          needsReview: true,
          topic: null,
        },
      ],
    });

    expect(payload.questions[0].options).toHaveLength(0);
    expect(payload.questions[0].needsReview).toBe(true);
  });

  it('rejects unknown fields in strict llm normalization output schema', () => {
    expect(() => llmNormalizationOutputSchema.parse({
      question_text: 'Which service stores blobs?',
      options: [{ label: 'A', text: 'Azure Blob Storage' }],
      correct_answers: ['A'],
      explanation: '',
      references: [],
      review_flags: ['noise_removed'],
      extra: true,
    })).toThrow();
  });
});
