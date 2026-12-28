export function previewPart(value: string) {
  if (value === 'blank.jpg' || value === 'solved.jpg') {
    return { kind: value === 'blank.jpg' ? 'blank' : 'solved' } as const;
  }
  const match = /^(page|excerpt)-([1-9]\d{0,3})\.jpg$/.exec(value);
  if (!match) return;
  const index = Number(match[2]);
  if (match[1] === 'page') return index <= 1500 ? { kind: 'page', index } as const : undefined;
  return index <= 3 ? { kind: 'excerpt', index } as const : undefined;
}

export type PreviewPart = NonNullable<ReturnType<typeof previewPart>>;
