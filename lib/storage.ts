import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const uploadDir = process.env.UPLOAD_DIR ?? './var/uploads';

export async function ensureUploadDir() {
  await mkdir(uploadDir, { recursive: true });
  return uploadDir;
}

export async function persistUpload(fileName: string, content: Buffer) {
  const dir = await ensureUploadDir();
  const safeName = `${Date.now()}-${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
  const filePath = path.join(dir, safeName);
  await writeFile(filePath, content);
  return filePath;
}
