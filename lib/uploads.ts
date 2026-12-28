export const MAX_PDF_MIB = 64;
export const MAX_PDF_BYTES = MAX_PDF_MIB * 1024 * 1024;
export const UPLOAD_LIMIT = MAX_PDF_BYTES + 128 * 1024;

export function fileProblem(file: Pick<File, 'name' | 'type' | 'size'>) {
  if (file.size === 0) return 'El archivo está vacío. Elige otro PDF.';
  if (file.size > MAX_PDF_BYTES) return 'El PDF supera los 64 MB. Divídelo en varias partes.';
  if (!file.name.toLowerCase().endsWith('.pdf') ||
      (file.type && !['application/pdf', 'application/octet-stream'].includes(file.type))) {
    return 'Elige un archivo en formato PDF.';
  }
  return null;
}

export function validSignature(data: Uint8Array) {
  return String.fromCharCode(...data.slice(0, 5)) === '%PDF-';
}
