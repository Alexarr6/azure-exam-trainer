import { z } from 'zod';

export const extractorCapabilitiesSchema = z.object({
  supportsOcr: z.boolean().default(false),
  supportsLayout: z.boolean().default(false),
  supportsNativeText: z.boolean().default(true),
  supportsRemoteProcessing: z.boolean().default(false),
});

export const artifactKindSchema = z.enum([
  'extractor_raw',
  'canonical_document',
  'normalized_questions',
  'llm_request',
  'llm_response',
  'llm_failure',
  'debug_bundle',
]);

export const artifactRedactionSchema = z.enum(['none', 'sensitive_source', 'user_content']);

export const artifactMetadataSchema = z.object({
  kind: artifactKindSchema,
  path: z.string().min(1),
  mimeType: z.string().min(1),
  redaction: artifactRedactionSchema.default('none'),
  createdAt: z.string().datetime(),
  description: z.string().min(1).optional(),
});

export const llmNormalizationCandidateSchema = z.object({
  source_ordinal: z.number().int().positive(),
  source_page: z.number().int().positive().nullable().optional(),
  status: z.enum(['skipped', 'pending', 'failed', 'completed']),
  reason_code: z.string().min(1),
  reason: z.string().min(1),
});

export const llmNormalizationStageSchema = z.object({
  stage_name: z.literal('llm_normalization').default('llm_normalization'),
  stage_version: z.string().min(1),
  schema_version: z.string().min(1),
  prompt_version: z.string().min(1),
  provider: z.string().min(1).nullable().optional(),
  status: z.enum(['skipped', 'pending', 'failed', 'completed']),
  candidates: z.array(llmNormalizationCandidateSchema).default([]),
  artifacts: z.array(artifactMetadataSchema).default([]),
});

export const extractorDescriptorSchema = z.object({
  name: z.string().min(1),
  version: z.string().min(1),
  capabilities: extractorCapabilitiesSchema,
});

export const canonicalTextSpanSchema = z.object({
  offsetStart: z.number().int().nonnegative(),
  offsetEnd: z.number().int().nonnegative(),
});

export const canonicalBoundingBoxSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
  unit: z.enum(['pt']).default('pt'),
});

export const canonicalRoleSchema = z.enum([
  'body',
  'header',
  'footer',
  'question_label',
  'question_stem',
  'option',
  'answer',
  'explanation',
  'reference',
  'unknown',
]);

export const canonicalBlockSchema = z.object({
  blockId: z.string().min(1),
  pageNumber: z.number().int().positive(),
  readingOrder: z.number().int().nonnegative(),
  text: z.string(),
  role: canonicalRoleSchema.default('unknown'),
  bbox: canonicalBoundingBoxSchema.nullable().optional(),
  spans: z.array(canonicalTextSpanSchema).default([]),
  source: z.object({
    extractorName: z.string().min(1),
    extractorVersion: z.string().min(1),
    rawRef: z.string().min(1).optional(),
  }),
});

export const canonicalPageSchema = z.object({
  pageNumber: z.number().int().positive(),
  width: z.number().positive().nullable().optional(),
  height: z.number().positive().nullable().optional(),
  blocks: z.array(canonicalBlockSchema).default([]),
  warnings: z.array(z.string()).default([]),
});

export const canonicalDocumentSchema = z.object({
  documentId: z.string().min(1).optional(),
  sourceName: z.string().min(1),
  extractor: extractorDescriptorSchema,
  pages: z.array(canonicalPageSchema),
});

export const parseWarningSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  pageNumber: z.number().int().positive().optional(),
});

export const confidenceReasonSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  severity: z.enum(['info', 'warning', 'error']).default('info'),
  pageNumber: z.number().int().positive().optional(),
});

export const parseJobStatusSchema = z.enum([
  'queued',
  'extracting',
  'canonicalized',
  'normalizing',
  'completed',
  'needs_review',
  'failed',
]);

export const parseJobSchema = z.object({
  jobId: z.string().min(1),
  documentSha256: z.string().min(1),
  status: parseJobStatusSchema,
  extractor: extractorDescriptorSchema,
  warnings: z.array(parseWarningSchema).default([]),
  artifacts: z.array(artifactMetadataSchema).default([]),
  llm_normalization: llmNormalizationStageSchema.optional(),
  confidence: z.object({
    overallConfidence: z.number().min(0).max(1),
    completedQuestions: z.number().int().nonnegative(),
    needsReviewQuestions: z.number().int().nonnegative(),
    reasons: z.array(confidenceReasonSchema).default([]),
  }).optional(),
  decision: z.object({
    status: z.enum(['completed', 'needs_review', 'failed']),
    overallConfidence: z.number().min(0).max(1),
    reasons: z.array(confidenceReasonSchema).default([]),
  }).optional(),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
});

export type ExtractorDescriptor = z.infer<typeof extractorDescriptorSchema>;
export type CanonicalDocument = z.infer<typeof canonicalDocumentSchema>;
export type ParseArtifactMetadata = z.infer<typeof artifactMetadataSchema>;
export type ParseJob = z.infer<typeof parseJobSchema>;

export interface ExtractorAdapter {
  readonly descriptor: ExtractorDescriptor;
  extract(input: { filePath: string; documentSha256?: string }): Promise<{
    canonicalDocument: CanonicalDocument;
    artifacts: ParseArtifactMetadata[];
    warnings: z.infer<typeof parseWarningSchema>[];
  }>;
}

export const LEGACY_PARSER_BASELINE = {
  adapterName: 'legacy_pymupdf_text',
  status: 'baseline_only',
  limitations: [
    'Flattens page layout into page-level text too early.',
    'Depends on regex heuristics as the main parsing strategy.',
    'Does not provide robust multi-page assembly or page chrome suppression.',
    'Remains only as a diagnostic and regression baseline for the reboot.',
  ],
} as const;
