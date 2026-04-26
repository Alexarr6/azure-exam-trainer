'use client';

import { useMemo, useState } from 'react';
import { FormattedExamText, LinkifiedText } from '@/components/exam-text';
import { EmptyState, StatusBadge, WarningChip, getQuestionWarnings, prettifyStatus, type ConfidenceReasonLike, type QuestionLike } from '@/components/ui';

type FilterId = 'all' | 'unanswered' | 'correct' | 'incorrect' | 'needs-review';

type AnswerState = Record<string, string>;

type DetailsState = Record<string, boolean>;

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

function getChipWarnings(question: QuestionLike) {
  return getQuestionWarnings(question)
    .filter((warning) => ['Review suggested', 'Low confidence', 'Missing options', 'Missing answer'].includes(warning.label))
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
    if (warning.label === 'Review suggested') {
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
                disabled={answered}
                aria-label={getAnswerAriaLabel(option, optionState.label, answered, selectedOptionId === option.id)}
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

function getAnswerAriaLabel(option: QuestionLike['options'][number], stateLabel: string, answered: boolean, selected: boolean) {
  const answerState = stateLabel ? ` — ${stateLabel}` : answered ? ' — Answer locked' : '';
  const selectedState = selected ? ' — selected' : '';
  return `Option ${option.label}: ${option.text}${answerState}${selectedState}`;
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
