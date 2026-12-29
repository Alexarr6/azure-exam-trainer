import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

const prefix = '[trainer:archived:v1]\n';

export const inLibrary = {
  OR: [{ notes: null }, { NOT: { notes: { startsWith: prefix } } }],
} satisfies Prisma.DocumentWhereInput;

export const activeQuestion = {
  reviewStatus: { not: 'retired' }, document: inLibrary,
} satisfies Prisma.QuestionWhereInput;

export function isArchived(notes: string | null) {
  return notes?.startsWith(prefix) ?? false;
}

export async function setArchived(id: string, stamp: string, archive: boolean) {
  if (typeof id !== 'string' || !id || id.length > 60 || typeof stamp !== 'string' || typeof archive !== 'boolean') return false;
  const row = await prisma.document.findUnique({where:{id}, select:{notes:true,updatedAt:true}});
  if (!row || row.updatedAt.toISOString() !== stamp || isArchived(row.notes) === archive) return false;
  const notes = archive ? prefix + (row.notes ?? '') : row.notes?.slice(prefix.length) || null;
  const changed = await prisma.document.updateMany({
    where: { id, updatedAt: row.updatedAt },
    data: { notes, updatedAt: new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1)) },
  });
  return changed.count === 1;
}
