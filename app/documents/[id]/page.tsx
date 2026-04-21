import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDocument } from '@/lib/documents';

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const document = await getDocument(id);

  if (!document) {
    notFound();
  }

  return (
    <div className="grid">
      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h1 style={{ marginTop: 0 }}>{document.title}</h1>
            <p className="muted">{document.fileName}</p>
          </div>
          <span className="badge">{document.status}</span>
        </div>
        <p className="muted">
          Pages: {document.pageCount ?? 'n/a'} · Questions: {document.detectedCount} · Low-confidence: {document.lowConfidenceCount}
        </p>
        <Link href="/practice">Open practice hub</Link>
      </section>

      {document.questions.map((question) => (
        <section key={question.id} className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <strong>Q{question.sourceOrdinal}</strong>
            <span className="badge">confidence {question.parseConfidence.toFixed(2)}</span>
          </div>
          <p>{question.questionText}</p>
          <div className="grid">
            {question.options.map((option) => (
              <div key={option.id} style={{ border: '1px solid #e2e8f0', padding: 12, borderRadius: 12 }}>
                <strong>{option.label}.</strong> {option.text} {option.isCorrect ? '✅' : ''}
              </div>
            ))}
          </div>
          <p><strong>Final answer:</strong> {question.finalAnswer ?? 'Not detected'}</p>
          <p><strong>Explanation:</strong> {question.explanation ?? 'Not detected'}</p>
          <p><strong>References:</strong> {question.referencesRaw ?? 'Not detected'}</p>
          <p className="muted">Source page: {question.sourcePage ?? 'n/a'} · Status: {question.reviewStatus}</p>
        </section>
      ))}
    </div>
  );
}
