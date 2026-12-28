import { z } from 'zod';
import { activitySchema } from '@/lib/activity';
import { windowsSchema } from '@/lib/review';

import { llmNormalizationStageSchema } from '@/lib/parser-backbone';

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

export const llmNormalizedOptionSchema = z.object({
  label: z.string().min(1),
  text: z.string(),
}).strict();

export const llmNormalizationOutputSchema = z.object({
  question_text: z.string(),
  options: z.array(llmNormalizedOptionSchema).default([]),
  correct_answers: z.array(z.string().min(1)).default([]),
  explanation: z.string().default(''),
  references: z.array(z.string()).default([]),
  review_flags: z.array(z.enum([
    'noise_removed',
    'answer_inferred_from_block',
    'references_ambiguous',
    'explanation_ambiguous',
    'multiple_questions_suspected',
    'options_incomplete',
    'needs_human_review',
  ])).default([]),
}).strict();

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
  regions: windowsSchema.optional(),
  activity: activitySchema.optional(),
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
  llmNormalization: llmNormalizationStageSchema.optional(),
  decision: z.object({
    status: z.enum(['completed', 'needs_review', 'failed']),
    overallConfidence: z.number().min(0).max(1),
    reasons: z.array(confidenceReasonSchema).default([]),
  }).optional(),
});

export type NormalizedQuestion = z.infer<typeof normalizedQuestionSchema>;
export type ParseDocumentPayload = z.infer<typeof parseDocumentPayloadSchema>;
export type LlmNormalizationOutput = z.infer<typeof llmNormalizationOutputSchema>;

export {
  LEGACY_PARSER_BASELINE,
  artifactMetadataSchema,
  llmNormalizationStageSchema,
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
