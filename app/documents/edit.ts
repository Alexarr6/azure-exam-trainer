'use server';

import { inLibrary, setArchived } from '@/lib/archive';
import { revalidatePath } from 'next/cache';
import { beginImport, endImport } from '@/lib/import-lock';
import { updateReading } from '@/lib/reading';
import { recordCorrection } from '@/lib/corrections';
import { prisma } from '@/lib/prisma';

export async function saveReview(id: string, version: string, draft: unknown) {
  try {
    if (!await recordCorrection(id, version, draft)) return false;
    revalidatePath('/', 'layout');
    return true;
  } catch {
    return false;
  }
}

export async function changeGroup(id: string, value: string) {
  if (typeof id !== 'string' || id.length > 60 || typeof value !== 'string' ||
      value.length > 50 || /[\u0000-\u001f]/.test(value)) return false;
  try {
    await prisma.document.update({ where: { id, ...inLibrary }, data: { examCode: value.trim() || null } });
    revalidatePath('/', 'layout');
    return true;
  } catch {
    return false;
  }
}

export async function archiveDocument(id: string, stamp: string, archive: boolean) {
  if (!beginImport()) return 'busy';
  try {
    if (!await setArchived(id, stamp, archive)) return 'stale';
    revalidatePath('/', 'layout');
    return 'ok';
  } catch {
    return 'error';
  } finally {
    endImport();
  }
}

export async function refreshReading(id: string, stamp: string) {
  if (typeof id !== 'string' || id.length > 60) return 'error';
  if (!beginImport()) return 'busy';
  try {
    if (typeof stamp !== 'string' || !await updateReading(id, stamp)) return 'changed';
    revalidatePath('/', 'layout');
    return 'ok';
  } catch {
    return 'error';
  } finally {
    endImport();
  }
}
