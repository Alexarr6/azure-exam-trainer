'use server';

import { revalidatePath } from 'next/cache';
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
    await prisma.document.update({ where: { id }, data: { examCode: value.trim() || null } });
    revalidatePath('/', 'layout');
    return true;
  } catch {
    return false;
  }
}
