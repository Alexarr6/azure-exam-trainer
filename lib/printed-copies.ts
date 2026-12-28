import type { StudyQuestion } from '@/lib/study';

export function printedList(text: string) {
  const tokens = text.split(' ');
  if (tokens.length < 10) return text;
  const markers = tokens.filter((word, i) =>
    /^[•‣⁃▪▫●○◦\u2701-\u2712]$/u.test(word) && /^\p{L}/u.test(tokens[i + 1] ?? ''));
  if (markers.length < 2 || new Set(markers).size !== 1) return text;
  return tokens.filter((word, i) => word !== markers[0] || !/^\p{L}/u.test(tokens[i + 1] ?? '')).join(' ');
}

export function printedPrompt(prompt: string) {
  return printedList(prompt.replace(/^(?:hot\s*spot|drag\s*(?:and|&)?\s*drop|select and place|zona activa|arrastrar y soltar)\s*(?:[-:–—]\s*|\s+)/i, '')
    .replace(/\s+(?:hot area|answer area|select and place|área de respuesta)\s*:\s*$/i, '').trim() || prompt);
}

function sameDrawing(a: string, b: string, exactPrompt = false) {
  if (a === b) return true;
  let total = 0;
  let different = 0;
  let left = 0;
  let right = 0;
  let product = 0;
  for (let i = 0; i < a.length; i++) {
    const x = Number.parseInt(a[i], 16);
    const y = Number.parseInt(b[i], 16);
    total += x + y;
    different += Math.abs(x - y);
    left += x * x;
    right += y * y;
    product += x * y;
  }
  if (total && different / total <= 0.10) return true;
  return exactPrompt && product > 0 && product / Math.sqrt(left * right) >= 0.95;
}

type Print = {
  prompt: string;
  sketch: string;
  sentences: string[];
  copies: StudyQuestion[];
  variant?: string;
};

function containsSentences(whole: Print, fragment: Print) {
  if (fragment.prompt.length < 60 || fragment.prompt.split(' ').length < 10) return false;
  let start = 0;
  for (const [i, sentence] of fragment.sentences.entries()) {
    const index = whole.sentences.indexOf(sentence, start);
    if (index >= 0) {
      start = index + 1;
      continue;
    }
    const cut = i === fragment.sentences.length - 1 && !/[.!?:]$/.test(sentence) &&
      sentence.split(' ').length >= 12;
    return cut && whole.sentences.slice(start).some(line =>
      line.startsWith(sentence + ' ') && line.slice(sentence.length + 1).split(' ').length >= 3);
  }
  return true;
}

type Candidate = { question: StudyQuestion; prompt: string; sketch: string };

function prints(candidates: Candidate[]) {
  const byPrompt = new Map<string, Print[]>();
  candidates.sort((a, b) => b.prompt.length - a.prompt.length || a.prompt.localeCompare(b.prompt) ||
    a.sketch.localeCompare(b.sketch));
  for (const { question, prompt, sketch } of candidates) {
    const siblings = byPrompt.get(prompt) ?? [];
    const copy = siblings.find(s => sameDrawing(s.sketch, sketch, true));
    if (copy) copy.copies.push(question);
    else siblings.push({ prompt, sketch, sentences: prompt.split(/(?<=[.!?:])\s+/), copies: [question] });
    byPrompt.set(prompt, siblings);
  }
  for (const siblings of byPrompt.values()) {
    if (siblings.length > 1) for (const print of siblings) print.variant = print.sketch;
  }
  return [...byPrompt.values()].flat();
}

function firstWord(text: string) {
  return text.split(' ', 1)[0];
}

export function markPrintedCopies(records: StudyQuestion[]) {
  const forms = new Map<string, Candidate[]>();
  for (const question of records) {
    const form = question.activity;
    if (question.revision || !form?.sketch || !form.slots.length) continue;
    const shape = JSON.stringify([form.kind, form.cards.length, form.slots.map(row => row.length),
      question.options.map(o => o.text)]);
    if (!forms.has(shape)) forms.set(shape, []);
    const prompt = printedPrompt(question.questionText.normalize().trim().replace(/\s+/g, ' '));
    forms.get(shape)!.push({ question, prompt, sketch: form.sketch });
  }
  for (const candidates of forms.values()) {
    const index = new Map<string, Print[]>();
    for (const page of prints(candidates)) {
      const possible = index.get(firstWord(page.prompt)) ?? [];
      const matches = possible.filter(other => other.prompt.length > page.prompt.length &&
        containsSentences(other, page) && sameDrawing(other.sketch, page.sketch));
      for (const q of page.copies) {
        if (matches.length > 1) {
          q.flags = [...q.flags, 'ambiguous-copy'];
          q.needsReview = true;
        } else if (matches.length === 1) {
          q.sharedStem = matches[0].prompt;
          q.printedVariant = matches[0].variant;
        } else if (page.variant) q.printedVariant = page.variant;
      }
      if (!matches.length) for (const word of new Set(page.sentences.map(firstWord))) {
        if (!index.has(word)) index.set(word, []);
        index.get(word)!.push(page);
      }
    }
  }
}
