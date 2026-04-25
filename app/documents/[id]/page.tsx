import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Callout,
  EmptyState,
  MetricCard,
  PageHeader,
  QuestionCard,
  StatusBadge,
  formatDate,
  getQuestionWarnings,
  questionStats,
  statusVariant,
  prettifyStatus,
} from '@/components/ui';
import { getDocument } from '@/lib/documents';

const filters = [
  { id: 'all', label: 'All' },
  { id: 'review', label: 'Needs review' },
  { id: 'low-confidence', label: 'Low confidence' },
  { id: 'missing-answer', label: 'Missing answer' },
  { id: 'missing-references', label: 'Missing references' },
] as const;

type FilterId = (typeof filters)[number]['id'];

function matchesFilter(question: NonNullable<Awaited<ReturnType<typeof getDocument>>>['questions'][number], filter: FilterId) {
  const warnings = getQuestionWarnings(question);
  if (filter === 'all') return true;
  if (filter === 'review') return warnings.length > 0;
  if (filter === 'low-confidence') return question.parseConfidence < 0.8;
  if (filter === 'missing-answer') return !question.finalAnswer?.trim();
  if (filter === 'missing-references') return warnings.some((warning) => warning.label === 'Missing references');
  return true;
}

export default async function DocumentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ filter?: string }>;
}) {
  const { id } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const activeFilter = filters.some((filter) => filter.id === resolvedSearchParams.filter) ? resolvedSearchParams.filter as FilterId : 'all';
  const document = await getDocument(id);

  if (!document) {
    notFound();
  }

  const stats = questionStats(document.questions);
  const visibleQuestions = document.questions.filter((question) => matchesFilter(question, activeFilter));
  const notes = document.notes?.split('\n').filter(Boolean) ?? [];
  const hasQuestions = document.questions.length > 0;

  return (
    <div className="page-stack">
      <Link className="back-link" href="/">← Documents</Link>

      <PageHeader
        eyebrow="Document review"
        title={document.title}
        description={document.fileName}
        meta={(
          <>
            <StatusBadge label={prettifyStatus(document.status)} variant={statusVariant(document.status)} />
            {document.examCode ? <StatusBadge label={document.examCode} variant="info" /> : null}
            <span>Updated {formatDate(document.updatedAt)}</span>
          </>
        )}
        actions={hasQuestions ? <Link className="button button-primary" href={`/practice?documentId=${document.id}`}>Open practice hub</Link> : null}
      />

      {document.status === 'parse_failed' ? (
        <Callout title="Parse failed" variant="error">
          <p>{document.notes ?? 'The document was saved, but questions could not be extracted.'}</p>
        </Callout>
      ) : null}

      {notes.length > 0 && document.status !== 'parse_failed' ? (
        <Callout title="Document warnings" variant="warning">
          <ul className="compact-list">
            {notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </Callout>
      ) : null}

      <section className="metrics-grid" aria-label="Document quality summary">
        <MetricCard label="Pages" value={document.pageCount ?? 'n/a'} hint="Detected by parser" />
        <MetricCard label="Detected questions" value={document.detectedCount || document.questions.length} hint={`${document.questions.length} stored`} />
        <MetricCard label="High confidence" value={stats.highConfidence} hint="≥80% and not marked review" variant="success" />
        <MetricCard label="Needs review" value={stats.reviewNeeded} hint="Confidence or missing-data warnings" variant={stats.reviewNeeded > 0 ? 'warning' : 'success'} />
        <MetricCard label="Missing answers" value={stats.missingAnswers} variant={stats.missingAnswers > 0 ? 'error' : 'success'} />
        <MetricCard label="Missing references" value={stats.missingReferences} variant={stats.missingReferences > 0 ? 'warning' : 'success'} />
        <MetricCard label="Missing explanations" value={stats.missingExplanations} variant={stats.missingExplanations > 0 ? 'warning' : 'success'} />
        <MetricCard label="Parser version" value={document.parserVersion ?? 'n/a'} />
      </section>

      {!hasQuestions ? (
        <EmptyState
          title="No questions detected"
          body="The parser completed without extracting questions. Review document warnings or reparse with a cleaner PDF."
          action={<Link className="button button-secondary" href="/">Back to documents</Link>}
        />
      ) : (
        <section className="section-stack" aria-labelledby="questions-title">
          <div className="section-title-row">
            <div>
              <h2 id="questions-title">Questions</h2>
              <p className="muted">Long stems stay readable; warnings show what needs human review before practice.</p>
            </div>
          </div>

          <nav className="filter-row" aria-label="Question filters">
            {filters.map((filter) => (
              <Link
                key={filter.id}
                href={filter.id === 'all' ? `/documents/${document.id}` : `/documents/${document.id}?filter=${filter.id}`}
                className={activeFilter === filter.id ? 'filter-pill filter-pill-active' : 'filter-pill'}
                aria-current={activeFilter === filter.id ? 'page' : undefined}
              >
                {filter.label}
              </Link>
            ))}
          </nav>

          {visibleQuestions.length === 0 ? (
            <EmptyState title="No questions match this filter" body="Try a different review filter to inspect the rest of the document." />
          ) : (
            <div className="question-list">
              {visibleQuestions.map((question) => <QuestionCard key={question.id} question={question} />)}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
