import { z } from 'zod';
import { distinctZones, zoneSchema } from '@/lib/activity';

export const windowsSchema = z.array(z.object({
  page: z.number().int().min(1).max(1500),
  top: z.number().finite().min(0),
  bottom: z.number().finite().max(2000),
}).strict().refine(area => area.bottom > area.top + 5)).min(1).max(3);

export type SourceWindow = z.infer<typeof windowsSchema>[number];

export function officialLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      url.hostname === 'learn.microsoft.com' && /^\/(?:[a-z]{2}-[a-z]{2}\/)?[\w-]+\/[\w/-]+/i.test(url.pathname);
  } catch {
    return false;
  }
}

const line = z.string().trim().min(1).max(1200);
export const correctionSchema = z.object({
  kind: z.enum(['choice', 'table', 'match', 'order', 'zones']),
  zones: z.array(zoneSchema).min(2).max(10).optional(),
  prompt: z.string().trim().min(1).max(12000),
  options: z.array(line).min(2).max(10),
  rows: z.array(line).max(24),
  choicesByRow: z.array(z.array(line).min(2).max(10)).min(1).max(24).optional(),
  context: z.string().trim().max(4200).optional(),
  keys: z.array(z.string().regex(/^[A-J]$/)).min(1).max(24),
  evidence: z.string().trim().max(2600),
  url: z.string().trim().max(800),
}).strict().superRefine((entry, context) => {
  const fail = (message: string) => context.addIssue({ code: 'custom', message });
  if (new Set(entry.options.map(value => value.normalize().replace(/\s+/g,' '))).size !== entry.options.length) {
    fail('Cada opción debe ser distinta.');
  }
  if (entry.keys.some(key => key.charCodeAt(0) - 65 >= entry.options.length)) {
    fail('La solución hace referencia a una opción que falta.');
  }
  if (entry.choicesByRow) {
    const groups = entry.choicesByRow;
    if (entry.kind !== 'table' || entry.rows.length !== groups.length ||
        Math.max(...groups.map(group=>group.length)) !== entry.options.length) {
      fail('Cada lista necesita sus propias opciones.');
    }
    if (groups.some(group => new Set(group.map(value=>value.normalize().replace(/\s+/g,' '))).size !== group.length)) {
      fail('Evita las opciones repetidas dentro de la misma lista.');
    }
    if (groups.some((group,i) => !entry.keys[i] || entry.keys[i].charCodeAt(0)-65 >= group.length)) {
      fail('Comprueba que cada solución esté en su lista.');
    }
    if (entry.context) {
      const fields = [...entry.context.matchAll(/\[\[(\d+)\]\]/g)].map(match=>Number(match[1]));
      if (fields.length !== groups.length || groups.some((_,i)=>!fields.includes(i+1))) {
        fail('El texto debe tener un hueco numerado por cada lista.');
      }
    }
  } else if (entry.context) fail('El texto con huecos solo se usa con listas.');
  const selection = entry.kind === 'choice' || entry.kind === 'zones';
  if (entry.kind === 'zones') {
    if (!entry.zones || entry.zones.length !== entry.options.length || !distinctZones(entry.zones)) {
      fail('Marca entre dos y diez zonas separadas en la imagen.');
    }
  } else if (entry.zones) fail('Las zonas solo se usan con una imagen.');
  if ((selection || entry.kind === 'order') && new Set(entry.keys).size !== entry.keys.length) {
    fail('La solución contiene letras repetidas.');
  }
  if (selection && entry.rows.length) fail('No se necesitan filas para un test.');
  if (!selection && (entry.rows.length < (entry.choicesByRow ? 1 : 2) || entry.rows.length !== entry.keys.length)) {
    fail('Indica una solución para cada fila.');
  }
  if (entry.kind === 'order' && entry.rows.length !== entry.options.length) fail('Ordena todas las opciones.');
  if (entry.url && (!officialLink(entry.url) || entry.evidence.length < 10)) {
    fail('Para documentar la revisión, añade un artículo de Microsoft Learn y justifica la respuesta.');
  }
});

export type Correction = z.infer<typeof correctionSchema>;

export function sourceWindows(reasons: unknown): SourceWindow[] {
  if (!Array.isArray(reasons)) return [];
  const result = windowsSchema.safeParse(reasons.find(r => r?.code === 'source-windows')?.windows);
  return result.success ? result.data : [];
}

export function savedCorrection(reasons: unknown) {
  if (!Array.isArray(reasons)) return;
  return correctionSchema.safeParse(reasons.find(r => r?.code === 'manual-correction')?.correction).data;
}

export function optionLabel(i: number) {
  return String.fromCharCode(65 + i);
}
