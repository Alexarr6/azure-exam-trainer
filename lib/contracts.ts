import { z } from 'zod';

export const normalizedOptionSchema = z.object({
  label: z.string(),
  text: z.string(),
  isCorrect: z.boolean().default(false),
  displayOrder: z.number().int().nonnegative(),
});

export const confidenceReasonSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  severity: z.enum(['info', 'warning', 'error']).default('info'),
  pageNumber: z.number().int().positive().optional(),
});

export const normalizedQuestionSchema = z.object({
  sourcePage: z.number().int().positive().nullable().optional(),
  sourceOrdinal: z.number().int().positive(),
  questionText: z.string().min(1),
  options: z.array(normalizedOptionSchema).default([]),
  finalAnswer: z.string().nullable().optional(),
  explanation: z.string().nullable().optional(),
  references: z.array(z.string()).default([]),
  parseConfidence: z.number().min(0).max(1),
  confidenceReasons: z.array(confidenceReasonSchema).default([]),
  needsReview: z.boolean().default(true),
  topic: z.string().nullable().optional(),
});

export const parseMetricsSchema = z.object({
  pageCount: z.number().int().nonnegative(),
  questionCount: z.number().int().nonnegative(),
  lowConfidenceCount: z.number().int().nonnegative(),
  warnings: z.array(z.string()).default([]),
  ocrAvailable: z.boolean().default(false),
});

export const parseDocumentPayloadSchema = z.object({
  parserVersion: z.string(),
  metrics: parseMetricsSchema,
  questions: z.array(normalizedQuestionSchema),
  decision: z.object({
    status: z.enum(['completed', 'needs_review', 'failed']),
    overallConfidence: z.number().min(0).max(1),
    reasons: z.array(confidenceReasonSchema).default([]),
  }).optional(),
});

export type NormalizedQuestion = z.infer<typeof normalizedQuestionSchema>;
export type ParseDocumentPayload = z.infer<typeof parseDocumentPayloadSchema>;

export {
  LEGACY_PARSER_BASELINE,
  artifactMetadataSchema,
  canonicalBlockSchema,
  canonicalDocumentSchema,
  canonicalPageSchema,
  extractorDescriptorSchema,
  parseJobSchema,
  parseJobStatusSchema,
  type CanonicalDocument,
  type ExtractorAdapter,
  type ExtractorDescriptor,
  type ParseArtifactMetadata,
  type ParseJob,
} from '@/lib/parser-backbone';
