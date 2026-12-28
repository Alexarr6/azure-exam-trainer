'use server';

import { readingActivity, readingWindows } from '@/lib/reading';
import { renderPage } from '@/lib/parser';
import { prisma } from '@/lib/prisma';
import { localSource } from '@/lib/storage';

export async function sourcePage(id: string, page: number) {
  if (typeof id !== 'string' || id.length > 60 || !Number.isInteger(page) || page < 1) return null;
  try {
    const document = await prisma.document.findUnique({
      where: { id },
      select: { filePath: true, pageCount: true },
    });
    if (!document || page > (document.pageCount ?? 0)) return null;
    const file = await localSource(document.filePath);
    return await renderPage(file, page);
  } catch {
    return null;
  }
}

export async function questionExcerpts(questionId: string) {
  if (typeof questionId !== 'string' || questionId.length > 60) return null;
  try {
    const row = await prisma.question.findUnique({
      where: { id: questionId },
      select: { confidenceReasons: true, document: { select: { filePath: true, pageCount: true } } },
    });
    if (!row) return null;
    const windows = readingWindows(row.confidenceReasons);
    if (!windows.length || windows.some(w => w.page > (row.document.pageCount ?? 0))) return null;
    const file = await localSource(row.document.filePath);
    const images = [];
    for (const window of windows) {
      images.push({ page: window.page, url: await renderPage(file, window.page, window) });
    }
    return images;
  } catch {
    return null;
  }
}

export async function exerciseImage(id: string, side: 'blank' | 'solved') {
  if (typeof id !== 'string' || id.length > 60 || !['blank','solved'].includes(side)) return null;
  try {
    const row = await prisma.question.findUnique({
      where: { id }, select: { confidenceReasons: true, document: { select: { filePath: true, pageCount: true } } },
    });
    if (!row) return null;
    const rect = readingActivity(row.confidenceReasons)?.[side];
    if (!rect || rect.page > (row.document.pageCount ?? 0)) return null;
    return await renderPage(await localSource(row.document.filePath), rect.page, rect);
  } catch {
    return null;
  }
}
