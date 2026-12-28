'use server';

import path from 'node:path';
import { realpath } from 'node:fs/promises';
import { renderPage } from '@/lib/parser';
import { prisma } from '@/lib/prisma';
import { uploadDir } from '@/lib/storage';

export async function sourcePage(id: string, page: number) {
  if (typeof id !== 'string' || id.length > 60 || !Number.isInteger(page) || page < 1) return null;
  try {
    const document = await prisma.document.findUnique({
      where: { id },
      select: { filePath: true, pageCount: true },
    });
    if (!document || page > (document.pageCount ?? 0)) return null;
    const file = await realpath(document.filePath);
    if (path.dirname(file) !== await realpath(uploadDir) || !file.toLowerCase().endsWith('.pdf')) return null;
    return await renderPage(file, page);
  } catch {
    return null;
  }
}
