import { activeGraphic, canGrade, responseRows, rowKeys, type Origin, type StudyQuestion } from '@/lib/study';
import { markPrintedCopies, printedList, printedPrompt } from '@/lib/printed-copies';
import { optionLabel } from '@/lib/review';

export function groupName(value: string | null | undefined) {
  return value?.normalize().trim().replace(/\s+/g, ' ').toUpperCase() ?? '';
}

function clean(value: string) {
  return value.normalize().trim().replace(/\s+/g, ' ');
}

export function identity(question: StudyQuestion) {
  const activity = activeGraphic(question);
  const shape = activity?.kind ?? question.revision?.kind ?? 'choice';
  const fields = activity?.slots.map(row => row.length) ?? question.revision?.rows.map(clean) ?? [];
  const stem = clean(question.questionText);
  const prompt = activity && !question.revision ? question.sharedStem ?? printedPrompt(stem) : printedList(stem);
  return JSON.stringify([prompt, question.options.map(o => clean(o.text)),
    shape, fields, question.revision?.zones ?? [], question.revision?.choicesByRow ?? [], question.revision?.context, question.printedVariant]);
}

export function uniqueQuestions(questions: StudyQuestion[]) {
  const seen = new Set<string>();
  return questions.filter(question => {
    if (!canGrade(question)) return false;
    const key = identity(question);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function origin(q: StudyQuestion): Origin {
  return { id: q.documentId!, title: q.documentTitle!, ordinal: q.sourceOrdinal, page: q.sourcePage };
}

function eligibleForJoin(q: StudyQuestion) {
  return q.flags.length === 1 && q.flags[0] === 'final-answer-missing' &&
    !q.finalAnswer && q.options.length >= 2 && !q.excerptCount && !q.activity &&
    q.options.every((o, i) => o.label === optionLabel(i) && clean(o.text)) &&
    new Set(q.options.map(o => clean(o.text))).size === q.options.length;
}

function textualSolution(q: StudyQuestion) {
  return q.documentId && !q.activity && !q.options.length && q.finalAnswer && q.finalAnswer.length > 1 &&
    q.flags.includes('options-missing') &&
    q.flags.every(f => f === 'options-missing' || f === 'final-answer-unmapped');
}

function selectedKey(q: StudyQuestion) {
  if (responseRows(q)) {
    const keys = rowKeys(q);
    return (!q.revision && q.activity?.kind === 'subset' ? [...keys].sort() : keys).join(',');
  }
  return q.options.filter(o => o.isCorrect).map(o => o.label).join(',');
}

function rank(q: StudyQuestion) {
  if (q.revision?.url) return 0;
  if (q.revision) return 1;
  if (q.linked || q.sharedStem) return 4;
  if (q.requiredExcerpt) return 3;
  return 2;
}

function preference(a: StudyQuestion, b: StudyQuestion) {
  return rank(a) - rank(b) || (a.documentTitle ?? '').localeCompare(b.documentTitle ?? '') ||
    a.sourceOrdinal - b.sourceOrdinal || a.id.localeCompare(b.id);
}

function record<T>(map: Map<string, T[]>, key: string, value: T) {
  if (!map.has(key)) map.set(key, []);
  map.get(key)!.push(value);
}

function keyText(value: string) {
  return clean(value).replace(/\.$/, '');
}

function claimsFor(items: StudyQuestion[], solutions: StudyQuestion[]) {
  const claims = items.filter(canGrade).sort(preference).map(q => ({ q, key: selectedKey(q) }));
  const target = items.find(eligibleForJoin) ?? claims[0]?.q;
  if (!target || items.some(q => q.revision || q.requiredExcerpt || q.activity)) return claims;
  const choices = new Map<string, string[]>();
  for (const option of target.options) record(choices, keyText(option.text), option.label);
  for (const q of [...solutions].sort(preference)) {
    if (items.some(item => item.documentId === q.documentId) || !q.finalAnswer || /^[A-J](?:[ ,/]*[A-J])*$/i.test(q.finalAnswer)) continue;
    const matches = choices.get(keyText(q.finalAnswer));
    if (matches?.length === 1) claims.push({ q, key: matches[0] });
  }
  return claims;
}

function applyClaims(items: StudyQuestion[], solutions: StudyQuestion[]) {
  const claims = claimsFor(items, solutions);
  const inconsistent = items.filter(q => q.flags.includes('conflicting-keys'));
  const verified = claims.filter(c => c.q.revision?.url);
  const candidates = verified.length ? verified : claims;
  const conflict = (!verified.length && inconsistent.length > 0) || new Set(candidates.map(c => c.key)).size > 1;
  for (const item of items) {
    const missing = eligibleForJoin(item);
    const donor = candidates.find(({ q }) =>
      q.documentId !== item.documentId && !q.revision && !q.requiredExcerpt &&
      clean(q.questionText) === clean(item.questionText));
    const recovered = item.flags.length === 1 && item.flags[0] === 'region-ocr' &&
      donor && donor.q.options.length > 0 && selectedKey(item) === donor.key;
    if (!canGrade(item) && !missing && !recovered && !inconsistent.includes(item)) continue;
    if (conflict || (verified.length && selectedKey(item) !== verified[0].key)) {
      item.flags = [...item.flags, conflict ? 'library-conflict' : 'superseded'];
      const different = claims.filter(c => c.key !== selectedKey(item)).map(c => c.q);
      item.conflicts = [...different, ...inconsistent].filter(q => q.id !== item.id).slice(0, 4).map(origin);
      item.needsReview = true;
      continue;
    }
    if (!donor || (!missing && !recovered)) continue;
    item.linked = origin(donor.q);
    item.finalAnswer = donor.key;
    item.options = item.options.map(o => ({ ...o, isCorrect: donor.key.split(',').includes(o.label) }));
    item.needsReview = false;
    item.flags = [];
  }
}

export function buildBank(input: StudyQuestion[]) {
  const records = input.map(q => ({ ...q }));
  markPrintedCopies(records);
  const groups = new Map<string, StudyQuestion[]>();
  const variants = new Map<string, Set<string>>();
  const open = new Map<string, StudyQuestion[]>();
  for (const q of records) {
    const stem = clean(q.questionText);
    if (textualSolution(q)) record(open, stem, q);
    const key = identity(q);
    record(groups, key, q);
    if (q.options.length >= 2) {
      if (!variants.has(stem)) variants.set(stem, new Set());
      variants.get(stem)!.add(key);
    }
  }
  const playable: StudyQuestion[] = [];
  let conflicts = 0;
  for (const group of groups.values()) {
    const stems = new Set(group.map(q => clean(q.questionText)));
    const donors = [...stems].flatMap(stem => variants.get(stem)?.size === 1 ? open.get(stem) ?? [] : []);
    applyClaims(group, donors);
    if (group.some(q => q.flags.includes('library-conflict'))) conflicts++;
    const preferred = group.filter(canGrade).sort(preference)[0];
    if (preferred) playable.push(preferred);
    if (group.length > 1) for (const q of group) q.duplicates = group.length;
  }
  return { records, playable, conflicts, groups: groups.size };
}
