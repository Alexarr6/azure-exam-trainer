import { createPracticeSession, listDocuments } from '@/lib/documents';

export default async function PracticePage({ searchParams }: { searchParams?: Promise<{ documentId?: string }> }) {
  const resolved = searchParams ? await searchParams : {};
  const documents = await listDocuments();
  const activeDocumentId = resolved.documentId ?? documents[0]?.id;
  const practice = activeDocumentId ? await createPracticeSession(activeDocumentId) : null;

  return (
    <div className="grid">
      <section className="card">
        <h1 style={{ marginTop: 0 }}>Practice hub</h1>
        <p className="muted">MVP session builder from parsed local questions.</p>
        <form>
          <select name="documentId" defaultValue={activeDocumentId} style={{ padding: 12, borderRadius: 12, border: '1px solid #cbd5e1' }}>
            {documents.map((document) => (
              <option key={document.id} value={document.id}>{document.title}</option>
            ))}
          </select>
          <button type="submit" style={{ marginLeft: 12, padding: '12px 16px', borderRadius: 12, border: 0, background: '#2563eb', color: 'white' }}>Load</button>
        </form>
      </section>

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Session preview</h2>
        {!practice ? <p className="muted">No approved documents available.</p> : null}
        {practice ? (
          <>
            <p className="muted">Session {practice.session.id} · {practice.questions.length} questions</p>
            <div className="grid">
              {practice.questions.map((question) => (
                <div key={question.id} style={{ border: '1px solid #e2e8f0', padding: 12, borderRadius: 12 }}>
                  <strong>{question.questionText}</strong>
                  <ul>
                    {question.options.map((option) => (
                      <li key={option.id}>{option.label}. {option.text}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}
