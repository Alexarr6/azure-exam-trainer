import type { StudyQuestion } from '@/lib/study';

export function printedPrompt(prompt: string) {
  return prompt.replace(/^(?:hot\s*spot|drag\s*(?:and|&)?\s*drop|select and place|zona activa|arrastrar y soltar)\s*(?:[-:–—]\s*|\s+)/i, '')
    .replace(/\s+(?:hot area|answer area|select and place|área de respuesta)\s*:\s*$/i, '').trim() || prompt;
}

function inkDistance(a: string, b: string) {
  let total = 0;
  let different = 0;
  for (let i=0; i<a.length; i++) {
    const x = Number.parseInt(a[i],16);
    const y = Number.parseInt(b[i],16);
    total += x + y;
    different += Math.abs(x - y);
  }
  return total ? different / total : 1;
}

function containsSentences(whole: string, fragment: string) {
  const tokens = fragment.split(' ');
  if (tokens.length < 10 || fragment.length < 60) return false;
  const sentences = whole.split(/(?<=[.!?:])\s+/);
  let start = 0;
  for (const sentence of fragment.split(/(?<=[.!?:])\s+/)) {
    const index = sentences.indexOf(sentence,start);
    if (index < 0) return false;
    start = index + 1;
  }
  return true;
}

type Print = { prompt:string; sketch:string };

export function markPrintedCopies(records: StudyQuestion[]) {
  const forms = new Map<string, { question: StudyQuestion; prompt: string; sketch: string }[]>();
  for (const q of records) {
    const form = q.activity;
    if (q.revision || !form?.sketch || !form.slots.length) continue;
    const shape = JSON.stringify([form.kind,form.cards.length,form.slots.map(row=>row.length),q.options.map(o=>o.text)]);
    if (!forms.has(shape)) forms.set(shape,[]);
    const prompt = printedPrompt(q.questionText.normalize().trim().replace(/\s+/g,' '));
    forms.get(shape)!.push({ question:q, prompt, sketch:form.sketch });
  }
  for (const candidates of forms.values()) {
    const complete: Print[] = [];
    candidates.sort((a,b)=>b.prompt.length-a.prompt.length || a.prompt.localeCompare(b.prompt) || a.sketch.localeCompare(b.sketch));
    for (const candidate of candidates) {
      const { question, prompt, sketch } = candidate;
      if (complete.some(c=>c.prompt===prompt)) continue;
      const matches = complete.filter(c=>c.prompt.length>prompt.length &&
        containsSentences(c.prompt,prompt) && inkDistance(c.sketch,sketch)<=0.10);
      if (matches.length===1) question.sharedStem = matches[0].prompt;
      else if (matches.length>1) {
        question.flags = [...question.flags,'ambiguous-copy'];
        question.needsReview=true;
      } else complete.push(candidate);
    }
  }
}
