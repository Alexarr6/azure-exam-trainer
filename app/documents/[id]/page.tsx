import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Callout,
  EmptyState,
  PageHeader,
  StatusBadge,
  formatDate,
  prettifyStatus,
  questionStats,
  statusVariant,
} from '@/components/ui';
import { QuestionReviewList } from '@/components/question-review';
import { getDocument } from '@/lib/documents';

export default async function DocumentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const document = await getDocument(id);

  if (!document) {
    notFound();
  }

  const stats = questionStats(document.questions);
  const notes = document.notes?.split('\n').map((note) => note.trim()).filter(Boolean) ?? [];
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
            <StatusBadge label={`${document.questions.length} questions`} variant="info" />
            <StatusBadge label={prettifyStatus(document.status)} variant={statusVariant(document.status)} />
            {document.examCode ? <StatusBadge label={document.examCode} variant="info" /> : null}
            <span>Updated {formatDate(document.updatedAt)}</span>
          </>
        )}
        actions={hasQuestions ? <Link className="button button-primary" href={`/practice?documentId=${document.id}`}>Open practice hub</Link> : null}
      />

      {document.status === 'parse_failed' ? (
        <Callout title="Parse failed" variant="error" role="alert">
          <p>{document.notes ?? 'The document was saved, but questions could not be extracted.'}</p>
        </Callout>
      ) : null}

      {notes.length > 0 && document.status !== 'parse_failed' ? (
        <details className="parser-notes-disclosure">
          <summary>Parser notes</summary>
          <ul className="compact-list">
            {notes.map((note) => <li key={note}>{note}</li>)}
          </ul>
        </details>
      ) : null}

      {hasQuestions ? (
        <div className="document-summary-strip" aria-label="Compact parser summary">
          {stats.reviewNeeded > 0 ? <StatusBadge label={`${stats.reviewNeeded} need review`} variant="warning" /> : null}
          {document.lowConfidenceCount > 0 ? <StatusBadge label={`${document.lowConfidenceCount} low confidence`} variant="warning" /> : null}
          {stats.missingAnswers > 0 ? <StatusBadge label={`${stats.missingAnswers} missing answer`} variant="error" /> : null}
          {stats.missingReferences > 0 ? <StatusBadge label={`${stats.missingReferences} missing refs`} variant="warning" /> : null}
        </div>
      ) : null}

      {!hasQuestions ? (
        <EmptyState
          title="No questions detected"
          body="The parser completed without extracting questions. Review parser notes or reparse with a cleaner PDF."
          action={<Link className="button button-secondary" href="/">Back to documents</Link>}
        />
      ) : (
        <QuestionReviewList questions={document.questions} />
      )}
    </div>
  );
}
