import { UploadForm } from '@/components/upload-form';
import { DocumentCard, EmptyState, MetricCard, PageHeader } from '@/components/ui';
import { listDocuments } from '@/lib/documents';

export default async function HomePage() {
  const documents = await listDocuments();
  const parsedQuestions = documents.reduce((total, document) => total + document.detectedCount, 0);
  const questionsToCheck = documents.reduce((total, document) => total + document.lowConfidenceCount, 0);
  const documentsToCheck = documents.filter((document) => document.status === 'needs_review').length;
  const latest = documents[0];

  return (
    <div className="page-stack">
      <PageHeader
        eyebrow="Local-first exam prep"
        title="Azure Exam PDF Trainer"
        description="Parse local study PDFs into reviewable questions, then practice from the cleanest results."
      />

      <section className="metrics-grid" aria-label="Document inventory summary">
        <MetricCard label="Total documents" value={documents.length} hint="PDFs saved locally" />
        <MetricCard label="Parsed questions" value={parsedQuestions} hint="Detected across documents" variant="success" />
        <MetricCard label="Questions to check" value={questionsToCheck} hint="Low-confidence questions only" variant={questionsToCheck > 0 ? 'warning' : 'success'} />
        <MetricCard label="Documents to check" value={documentsToCheck} hint="Documents marked review suggested" variant={documentsToCheck > 0 ? 'warning' : 'success'} />
        <MetricCard label="Latest parse" value={latest ? latest.status.replaceAll('_', ' ') : 'None'} hint={latest ? latest.title : 'Upload a PDF to start'} />
      </section>

      <UploadForm />

      <section className="section-stack" aria-labelledby="recent-documents-title">
        <div className="section-title-row">
          <div>
            <h2 id="recent-documents-title">Recent documents</h2>
            <p className="muted">Review parser quality before trusting questions in practice.</p>
          </div>
        </div>

        {documents.length === 0 ? (
          <EmptyState
            title="No PDFs parsed yet"
            body="Upload a study or exam PDF to extract questions for review."
          />
        ) : (
          <div className="document-grid">
            {documents.map((document) => <DocumentCard key={document.id} document={document} />)}
          </div>
        )}
      </section>
    </div>
  );
}
