'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { EmptyState, StatusBadge, WarningChip, getQuestionWarnings, prettifyStatus, type ConfidenceReasonLike, type QuestionLike, type QuestionWarning } from '@/components/ui';

type FilterId = 'all' | 'unanswered' | 'correct' | 'incorrect' | 'needs-review';

type AnswerState = Record<string, string>;

type DetailsState = Record<string, boolean>;

export type FormattedTextBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] };

const filters: { id: FilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unanswered', label: 'Unanswered' },
  { id: 'correct', label: 'Correct' },
  { id: 'incorrect', label: 'Incorrect' },
  { id: 'needs-review', label: 'Review suggested' },
];

function getCorrectOption(question: QuestionLike) {
  return question.options.find((option) => option.isCorrect) ?? null;
}

function isAnsweredCorrectly(question: QuestionLike, selectedOptionId: string | undefined) {
  if (!selectedOptionId) return false;
  const correctOption = getCorrectOption(question);
  return Boolean(correctOption && correctOption.id === selectedOptionId);
}

function needsReview(question: QuestionLike) {
  return getQuestionWarnings(question).length > 0;
}

function isSimpleRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function stringifyReferenceValue(reference: unknown): string {
  if (typeof reference === 'string') return reference;
  if (typeof reference === 'number' || typeof reference === 'boolean') return String(reference);
  if (!isSimpleRecord(reference)) return JSON.stringify(reference, null, 2);

  const title = typeof reference.title === 'string' ? reference.title.trim() : '';
  const name = typeof reference.name === 'string' ? reference.name.trim() : '';
  const label = title || name;
  const url = typeof reference.url === 'string' ? reference.url.trim() : typeof reference.href === 'string' ? reference.href.trim() : '';
  if (label && url) return `${label} — ${url}`;
  if (url) return url;

  const parts = Object.entries(reference)
    .filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value))
    .map(([key, value]) => `${prettifyStatus(key)}: ${String(value)}`);

  return parts.length > 0 ? parts.join(' · ') : JSON.stringify(reference, null, 2);
}

function getReferenceLines(referencesRaw: string | null, references: unknown) {
  if (referencesRaw?.trim()) return referencesRaw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (Array.isArray(references) && references.length > 0) return references.map(stringifyReferenceValue).filter(Boolean);
  if (typeof references === 'string' && references.trim()) return references.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (isSimpleRecord(references)) return [stringifyReferenceValue(references)].filter(Boolean);
  return ['References missing'];
}

function trimTrailingUrlPunctuation(url: string) {
  const match = url.match(/[),.;:!?]+$/);
  if (!match) return { href: url, trailing: '' };
  return { href: url.slice(0, -match[0].length), trailing: match[0] };
}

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

