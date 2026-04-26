import Link from 'next/link';
import type { ReactNode } from 'react';
import { FormattedExamText, LinkifiedText } from '@/components/exam-text';

type Variant = 'neutral' | 'success' | 'warning' | 'error' | 'info';

type DocumentLike = {
  id: string;
  title: string;
  fileName: string;
  examCode: string | null;
  status: string;
  detectedCount: number;
  lowConfidenceCount: number;
  updatedAt: Date;
};

type OptionLike = {
  id: string;
  label: string;
  text: string;
  isCorrect: boolean;
};

export type ConfidenceReasonLike = {
  code: string;
  message: string;
  severity?: 'info' | 'warning' | 'error';
  pageNumber?: number;
};

export type QuestionLike = {
  id: string;
  sourcePage: number | null;
  sourceOrdinal: number;
  questionText: string;
  explanation: string | null;
  finalAnswer: string | null;
  referencesRaw: string | null;
  references: unknown;
  confidenceReasons?: ConfidenceReasonLike[] | unknown;
  parseConfidence: number;
  needsReview: boolean;
  reviewStatus: string;
  topic: string | null;
  options: OptionLike[];
};

export type QuestionWarning = {
  label: string;
  variant: Variant;
};

export function formatDate(value: Date | string | null | undefined) {
  if (!value) return 'n/a';
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

export function statusVariant(status: string): Variant {
  if (['parsed', 'approved', 'practice_ready'].includes(status)) return 'success';
  if (status === 'needs_review') return 'warning';
  if (status === 'parse_failed') return 'error';
  return 'neutral';
}

export function prettifyStatus(status: string) {
  return status.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function confidenceBand(confidence: number): { label: string; variant: Variant; percent: number } {
  const percent = Math.round(confidence * 100);
  if (confidence >= 0.8) return { label: 'High confidence', variant: 'success', percent };
  if (confidence >= 0.6) return { label: 'Review recommended', variant: 'warning', percent };
  return { label: 'Low confidence', variant: 'error', percent };
}

function referencesMissing(question: QuestionLike) {
  if (question.referencesRaw?.trim()) return false;
  if (Array.isArray(question.references)) return question.references.length === 0;
  return !question.references;
}

export function getQuestionWarnings(question: QuestionLike): QuestionWarning[] {
  const warnings: QuestionWarning[] = [];
  if (question.parseConfidence < 0.8) warnings.push({ label: 'Low confidence', variant: question.parseConfidence < 0.6 ? 'error' : 'warning' });
  if (question.needsReview || question.reviewStatus !== 'approved') warnings.push({ label: 'Review suggested', variant: 'warning' });
  if (!question.finalAnswer?.trim()) warnings.push({ label: 'Missing answer', variant: 'error' });
  if (question.options.length === 0) warnings.push({ label: 'Missing options', variant: 'error' });
  if (!question.explanation?.trim()) warnings.push({ label: 'Missing explanation', variant: 'warning' });
  if (referencesMissing(question)) warnings.push({ label: 'Missing references', variant: 'warning' });
  return warnings;
}

export function isQuestionReviewNeeded(question: QuestionLike) {
  return getQuestionWarnings(question).length > 0;
}

export function questionStats(questions: QuestionLike[]) {
  const highConfidence = questions.filter((question) => question.parseConfidence >= 0.8 && !question.needsReview).length;
  const reviewNeeded = questions.filter(isQuestionReviewNeeded).length;
  const missingAnswers = questions.filter((question) => !question.finalAnswer?.trim()).length;
  const missingReferences = questions.filter(referencesMissing).length;
  const missingExplanations = questions.filter((question) => !question.explanation?.trim()).length;

  return { highConfidence, reviewNeeded, missingAnswers, missingReferences, missingExplanations };
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  meta,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <section className="page-header">
      <div>
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {description ? <p className="page-description">{description}</p> : null}
        {meta ? <div className="meta-row">{meta}</div> : null}
      </div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </section>
  );
}

export function SectionCard({ children, variant = 'default', className = '' }: { children: ReactNode; variant?: 'default' | Variant; className?: string }) {
  return <section className={`card card-${variant} ${className}`}>{children}</section>;
}

export function StatusBadge({ label, variant = 'neutral' }: { label: string; variant?: Variant }) {
  return <span className={`badge badge-${variant}`}>{label}</span>;
}

export function ConfidenceBadge({ confidence }: { confidence: number }) {
  const band = confidenceBand(confidence);
  return <StatusBadge variant={band.variant} label={`Confidence ${band.percent}% · ${band.label}`} />;
}

export function WarningChip({ warning }: { warning: QuestionWarning }) {
  return <span className={`chip chip-${warning.variant}`}>{warning.label}</span>;
}

export function Callout({ title, children, variant = 'info', actions, role }: { title: string; children?: ReactNode; variant?: Variant; actions?: ReactNode; role?: 'alert' }) {
  return (
    <div className={`callout callout-${variant}`} role={role}>
      <strong>{title}</strong>
      {children ? <div>{children}</div> : null}
      {actions ? <div className="callout-actions">{actions}</div> : null}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p className="muted">{body}</p>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

export function MetricCard({ label, value, hint, variant = 'neutral' }: { label: string; value: ReactNode; hint?: string; variant?: Variant }) {
  return (
    <div className={`metric metric-${variant}`}>
      <span className="metric-label">{label}</span>
      <strong>{value}</strong>
      {hint ? <span className="metric-hint">{hint}</span> : null}
    </div>
  );
}

export function DocumentCard({ document }: { document: DocumentLike }) {
  return (
    <article className="document-card">
      <div className="card-heading-row">
        <div>
          <h3>{document.title}</h3>
          <p className="muted">{document.fileName}</p>
        </div>
        <StatusBadge label={prettifyStatus(document.status)} variant={statusVariant(document.status)} />
      </div>
      <div className="meta-row">
        {document.examCode ? <StatusBadge label={document.examCode} variant="info" /> : null}
        <span>{document.detectedCount} questions</span>
        <span>{document.lowConfidenceCount} low-confidence</span>
        <span>Updated {formatDate(document.updatedAt)}</span>
      </div>
      <Link className="button button-secondary" href={`/documents/${document.id}`}>Review questions</Link>
    </article>
  );
}

export function OptionList({ options, variant = 'review' }: { options: OptionLike[]; variant?: 'review' | 'preview' }) {
  if (options.length === 0) {
    return <Callout title="Options missing — review before practice" variant="warning" />;
  }

  return (
    <ul className="option-list">
      {options.map((option) => (
        <li key={option.id} className={option.isCorrect && variant === 'review' ? 'option option-correct' : 'option'}>
          <strong className="answer-option-label">{option.label}.</strong>
          <span className="answer-option-text">{option.text}</span>
          {option.isCorrect && variant === 'review' ? <StatusBadge label="Correct answer" variant="success" /> : null}
        </li>
      ))}
    </ul>
  );
}

export function QuestionCard({ question, preview = false }: { question: QuestionLike; preview?: boolean }) {
  const warnings = getQuestionWarnings(question);
  const text = preview && question.questionText.length > 260 ? `${question.questionText.slice(0, 260).trim()}…` : question.questionText;

  return (
    <article className={preview ? 'question-card question-card-preview' : 'question-card'}>
      <div className="question-meta">
        <strong>Q{question.sourceOrdinal}</strong>
        <span>Page {question.sourcePage ?? 'n/a'}</span>
        {question.topic ? <StatusBadge label={question.topic} variant="info" /> : null}
        <ConfidenceBadge confidence={question.parseConfidence} />
        <StatusBadge label={prettifyStatus(question.reviewStatus)} variant={question.reviewStatus === 'approved' ? 'success' : 'warning'} />
      </div>

      {warnings.length > 0 ? (
        <div className="warning-row">
          {warnings.map((warning) => <WarningChip key={warning.label} warning={warning} />)}
        </div>
      ) : null}

      <div className="question-text">
        <FormattedExamText text={text} />
      </div>
      <OptionList options={question.options} variant={preview ? 'preview' : 'review'} />

      {!preview ? (
        <div className="detail-panels">
          <div className="detail-panel">
            <h4>Final answer</h4>
            <p>{question.finalAnswer ?? 'Answer missing — review before practice'}</p>
          </div>
          <div className="detail-panel">
            <h4>Explanation</h4>
            <FormattedExamText text={question.explanation} fallback="Explanation missing" />
          </div>
          <div className="detail-panel">
            <h4>References</h4>
            <p>{question.referencesRaw ? <LinkifiedText text={question.referencesRaw} /> : 'References missing'}</p>
          </div>
        </div>
      ) : null}
    </article>
  );
}
