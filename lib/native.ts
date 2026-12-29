import { z } from 'zod';
import { destinationName, optionCount, optionName } from '@/lib/activity';
import { activeGraphic, type StudyQuestion } from '@/lib/study';

const text = z.string().max(1200);
const formSchema = z.object({
  kind: z.enum(['grid','menu','sequence','match','subset','words']),
  rows: z.array(text).min(1).max(80),
  choices: z.array(z.array(text).min(2).max(10)).max(24),
  context: z.string().max(4200).optional(),
}).strict().refine(({kind,rows,choices}) => {
  if (kind === 'words') return !choices.length && rows.every(r => !!r.trim());
  if (rows.length > 24 || choices.length !== (kind === 'menu' ? rows.length : 1)) return false;
  return (kind !== 'sequence' && kind !== 'subset') || rows.length <= choices[0].length;
});

const tableSchema = z.array(z.array(text.min(1)).min(2).max(10)).min(2).max(35)
  .refine(rows => rows.every(r => r.length === rows[0].length));

export const nativeSchema = z.object({
  form: formSchema.optional(),
  formPage: z.number().int().min(1).max(1500).optional(),
  referencePages: z.array(z.number().int().min(1).max(1500)).max(4).optional(),
  tables: z.array(tableSchema).max(6),
  remaining: z.array(z.number().int().min(1).max(3)).max(3),
}).strict();

export type NativeData = z.infer<typeof nativeSchema>;
export type NativeForm = z.infer<typeof formSchema>;
export type Exercise = NativeForm & { ids: string[]; incomplete: boolean; rehearsal: boolean };

export function promptForDisplay(question: StudyQuestion, data?: NativeData | null) {
  if (!data || question.revision) return question.questionText;
  const groups = data.tables.map(table => table.flat());
  if (data.form?.kind === 'grid') groups.push([...data.form.choices[0], ...data.form.rows]);
  let prompt = question.questionText;
  for (const cells of groups) {
    if (cells.length < 4 || cells.some(cell=>!cell.trim())) continue;
    const phrase = cells.join(' ').trim().replace(/\s+/g,' ');
    const flat = prompt.trim().replace(/\s+/g,' ');
    const start = (' '+flat+' ').indexOf(' '+phrase+' ');
    if (start < 0 || flat.indexOf(phrase,start+1) >= 0) continue;
    const shortened = (flat.slice(0,start)+flat.slice(start+phrase.length)).replace(/\s+/g,' ').trim();
    if (shortened.length >= 12) prompt=shortened;
  }
  return prompt;
}

function idList(question: StudyQuestion, count: number) {
  return Array.from({length:count}, (_,i) => question.options[i]?.id ?? 'try-' + i);
}

export function nativeExercise(q: StudyQuestion, form?: NativeForm): Exercise | undefined {
  const edit = q.revision;
  if (edit) {
    if (!edit.rows.length) return;
    return {
      kind: edit.kind === 'order' ? 'sequence' : edit.kind === 'table' ? 'grid' : 'match',
      rows: edit.rows, choices:[edit.options], ids:idList(q,edit.options.length),
      incomplete: false, rehearsal: false,
    };
  }
  const graphic = activeGraphic(q);
  if (!graphic) {
    if (!form || q.options.length || !q.needsReview) return;
    const type = form.kind === 'menu' ? 'Lista' : form.kind === 'sequence' ? 'Paso' :
      form.kind === 'grid' ? 'Fila' : form.kind === 'subset' ? 'Selección' : 'Destino';
    const rows = form.rows.map((r,i) => r.trim() || type+' '+(i+1));
    const choices = form.choices.map(group => group.map((s,i) => s.trim() || 'Opción '+(i+1)));
    const incomplete = form.choices.some(group => group.some(s=>!s.trim()) || new Set(group).size !== group.length) ||
      (form.kind === 'grid' && form.rows.some(s=>!s.trim()));
    return { ...form, rows, choices, ids:idList(q,Math.max(0,...choices.map(g=>g.length))), incomplete, rehearsal:true };
  }
  const match = form?.kind === graphic.kind && form.rows.length === graphic.slots.length &&
    graphic.slots.every((_,i) => form.choices[form.kind === 'menu' ? i : 0]?.length === optionCount(graphic,i));
  const read = match ? form : undefined;
  let incomplete = !read;
  const rows = graphic.slots.map((_,i) => {
    const name = read?.rows[i]?.trim();
    if (!name && (graphic.kind === 'grid' || (graphic.kind === 'match' && read?.rows.some(s=>s.trim())))) incomplete = true;
    return name || destinationName(graphic,i);
  });
  const choices = Array.from({ length:graphic.kind === 'menu' ? rows.length : 1 }, (_,i) => {
    const words = read?.choices[i];
    const unique = words && new Set(words.map(s=>s.trim())).size === words.length;
    return Array.from({length:optionCount(graphic,i)}, (_,j) => {
      const word = words?.[j]?.trim();
      if (!word || !unique) incomplete = true;
      if (!word) return optionName(graphic,j);
      return unique ? word : optionName(graphic,j) + ' · ' + word;
    });
  });
  if (graphic.kind === 'image') return;
  return { kind:graphic.kind, rows, choices, ids:idList(q,q.options.length), incomplete, rehearsal:false, context:read?.context };
}

export function place(form: Exercise, current: string[], at: number, id: string): string[] {
  if (!Number.isInteger(at) || at < 0 || at >= form.rows.length) return current;
  const options = form.choices[form.kind === 'menu' ? at : 0];
  if (!options || (id && !form.ids.slice(0,options.length).includes(id))) return current;
  const next = form.rows.map((_,i) => current[i] ?? '');
  if (id && (form.kind === 'sequence' || form.kind === 'subset')) {
    const previous = next.indexOf(id);
    if (previous !== -1) next[previous] = next[at];
  }
  next[at] = id;
  return next;
}