function FormattedExamText({ text, fallback }: { text: string | null | undefined; fallback?: string }) {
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

function LinkifiedText({ text }: { text: string }) {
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

function ReferencesBlock({ referencesRaw, references }: { referencesRaw: string | null; references: unknown }) {
  const lines = getReferenceLines(referencesRaw, references);
  return (
    <div className="reference-lines">
      {lines.map((line, index) => (
        <p key={`${line}-${index}`}>
          <LinkifiedText text={line} />
        </p>
      ))}
    </div>
  );
}

function displayWarning(warning: QuestionWarning): QuestionWarning {
  if (warning.label === 'Needs review') return { ...warning, label: 'Review suggested' };
  return warning;
}

function getChipWarnings(question: QuestionLike) {
  return getQuestionWarnings(question)
    .filter((warning) => ['Needs review', 'Low confidence', 'Missing options', 'Missing answer'].includes(warning.label))
    .map(displayWarning)
    .slice(0, 2);
}

function getReviewReasons(question: QuestionLike) {
  const parserReasons = getParserConfidenceReasons(question);
  if (parserReasons.length > 0) {
    return parserReasons;
  }

  const warnings = getQuestionWarnings(question);
  const reasons: string[] = [];

  for (const warning of warnings) {
    if (warning.label === 'Needs review') {
      if (question.needsReview && question.reviewStatus !== 'approved') {
        reasons.push(`Parser flagged this and its review status is ${prettifyStatus(question.reviewStatus)}.`);
      } else if (question.needsReview) {
        reasons.push('Parser flagged this question for a quick manual check.');
      } else {
        reasons.push(`Review status is ${prettifyStatus(question.reviewStatus)}, not approved yet.`);
      }
    }
    if (warning.label === 'Low confidence') reasons.push(`Parser confidence is ${Math.round(question.parseConfidence * 100)}%, so verify the wording and answer.`);
    if (warning.label === 'Missing answer') reasons.push('The parser did not find a final answer.');
    if (warning.label === 'Missing options') reasons.push('The parser did not find answer options.');
    if (warning.label === 'Missing explanation') reasons.push('The parser did not find an explanation.');
    if (warning.label === 'Missing references') reasons.push('The parser did not find references.');
  }

  return Array.from(new Set(reasons));
}

function getParserConfidenceReasons(question: QuestionLike) {
  if (!Array.isArray(question.confidenceReasons)) {
    return [];
  }

  return question.confidenceReasons
    .filter((reason): reason is ConfidenceReasonLike =>
      Boolean(
        reason &&
          typeof reason === 'object' &&
          'message' in reason &&
          typeof reason.message === 'string' &&
          reason.message.trim(),
      ),
    )
    .map((reason) => reason.message.trim());
}

function matchesFilter(question: QuestionLike, selectedOptionId: string | undefined, filter: FilterId) {
  const answered = Boolean(selectedOptionId);
  if (filter === 'all') return true;
  if (filter === 'unanswered') return !answered;
  if (filter === 'correct') return answered && isAnsweredCorrectly(question, selectedOptionId);
  if (filter === 'incorrect') return answered && !isAnsweredCorrectly(question, selectedOptionId);
  if (filter === 'needs-review') return needsReview(question);
  return true;
}

export function QuestionReviewList({ questions }: { questions: QuestionLike[] }) {
  const [answers, setAnswers] = useState<AnswerState>({});
  const [detailsOpen, setDetailsOpen] = useState<DetailsState>({});
  const [activeFilter, setActiveFilter] = useState<FilterId>('all');

  const progress = useMemo(() => {
    const answeredCount = questions.filter((question) => answers[question.id]).length;
    const correctCount = questions.filter((question) => isAnsweredCorrectly(question, answers[question.id])).length;
    const incorrectCount = answeredCount - correctCount;
    return { answeredCount, correctCount, incorrectCount };
  }, [answers, questions]);

  const filteredQuestions = questions.filter((question) => matchesFilter(question, answers[question.id], activeFilter));

  function selectAnswer(questionId: string, optionId: string) {
    setAnswers((current) => current[questionId] ? current : { ...current, [questionId]: optionId });
  }

  function resetAnswers() {
    setAnswers({});
    setDetailsOpen({});
    setActiveFilter('all');
  }

  return (
    <section className="question-review-list" aria-labelledby="questions-title">
      <div className="question-progress" aria-label="Question progress">
        <div>
          <h2 id="questions-title">Questions</h2>
          <p className="muted">
            {progress.answeredCount}/{questions.length} answered
            {progress.answeredCount > 0 ? ` · ${progress.correctCount}/${progress.answeredCount} correct` : ''}
          </p>
        </div>
        <button className="button button-secondary" type="button" onClick={resetAnswers} disabled={progress.answeredCount === 0}>
          Reset answers
        </button>
      </div>

      <div className="question-filter-bar" role="toolbar" aria-label="Question filters">
        {filters.map((filter) => (
          <button
            key={filter.id}
            className={activeFilter === filter.id ? 'filter-pill filter-pill-active' : 'filter-pill'}
            type="button"
            aria-pressed={activeFilter === filter.id}
            onClick={() => setActiveFilter(filter.id)}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {filteredQuestions.length === 0 ? (
        <EmptyState title="No questions match this filter" body="Try another filter or reset your answers to continue reviewing." />
      ) : (
        <div className="question-list">
          {filteredQuestions.map((question) => (
            <QuestionReviewCard
              key={question.id}
              question={question}
              selectedOptionId={answers[question.id]}
              detailsOpen={Boolean(detailsOpen[question.id])}
              onSelect={(optionId) => selectAnswer(question.id, optionId)}
              onToggleDetails={(open) => setDetailsOpen((current) => ({ ...current, [question.id]: open }))}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function QuestionReviewCard({
  question,
  selectedOptionId,
  detailsOpen,
  onSelect,
  onToggleDetails,
}: {
  question: QuestionLike;
  selectedOptionId?: string;
  detailsOpen: boolean;
  onSelect: (optionId: string) => void;
  onToggleDetails: (open: boolean) => void;
}) {
  const correctOption = getCorrectOption(question);
  const answered = Boolean(selectedOptionId);
  const missingOptions = question.options.length === 0;
  const chips = getChipWarnings(question);
  const reviewReasons = getReviewReasons(question);
  const result = getResultText(question, selectedOptionId);
  const showDetails = answered || missingOptions;

  return (
    <article className="question-review-card" aria-labelledby={`question-${question.id}`}>
      <div className="question-meta">
        <strong>Q{question.sourceOrdinal}</strong>
        {question.sourcePage ? <span>Page {question.sourcePage}</span> : null}
        {question.topic ? <StatusBadge label={question.topic} variant="info" /> : null}
        {chips.map((warning) => <WarningChip key={warning.label} warning={warning} />)}
      </div>

      {reviewReasons.length > 0 ? <ReviewSuggestedHelp reasons={reviewReasons} /> : null}

      <div id={`question-${question.id}`} className="question-text">
        <FormattedExamText text={question.questionText} />
      </div>

      {missingOptions ? (
        <div className="inline-warning">Options missing — check this question before using it for practice.</div>
      ) : (
        <div className="answer-option-list" role="group" aria-label={`Answers for question ${question.sourceOrdinal}`}>
          {question.options.map((option) => {
            const optionState = getOptionState(option.id, selectedOptionId, correctOption?.id);
            return (
              <button
                key={option.id}
                className={`answer-option ${optionState.className}`}
                type="button"
                onClick={() => onSelect(option.id)}
                aria-label={`Choose option ${option.label}`}
                aria-pressed={selectedOptionId === option.id}
              >
                <strong className="answer-option-label">{option.label}.</strong>
                <span className="answer-option-text">{option.text}</span>
                {optionState.label ? <span className="answer-state-label">{optionState.label}</span> : null}
              </button>
            );
          })}
        </div>
      )}

      {answered ? <p className={result.variant === 'error' ? 'question-result question-result-error' : 'question-result'} aria-live="polite">{result.text}</p> : null}

      {answered && !correctOption ? (
        <div className="inline-warning">Correct answer missing in parser output.</div>
      ) : null}

      {showDetails ? (
        <details className="question-details" open={detailsOpen} onToggle={(event) => onToggleDetails(event.currentTarget.open)}>
          <summary>{detailsOpen ? 'Hide explanation and references' : 'Show explanation and references'}</summary>
          <div className="question-details-content">
            <section>
              <h4>Explanation</h4>
              <FormattedExamText text={question.explanation} fallback="Explanation missing" />
            </section>
            <section>
              <h4>References</h4>
              <ReferencesBlock referencesRaw={question.referencesRaw} references={question.references} />
            </section>
          </div>
        </details>
      ) : null}
    </article>
  );
}

function ReviewSuggestedHelp({ reasons }: { reasons: string[] }) {
  return (
    <details className="review-suggested-help">
      <summary>Why review is suggested</summary>
      <p>Review suggested means the parser thinks this question is worth checking before you trust it fully.</p>
      <ul>
        {reasons.map((reason) => <li key={reason}>{reason}</li>)}
      </ul>
    </details>
  );
}

function getOptionState(optionId: string, selectedOptionId: string | undefined, correctOptionId: string | undefined) {
  if (!selectedOptionId) return { className: '', label: '' };
  if (selectedOptionId === optionId && correctOptionId === optionId) return { className: 'answer-option-selected-correct', label: 'Correct' };
  if (selectedOptionId === optionId && correctOptionId !== optionId) return { className: 'answer-option-selected-incorrect', label: 'Your answer' };
  if (correctOptionId === optionId) return { className: 'answer-option-correct-answer', label: 'Correct answer' };
  return { className: 'answer-option-answered', label: '' };
}

function getResultText(question: QuestionLike, selectedOptionId: string | undefined) {
  if (!selectedOptionId) return { text: '', variant: 'neutral' as const };
  const correctOption = getCorrectOption(question);
  if (!correctOption) return { text: 'Answer recorded. Correct answer missing in parser output.', variant: 'error' as const };
  if (correctOption.id === selectedOptionId) return { text: 'Correct.', variant: 'success' as const };
  return { text: `Incorrect. Correct answer: ${correctOption.label}.`, variant: 'error' as const };
}
