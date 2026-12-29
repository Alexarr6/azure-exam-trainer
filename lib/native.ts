import { z } from 'zod';
import { destinationName, optionCount, optionName } from '@/lib/activity';
import { activeGraphic, type StudyQuestion } from '@/lib/study';
import { questionFormat } from '@/lib/formats';

const text = z.string().max(1200);
const formSchema = z.object({
  kind: z.enum(['grid','menu','sequence','match','subset','words','checks']),
  rows: z.array(text).min(1).max(80),
  choices: z.array(z.array(text).min(1).max(16)).max(24),
  context: z.string().max(4200).optional(),
}).strict().refine(({kind,rows,choices}) => {
  if (kind === 'words') return !choices.length && rows.every(r => !!r.trim());
  if (kind === 'checks') return rows.length === choices.length && choices.every(g=>g.every(s=>!!s.trim()));
  if (choices.some(g=>g.length < 2 || g.length > 10)) return false;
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

function promptBeforeForm(prompt: string, form?: NativeForm) {
  if (!form) return prompt;
  const marker = /\b(?:hot area\s*:?\s*)?(?:answer area|área de respuesta)\s*:?\s*/gi;
  const header = [...prompt.matchAll(marker)].at(-1);
  if (!header || !header.index || header.index < 20) return prompt;
  const title = prompt.slice(0, header.index).trim();
  const body = prompt.slice(header.index + header[0].length).trim();
  if (!body) return title;
  if (!/\b(?:hot area|answer area|área de respuesta)\s*:/i.test(header[0]) &&
      !/\b(?:point|punto|area|respuesta)[.!:]\s*$/i.test(title)) return prompt;
  const labels = [...form.rows, ...form.choices.flat()].filter(label => label.trim());
  const compact = (value:string) => value.toLocaleLowerCase().replace(/[^\p{L}\d]/gu,'');
  const target = compact(body);
  const related = labels.filter(label => compact(label).length >= 3 && target.includes(compact(label)));
  if (related.length < 2) return prompt;
  const tokens = new Set(labels.flatMap(label => label.toLocaleLowerCase().match(/[\p{L}\d]+/gu) ?? []));
  const unknown = (body.toLocaleLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []).filter(word=>!tokens.has(word));
  if (unknown.some(word=>word.length >= 9) || unknown.length > Math.max(2,related.length)) return prompt;
  return title;
}

export function promptForDisplay(question: StudyQuestion, data?: NativeData | null) {
  if (!data || question.revision) return question.questionText;
  const groups = data.tables.map(table => table.flat());
  if (data.form?.kind === 'grid') groups.push([...data.form.choices[0], ...data.form.rows]);
  let prompt = promptBeforeForm(question.questionText, data.form);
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

export function writtenForm(q: StudyQuestion): NativeForm | undefined {
  if (q.revision || !q.needsReview || q.activity?.slots.length) return;
  const format = questionFormat(q);
  const prompt = q.questionText;
  if (format === 'hotspot' && !q.options.length) {
    const choices: string[][] = [];
    const context = prompt.replace(/\[([^\[\]]{3,400})\]/g, (original,body:string) => {
      const group = body.split(/\s*\|\s*/);
      if (group.length < 2 || group.length > 10 || group.some(s=>!s.trim()) ||
          new Set(group).size !== group.length) return original;
      choices.push(group);
      return '[['+choices.length+']]';
    });
    if (choices.length && choices.length<=24 && context.length<=4200) {
      return { kind:'menu', rows:choices.map((_,i)=>'Lista '+(i+1)), choices, context };
    }
    const parts = prompt.split(/\b(?:answer area|hot area|área de respuesta)\s*:\s*/i);
    if (parts.length === 2 && parts[1].trim() && parts[1].length <= 1200 &&
        /\b(?:words?|palabras?|phrases?|frases?|tokens?)\b/i.test(parts[0])) {
      return {kind:'words',rows:[parts[1]],choices:[]};
    }
  }
  if (format === 'placement' && q.options.length >= 2 && q.options.length <= 10 &&
      /\b(?:in (?:the )?(?:correct |proper )?order(?! to\b)|in sequence|ordena\w*|en (?:el )?orden)\b/i.test(prompt) &&
      !/\b(?:select|choose|pick|which|elige|selecciona)\s+(?:the\s+)?(?:\d+|two|three|four|five|six|dos|tres|cuatro|cinco|seis)\b/i.test(prompt) &&
      q.options.every(o=>o.text.trim()) && new Set(q.options.map(o=>o.text)).size===q.options.length) {
    return {kind:'sequence',rows:q.options.map((_,i)=>'Paso '+(i+1)),choices:[q.options.map(o=>o.text)]};
  }
}

function inlineFields(form: NativeForm) {
  if (form.kind !== 'menu' || form.context) return form;
  const placeholder = /\[(?:answer choice|select one|select an option|elige una opción|selecciona una opción)\]/gi;
  if (!form.rows.every(row => row.match(placeholder)?.length === 1)) return form;
  const context = form.rows.map((row,i)=>row.replace(placeholder,'[['+(i+1)+']]')).join('\n');
  return context.length <= 4200 ? {...form,context} : form;
}

export function nativeExercise(q: StudyQuestion, form?: NativeForm): Exercise | undefined {
  const edit = q.revision;
  if (edit) {
    if (!edit.rows.length) return;
    return {
      kind: edit.choicesByRow ? 'menu' : edit.kind === 'order' ? 'sequence' : edit.kind === 'table' ? 'grid' : 'match',
      rows: edit.rows, choices:edit.choicesByRow ?? [edit.options], ids:idList(q,edit.options.length),
      context: edit.context,
      incomplete: false, rehearsal: false,
    };
  }
  if (form) form = inlineFields(form);
  const graphic = activeGraphic(q);
  if (!graphic) {
    const written = writtenForm(q);
    if (written && (!form || form.kind === 'words')) form = written;
    if (!form || (q.options.length && form !== written) || !q.needsReview) return;
    const type = form.kind === 'checks' ? 'Grupo' : form.kind === 'menu' ? 'Lista' : form.kind === 'sequence' ? 'Paso' :
      form.kind === 'grid' ? 'Fila' : form.kind === 'subset' ? 'Selección' : 'Destino';
    const singleChecklist = form.kind === 'checks' && form.rows.length === 1;
    const rows = form.rows.map((r,i) => r.trim() || (singleChecklist ? 'Opciones' : type+' '+(i+1)));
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
