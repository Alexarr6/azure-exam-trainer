import Link from 'next/link';
import {
  Callout,
  EmptyState,
  MetricCard,
  PageHeader,
  QuestionCard,
  StatusBadge,
  questionStats,
  statusVariant,
  prettifyStatus,
} from '@/components/ui';
import { getDocument, listDocuments } from '@/lib/documents';

export default async function PracticePage({ searchParams }: { searchParams?: Promise<{ documentId?: string }> }) {
  const resolved = searchParams ? await searchParams : {};
  const documents = await listDocuments();
  const activeDocumentId = resolved.documentId ?? documents[0]?.id;
  const activeDocument = activeDocumentId ? await getDocument(activeDocumentId) : null;
  const questions = activeDocument?.questions ?? [];
  const stats = questionStats(questions);
  const isBlocked = !activeDocument || activeDocument.status === 'parse_failed' || questions.length === 0;
  const hasReviewIssues = stats.reviewNeeded > 0 || (activeDocument?.lowConfidenceCount ?? 0) > 0;

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Preview only"
        title="Practice hub"
        description="Choose a parsed document and inspect whether it is ready for a future practice session."
      />

      <section className="card section-stack" aria-labelledby="document-selector-title">
        <div>
          <h2 id="document-selector-title">Choose document</h2>
          <p className="muted">Loading a preview does not create a practice session or write to the database.</p>
        </div>

        {documents.length === 0 ? (
          <EmptyState
            title="No practice-ready documents"
            body="Parse a PDF first, then review low-confidence questions before practicing."
            action={<Link className="button button-primary" href="/">Upload a PDF</Link>}
          />
        ) : (
          <form className="selector-form">
            <label className="field" htmlFor="documentId">
              <span>Document</span>
              <select id="documentId" name="documentId" defaultValue={activeDocumentId}>
                {documents.map((document) => (
                  <option key={document.id} value={document.id}>
                    {document.title} — {document.detectedCount} questions — {prettifyStatus(document.status)}
                  </option>
                ))}
              </select>
            </label>
            <button className="button button-primary" type="submit">Load preview</button>
          </form>
        )}
      </section>

      {activeDocument ? (
        <section className="section-stack" aria-labelledby="readiness-title">
          <div className="section-title-row">
            <div>
              <h2 id="readiness-title">Readiness</h2>
              <p className="muted">Selected document: {activeDocument.title}</p>
            </div>
            <StatusBadge label={prettifyStatus(activeDocument.status)} variant={statusVariant(activeDocument.status)} />
          </div>

          <div className="metrics-grid">
            <MetricCard label="Questions available" value={questions.length} variant={questions.length > 0 ? 'success' : 'error'} />
            <MetricCard label="Review suggested" value={stats.reviewNeeded} variant={stats.reviewNeeded > 0 ? 'warning' : 'success'} />
            <MetricCard label="Missing answers" value={stats.missingAnswers} variant={stats.missingAnswers > 0 ? 'error' : 'success'} />
            <MetricCard label="Low-confidence stored" value={activeDocument.lowConfidenceCount} variant={activeDocument.lowConfidenceCount > 0 ? 'warning' : 'success'} />
          </div>

          {isBlocked ? (
            <Callout title="Practice preview unavailable" variant="error">
              <p>This document has no usable questions or failed parsing. Review the document before practice.</p>
            </Callout>
          ) : hasReviewIssues ? (
            <Callout title="Practice is available as preview, but review these items first" variant="warning">
              <p>Some questions have low confidence, missing data, or review flags. Treat this as a QA preview, not a finished exam engine.</p>
            </Callout>
          ) : (
            <Callout title="Ready for practice preview" variant="success">
              <p>This document has enough clean questions for a credible preview.</p>
            </Callout>
          )}

          <div className="action-row">
            <button className="button button-primary" type="button" disabled>
              Start practice — coming next
            </button>
            <span className="muted">Real session creation should be a deliberate POST/server action, not a page render.</span>
            <Link className="button button-secondary" href={`/documents/${activeDocument.id}`}>Review selected document</Link>
          </div>
        </section>
      ) : null}

      <section className="section-stack" aria-labelledby="session-preview-title">
        <div className="section-title-row">
          <div>
            <h2 id="session-preview-title">Session preview</h2>
            <p className="muted">Up to 20 questions, shown without creating a practice session.</p>
          </div>
        </div>

        {!activeDocument ? (
          <EmptyState title="No document selected" body="Choose a parsed document to preview available questions." />
        ) : questions.length === 0 ? (
          <EmptyState title="No questions to preview" body="This document needs a successful parse before practice can be useful." />
        ) : (
          <div className="question-list">
            {questions.slice(0, 20).map((question) => <QuestionCard key={question.id} question={question} preview />)}
          </div>
        )}
      </section>
    </div>
  );
}
