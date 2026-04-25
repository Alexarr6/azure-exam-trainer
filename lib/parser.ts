import { spawn } from 'node:child_process';
import path from 'node:path';
import { ZodError } from 'zod';
import { parseDocumentPayloadSchema, type ParseDocumentPayload } from '@/lib/contracts';

export class ParserExecutionError extends Error {
  constructor(
    message: string,
    readonly details: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ParserExecutionError';
  }
}

export async function runParser(filePath: string): Promise<ParseDocumentPayload> {
  const repoRoot = process.cwd();
  const parserRoot = path.join(repoRoot, 'parser');
  const entryPoint = path.join(parserRoot, 'run_cli.py');

  const { stdout, stderr } = await new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn('uv', ['run', '--directory', parserRoot, 'python', entryPoint, filePath], {
      // Important: run from repo root so `parser/bootstrap.py` can resolve the repo root correctly.
      cwd: repoRoot,
      env: { ...process.env },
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
        reject(
          new ParserExecutionError(`Parser failed (${code})`, {
            code,
            stderr: errors.trim(),
            stdoutPreview: output.slice(0, 1000),
          }),
        );
        return;
      }
      resolve({ stdout: output, stderr: errors });
    });
  });

  try {
    return parseDocumentPayloadSchema.parse(JSON.parse(stdout));
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new ParserExecutionError('Parser returned invalid JSON', {
        stderr: stderr.trim(),
        stdoutPreview: stdout.slice(0, 2000),
      });
    }

    if (error instanceof ZodError) {
      throw new ParserExecutionError('Parser returned an invalid payload', {
        stderr: stderr.trim(),
        issues: error.issues,
        stdoutPreview: stdout.slice(0, 2000),
      });
    }

    throw error;
  }
}
