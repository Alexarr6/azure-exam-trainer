import { spawn } from 'node:child_process';
import path from 'node:path';
import { parseDocumentPayloadSchema, type ParseDocumentPayload } from '@/lib/contracts';

export async function runParser(filePath: string): Promise<ParseDocumentPayload> {
  const parserRoot = path.join(process.cwd(), 'parser');
  const entryPoint = path.join(parserRoot, 'bases/cli/src/parser_cli/main.py');
  const args = ['run', '--directory', parserRoot, 'python', entryPoint, filePath];

  const stdout = await new Promise<string>((resolve, reject) => {
    const pythonPath = [
      path.join(parserRoot, 'bases/cli/src'),
      path.join(parserRoot, 'components/contracts/src'),
      path.join(parserRoot, 'components/extractor/src'),
      path.join(parserRoot, 'components/normalizer/src'),
    ].join(':');

    const child = spawn('uv', args, {
      cwd: parserRoot,
      env: { ...process.env, PYTHONPATH: pythonPath },
    });

    let output = '';
    let errors = '';

    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      errors += chunk.toString();
    });

    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Parser failed (${code}): ${errors.trim()}`));
        return;
      }
      resolve(output);
    });
  });

  return parseDocumentPayloadSchema.parse(JSON.parse(stdout));
}
