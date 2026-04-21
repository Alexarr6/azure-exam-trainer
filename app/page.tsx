import Link from 'next/link';
import { UploadForm } from '@/components/upload-form';
import { listDocuments } from '@/lib/documents';

export default async function HomePage() {
  const documents = await listDocuments();

  return (
    <div className="grid">
      <section className="card">
        <h1 style={{ marginTop: 0 }}>Azure Exam PDF Trainer</h1>
        <p className="muted">
          Local-first ingestion for Azure study PDFs. The parser uses PyMuPDF text extraction and stores normalized questions in SQLite.
        </p>
      </section>

      <UploadForm />

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Recent documents</h2>
        <div className="grid">
          {documents.length === 0 ? <p className="muted">No documents parsed yet.</p> : null}
          {documents.map((document) => (
            <Link key={document.id} href={`/documents/${document.id}`} className="card" style={{ border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700 }}>{document.title}</div>
                  <div className="muted">{document.fileName}</div>
                </div>
                <span className="badge">{document.status}</span>
              </div>
              <p className="muted" style={{ marginBottom: 0 }}>
                {document.detectedCount} questions, {document.lowConfidenceCount} low-confidence
              </p>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
