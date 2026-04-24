import { describe, expect, it } from 'vitest';
import {
  LEGACY_PARSER_BASELINE,
  canonicalDocumentSchema,
  parseJobSchema,
} from '@/lib/contracts';

describe('parser reboot backbone contracts', () => {
  it('captures the frozen legacy parser baseline', () => {
    expect(LEGACY_PARSER_BASELINE.adapterName).toBe('legacy_pymupdf_text');
    expect(LEGACY_PARSER_BASELINE.status).toBe('baseline_only');
  });

  it('accepts a canonical document produced by a swappable extractor', () => {
    const document = canonicalDocumentSchema.parse({
      sourceName: 'sample.pdf',
      extractor: {
        name: 'legacy_pymupdf_text',
        version: '0.1.0',
        capabilities: {
          supportsOcr: false,
          supportsLayout: false,
          supportsNativeText: true,
          supportsRemoteProcessing: false,
        },
      },
      pages: [
        {
          pageNumber: 1,
          width: 612,
          height: 792,
          blocks: [
            {
              blockId: 'p1-b0',
              pageNumber: 1,
              readingOrder: 0,
              text: 'Question 1',
              role: 'question_label',
              source: {
                extractorName: 'legacy_pymupdf_text',
                extractorVersion: '0.1.0',
                rawRef: 'blocks[0]',
              },
            },
          ],
          warnings: [],
        },
      ],
    });

    expect(document.pages[0].blocks[0].role).toBe('question_label');
  });

  it('tracks parse job metadata and artifact locations', () => {
    const job = parseJobSchema.parse({
      jobId: 'job-001',
      documentSha256: 'abc123',
      status: 'canonicalized',
      extractor: {
        name: 'legacy_pymupdf_text',
        version: '0.1.0',
        capabilities: {
          supportsOcr: false,
          supportsLayout: false,
          supportsNativeText: true,
          supportsRemoteProcessing: false,
        },
      },
      warnings: [{ code: 'legacy-baseline', message: 'Legacy parser kept as baseline only' }],
      artifacts: [
        {
          kind: 'canonical_document',
          path: 'var/parser/job-001/canonical.json',
          mimeType: 'application/json',
          redaction: 'user_content',
          createdAt: '2026-04-24T12:15:00Z',
        },
      ],
      llm_normalization: {
        stage_name: 'llm_normalization',
        stage_version: '2026-04-24.v1',
        schema_version: '2026-04-24.v1',
        prompt_version: '2026-04-24.v1',
        status: 'pending',
        candidates: [
          {
            source_ordinal: 1,
            source_page: 2,
            status: 'pending',
            reason_code: 'provider-not-configured',
            reason: 'Candidate is reviewable but still salvageable by bounded LLM normalization',
          },
        ],
      },
      confidence: {
        overallConfidence: 0.91,
        completedQuestions: 12,
        needsReviewQuestions: 1,
        reasons: [
          { code: 'review-required', message: '1 question requires review', severity: 'warning', pageNumber: 2 },
        ],
      },
      decision: {
        status: 'needs_review',
        overallConfidence: 0.91,
        reasons: [
          { code: 'review-required', message: '1 question requires review', severity: 'warning', pageNumber: 2 },
        ],
      },
      startedAt: '2026-04-24T12:14:00Z',
    });

    expect(job.status).toBe('canonicalized');
    expect(job.llm_normalization?.status).toBe('pending');
    expect(job.confidence?.needsReviewQuestions).toBe(1);
    expect(job.artifacts[0].path).toContain('var/parser/job-001');
  });
});
