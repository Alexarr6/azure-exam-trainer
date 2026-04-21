import path from 'node:path';
import { NextResponse } from 'next/server';
import { persistParsedDocument } from '@/lib/documents';
import { sha256 } from '@/lib/hash';
import { runParser } from '@/lib/parser';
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
  const payload = await runParser(path.resolve(savedPath));

  const document = await persistParsedDocument({
    title: examCode || file.name.replace(/\.pdf$/i, ''),
    examCode,
    fileName: file.name,
    filePath: savedPath,
    sha256: hash,
    payload,
  });

  return NextResponse.json({ documentId: document.id, title: document.title });
}
