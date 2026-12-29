import { activeQuestion, inLibrary } from '@/lib/archive';
import type { PreviewPart } from '@/lib/preview';
import { readingActivity, readingWindows } from '@/lib/reading';
import { renderPage } from '@/lib/parser';
import { prisma } from '@/lib/prisma';
import { localSource } from '@/lib/storage';

export async function readPreview(id: string, part: PreviewPart) {
  if (part.kind === 'page') {
    const document = await prisma.document.findUnique({
      where: { id, ...inLibrary }, select: { filePath: true, pageCount: true },
    });
    if (!document || part.index > (document.pageCount ?? 0)) return null;
    return renderPage(await localSource(document.filePath), part.index);
  }

  const row = await prisma.question.findUnique({
    where: { id, ...activeQuestion },
    select: { confidenceReasons: true, document: { select: { filePath: true, pageCount: true } } },
  });
  if (!row) return null;
  const rect = part.kind === 'excerpt'
    ? readingWindows(row.confidenceReasons)[part.index - 1]
    : readingActivity(row.confidenceReasons)?.[part.kind];
  if (!rect || rect.page > (row.document.pageCount ?? 0)) return null;
  return renderPage(await localSource(row.document.filePath), rect.page, rect);
}
