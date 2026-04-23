import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export async function writeDebugJson(name: string, payload: unknown) {
  const dir = path.join(process.cwd(), 'var', 'debug');
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filePath = path.join(dir, `${stamp}-${name}.json`);
  await writeFile(filePath, JSON.stringify(payload, null, 2), 'utf8');
  return filePath;
}
