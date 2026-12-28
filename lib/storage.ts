import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const uploadDir = path.resolve(process.env.UPLOAD_DIR ?? './var/uploads');

export async function persistUpload(content: Buffer) {
  await mkdir(uploadDir, { recursive: true, mode: 0o700 });
  const filePath = path.join(uploadDir, `${randomUUID()}.pdf`);
  await writeFile(filePath, content, { mode: 0o600, flag: 'wx' });
  return filePath;
}
