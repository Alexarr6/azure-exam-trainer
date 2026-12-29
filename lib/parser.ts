import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { parseDocumentPayloadSchema, type ParseDocumentPayload } from '@/lib/contracts';

const execute = promisify(execFile);

type Crop = { top: number; bottom: number; left?: number; right?: number };

async function invoke(filePath: string, page?: number, crop?: Crop, nativeInput?: string) {
  const python = process.env.PARSER_PYTHON || 'parser/.venv/bin/python';
  const argv = ['-B', '-s', 'parser/study.py', path.resolve(filePath)];
  if (nativeInput) argv.push('--native');
  if (page) argv.push(String(page));
  if (crop) argv.push(String(crop.top), String(crop.bottom));
  if (crop?.left !== undefined && crop.right !== undefined) argv.push(String(crop.left), String(crop.right));
  const processResult = execute(python, argv, {
    cwd: process.cwd(),
    encoding: 'buffer',
    timeout: page || nativeInput ? 20_000 : 300_000,
    killSignal: 'SIGKILL',
    maxBuffer: (nativeInput ? 1 : page ? 5 : 48) * 1024 * 1024,
    env: {
      NODE_ENV: process.env.NODE_ENV,
      PATH: process.env.PATH,
      PYTHONUTF8: '1',
      TESSDATA_PREFIX: process.env.TESSDATA_PREFIX,
      OMP_THREAD_LIMIT: '1',
    },
  });
  if (nativeInput) {
    const input = processResult.child.stdin;
    input?.on('error', () => processResult.child.kill('SIGKILL'));
    input?.end(nativeInput);
  }
  return (await processResult).stdout;
}

export async function runParser(filePath: string): Promise<ParseDocumentPayload> {
  const output = await invoke(filePath);
  return parseDocumentPayloadSchema.parse(JSON.parse(output.toString('utf8')));
}

export async function renderPage(filePath: string, page: number, crop?: Crop) {
  return invoke(filePath, page, crop);
}

export async function nativeData(filePath: string, source: object): Promise<unknown> {
  const request = JSON.stringify(source);
  if (Buffer.byteLength(request) > 131072) throw new Error('Invalid exercise size');
  const output = await invoke(filePath, undefined, undefined, request);
  return JSON.parse(output.toString('utf8'));
}
