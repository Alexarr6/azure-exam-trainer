import { isArchived } from '@/lib/archive';
import { unlink } from 'node:fs/promises';
import { NextResponse } from 'next/server';
import { getDocument, persistParsedDocument } from '@/lib/documents';
import { sha256 } from '@/lib/hash';
import { beginImport, endImport } from '@/lib/import-lock';
import { runParser } from '@/lib/parser';
import { prisma } from '@/lib/prisma';
import { persistUpload } from '@/lib/storage';
import { fileProblem, UPLOAD_LIMIT, validSignature } from '@/lib/uploads';

function problem(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

async function result(document: { id: string; title: string; detectedCount: number; lowConfidenceCount: number }, warnings: string[] = []) {
  return NextResponse.json({
    documentId: document.id,
    title: document.title,
    warnings,
    questionCount: document.detectedCount,
    lowConfidenceCount: (await getDocument(document.id))?.lowConfidenceCount ?? document.lowConfidenceCount,
  });
}

export async function POST(request: Request) {
  const length = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(length) || length < 1) return problem('Falta el tamaño del archivo.', 411);
  if (length > UPLOAD_LIMIT) return problem('El PDF supera los 64 MB.', 413);
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data')) {
    return problem('Selecciona un documento PDF.');
  }
  if (request.headers.get('sec-fetch-site') === 'cross-site') return problem('Origen no válido.', 403);
  if (!beginImport()) return problem('Hay otra importación en curso. Inténtalo en un momento.', 409);

  let pending: string | null = null;
  try {
    const body = await request.formData().catch(() => null);
    const file = body?.get('file');
    if (!body || !(file instanceof File) || body.getAll('file').length !== 1) {
      return problem('Selecciona un único PDF.');
    }
    const error = fileProblem(file);
    if (error) return problem(error);
    const examCode = String(body.get('examCode') ?? '').trim() || null;
    const title = String(body.get('title') ?? examCode ?? '').trim();
    if (title.length > 50 || (examCode && examCode.length > 50)) return problem('El grupo y el nombre admiten hasta 50 caracteres.');
    if (/[\u0000-\u001f]/.test(title + (examCode ?? ''))) return problem('Revisa el nombre y el grupo.');
    const bytes = Buffer.from(await file.arrayBuffer());
    if (!validSignature(bytes)) return problem('El contenido del archivo no parece un PDF.');
    const hash = sha256(bytes);
    const existing = await prisma.document.findUnique({ where: { sha256: hash } });
    if (existing && isArchived(existing.notes)) {
      return problem('Este PDF está en la papelera. Restáuralo en Mi biblioteca y elige «Reindexar» para volver a leerlo.', 409);
    }
    if (existing && existing.status !== 'parse_failed' && existing.detectedCount > 0) {
      const warnings = existing.notes?.split('\n')
        .filter(line => /^Pages (?:read with OCR|without readable text): \d+$/.test(line));
      return await result(existing, warnings);
    }

    const filePath = await persistUpload(bytes);
    pending = filePath;
    const payload = await runParser(filePath).catch(() => null);
    if (!payload) {
      return problem('No se pudo leer el PDF. Comprueba que se abre sin contraseña y prueba con menos páginas.', 422);
    }
    if (!payload.questions.length) {
      return problem('No encontramos preguntas. Prueba con enunciados numerados y opciones legibles o con un escaneo más claro.', 422);
    }
    const document = await persistParsedDocument({
      title: title || file.name.replace(/\.pdf$/i, '').slice(0, 180) || 'Documento',
      examCode,
      fileName: file.name.slice(0, 240),
      filePath,
      sha256: hash,
      onlyEmpty: true,
      payload,
    });
    pending = null;
    return await result(document, payload.metrics.warnings);
  } catch {
    return problem('No se pudo guardar el documento. Vuelve a intentarlo.', 500);
  } finally {
    if (pending) await unlink(pending).catch(() => undefined);
    endImport();
  }
}
