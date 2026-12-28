import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, realpath } from 'node:fs/promises';
import path from 'node:path';

export const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? './var/uploads');

export async function persistUpload(content: Buffer) {
  await mkdir(uploadDir, { recursive: true, mode: 0o700 });
  const filePath = path.join(uploadDir, `${randomUUID()}.pdf`);
  await writeFile(filePath, content, { mode: 0o600, flag: 'wx' });
  return filePath;
}

export async function localSource(filePath: string) {
  const resolved = await realpath(filePath);
  if (path.dirname(resolved) !== await realpath(uploadDir) || !resolved.toLowerCase().endsWith('.pdf')) {
    throw new Error('Invalid local source');
  }
  return resolved;
}
