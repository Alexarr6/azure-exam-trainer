import { activeQuestion } from '@/lib/archive';
import type { Prisma } from '@prisma/client';
import { correctionSchema, savedCorrection } from '@/lib/review';
import { readingActivity } from '@/lib/reading';
import { getDocument } from '@/lib/documents';
import { prisma } from '@/lib/prisma';

export async function recordCorrection(id: string, version: string, draft: unknown) {
  if (typeof id !== 'string' || id.length > 60 || typeof version !== 'string') return false;
  const parsed = correctionSchema.safeParse(draft);
  if (draft !== null && !parsed.success) return false;
  const row = await prisma.question.findUnique({
    where: { id, ...activeQuestion }, select: { documentId: true, updatedAt: true, confidenceReasons: true },
  });
  if (!row || row.updatedAt.toISOString() !== version) return false;
  if (parsed.success && parsed.data.kind === 'zones' && !readingActivity(row.confidenceReasons)) return false;
  if (draft === null && !savedCorrection(row.confidenceReasons)) return false;
  if (parsed.success && !parsed.data.url) {
    const source = (await getDocument(row.documentId))?.questions.find(question => question.id === id);
    if (!source || source.flags.some(flag => flag === 'library-conflict' || flag === 'superseded')) return false;
  }
  const reasons = Array.isArray(row.confidenceReasons) ? row.confidenceReasons : [];
  const keep = reasons.filter(r => !(r && typeof r === 'object' && 'code' in r && r.code === 'manual-correction'));
  const overlay = parsed.success ? [{ code: 'manual-correction', severity: 'info', correction: parsed.data }] : [];
  const changed = await prisma.question.updateMany({
    where: { id, ...activeQuestion, updatedAt: row.updatedAt },
    data: {
      updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)),
      manuallyEdited: parsed.success,
      confidenceReasons: [...keep, ...overlay] as Prisma.InputJsonValue,
    },
  });
  return changed.count === 1;
}
