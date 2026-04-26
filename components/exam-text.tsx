import type { ReactNode } from 'react';

export type FormattedTextBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] };

export function normalizeExamTextInput(text: string | null | undefined) {
  return text?.replace(/\r\n?/g, '\n').trim() ?? '';
}

export function splitFlattenedExamText(text: string) {
  return text
    .replace(/\s+(?=(?:Requirement|Statement|Box|Step|Task)\s+\d+:)/gi, '\n')
    .replace(/\s+(?=(?:Requirements|Statements|Steps|Tasks|Conditions|Criteria):)/gi, '\n')
    .replace(/([.:;])\s+(?=(?:-|•)\s+)/g, '$1\n');
}

function isListLine(line: string) {
  return /^(?:(?:Requirement|Statement|Box|Step|Task)\s+\d+:|[-•]\s+)/i.test(line);
}

function addBlock(blocks: FormattedTextBlock[], block: FormattedTextBlock) {
  const previous = blocks.at(-1);
  if (block.type === 'list' && previous?.type === 'list') {
    previous.items.push(...block.items);
    return;
  }
  blocks.push(block);
}

function semicolonListBlock(line: string): FormattedTextBlock[] | null {
  const match = line.match(/^((?:.*\b)?(?:requirements|statements|steps|tasks|conditions|criteria)\b[^:]*:)\s+(.+)$/i);
  if (!match || !match[2].includes(';')) return null;

  const items = match[2]
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean);

  if (items.length < 2) return null;
  return [{ type: 'paragraph', text: match[1].trim() }, { type: 'list', items }];
}

export function formatExamText(text: string | null | undefined): FormattedTextBlock[] {
  const normalized = normalizeExamTextInput(text);
  if (!normalized) return [];

  const blocks: FormattedTextBlock[] = [];
  const lines = normalized
    .split('\n')
    .flatMap((line) => splitFlattenedExamText(line).split('\n'))
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const semicolonBlocks = semicolonListBlock(line);
    if (semicolonBlocks) {
      for (const block of semicolonBlocks) addBlock(blocks, block);
      continue;
    }

    if (isListLine(line)) {
      addBlock(blocks, { type: 'list', items: [line] });
      continue;
    }

    addBlock(blocks, { type: 'paragraph', text: line });
  }

  return blocks;
}

export function FormattedExamText({ text, fallback }: { text: string | null | undefined; fallback?: string }) {
  const blocks = formatExamText(text);
  if (blocks.length === 0) return <p>{fallback ?? ''}</p>;

  return (
    <div className="formatted-text">
      {blocks.map((block, index) => block.type === 'paragraph' ? (
        <p key={`${block.text}-${index}`}>{block.text}</p>
      ) : (
        <ul key={`${block.items.join('|')}-${index}`} className="formatted-list">
          {block.items.map((item, itemIndex) => <li key={`${item}-${itemIndex}`}>{item}</li>)}
        </ul>
      ))}
    </div>
  );
}

export function trimTrailingUrlPunctuation(url: string) {
  const match = url.match(/[),.;:!?]+$/);
  if (!match) return { href: url, trailing: '' };
  return { href: url.slice(0, -match[0].length), trailing: match[0] };
}

export function LinkifiedText({ text }: { text: string }) {
  const chunks: ReactNode[] = [];
  const urlPattern = /https?:\/\/[^\s<>"']+/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = urlPattern.exec(text)) !== null) {
    if (match.index > lastIndex) chunks.push(text.slice(lastIndex, match.index));
    const { href, trailing } = trimTrailingUrlPunctuation(match[0]);
    chunks.push(
      <a key={`${href}-${match.index}`} href={href} target="_blank" rel="noopener noreferrer">
        {href}
      </a>,
    );
    if (trailing) chunks.push(trailing);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) chunks.push(text.slice(lastIndex));
  return <>{chunks.length > 0 ? chunks : text}</>;
}
