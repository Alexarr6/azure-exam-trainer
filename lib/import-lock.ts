const runtime = globalThis as typeof globalThis & { readingDocument?: boolean };

export function beginImport() {
  if (runtime.readingDocument) return false;
  runtime.readingDocument = true;
  return true;
}

export function endImport() {
  runtime.readingDocument = false;
}
