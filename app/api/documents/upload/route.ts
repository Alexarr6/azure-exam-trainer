import path from 'node:path';
import { NextResponse } from 'next/server';
import { persistParseFailure, persistParsedDocument } from '@/lib/documents';
import { writeDebugJson } from '@/lib/debug';
import { sha256 } from '@/lib/hash';
import { ParserExecutionError, runParser } from '@/lib/parser';
import { persistUpload } from '@/lib/storage';

export async function POST(request: Request) {
  const formData = await request.formData();
  const examCode = formData.get('examCode')?.toString() ?? null;
  const file = formData.get('file');

  if (!(file instanceof File)) {
    return new NextResponse('Missing PDF file', { status: 400 });
  }

  if (file.type !== 'application/pdf') {
    return new NextResponse('Only PDF files are supported', { status: 400 });
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const hash = sha256(bytes);
  const savedPath = await persistUpload(file.name, bytes);

  const title = examCode || file.name.replace(/\.pdf$/i, '');
  const debugBaseName = file.name.replace(/[^a-z0-9_.-]/gi, '_');

  try {
    const payload = await runParser(path.resolve(savedPath));
    const debugPath = await writeDebugJson(`${debugBaseName}-parse`, payload);

    const document = await persistParsedDocument({
      title,
      examCode,
      fileName: file.name,
      filePath: savedPath,
      sha256: hash,
      payload,
    });

    return NextResponse.json({
      documentId: document.id,
      title: document.title,
      warnings: payload.metrics.warnings,
      questionCount: payload.metrics.questionCount,
      lowConfidenceCount: payload.metrics.lowConfidenceCount,
      debugPath,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown parser error';
    const details = error instanceof ParserExecutionError ? error.details : undefined;
    const debugPath = await writeDebugJson(`${debugBaseName}-error`, {
      fileName: file.name,
      savedPath,
      error: message,
      details,
    });
    const failedDocument = await persistParseFailure({
      title,
      examCode,
      fileName: file.name,
      filePath: savedPath,
      sha256: hash,
      notes: [message, debugPath].filter(Boolean).join('\nDebug: '),
    });
    return NextResponse.json(
      {
        error: message,
        documentId: failedDocument.id,
        debugPath,
        details,
      },
      { status: 422 },
    );
  }
}
