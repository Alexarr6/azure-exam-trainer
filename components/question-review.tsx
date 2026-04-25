'use client';

import { useMemo, useState } from 'react';
import { EmptyState, StatusBadge, WarningChip, getQuestionWarnings, type QuestionLike } from '@/components/ui';

type FilterId = 'all' | 'unanswered' | 'correct' | 'incorrect' | 'needs-review';

type AnswerState = Record<string, string>;

type DetailsState = Record<string, boolean>;

const filters: { id: FilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'unanswered', label: 'Unanswered' },
  { id: 'correct', label: 'Correct' },
  { id: 'incorrect', label: 'Incorrect' },
  { id: 'needs-review', label: 'Needs review' },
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

function formatReferences(referencesRaw: string | null, references: unknown) {
  if (referencesRaw?.trim()) return referencesRaw;
  if (Array.isArray(references) && references.length > 0) {
    return references.map((reference) => String(reference)).join('\n');
  }
  if (references && typeof references === 'object') return JSON.stringify(references, null, 2);
  if (typeof references === 'string' && references.trim()) return references;
  return 'References missing';
}

function getChipWarnings(question: QuestionLike) {
  return getQuestionWarnings(question).filter((warning) => ['Needs review', 'Low confidence', 'Missing options', 'Missing answer'].includes(warning.label)).slice(0, 2);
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

      <p id={`question-${question.id}`} className="question-text">{question.questionText}</p>

      {missingOptions ? (
        <div className="inline-warning">Options missing — this question needs manual review.</div>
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
                <strong>{option.label}.</strong>
                <span>{option.text}</span>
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
              <p>{question.explanation?.trim() || 'Explanation missing'}</p>
            </section>
            <section>
              <h4>References</h4>
              <p>{formatReferences(question.referencesRaw, question.references)}</p>
            </section>
          </div>
        </details>
      ) : null}
    </article>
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
