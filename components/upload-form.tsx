'use client';

import { useState } from 'react';

export function UploadForm() {
  const [status, setStatus] = useState<string>('');

  async function handleSubmit(formData: FormData) {
    setStatus('Uploading and parsing...');
    const response = await fetch('/api/documents/upload', {
      method: 'POST',
      body: formData,
    });

    if (!response.ok) {
      const error = await response.text();
      setStatus(`Failed: ${error}`);
      return;
    }

    const payload = (await response.json()) as { documentId: string; title: string };
    setStatus(`Parsed ${payload.title}. Open document ${payload.documentId} below.`);
    window.location.reload();
  }

  return (
    <form
      className="card grid"
      action={handleSubmit}
      style={{ marginBottom: 20 }}
    >
      <div>
        <h2 style={{ marginTop: 0 }}>Upload a PDF</h2>
        <p className="muted">Only local user-provided PDFs. OCR remains disabled for this MVP.</p>
      </div>
      <label className="grid">
        <span>Exam code</span>
        <input name="examCode" placeholder="AZ-104" style={{ padding: 12, borderRadius: 12, border: '1px solid #cbd5e1' }} />
      </label>
      <label className="grid">
        <span>PDF file</span>
        <input name="file" type="file" accept="application/pdf" required />
      </label>
      <button type="submit" style={{ width: 'fit-content', padding: '12px 16px', borderRadius: 12, border: 0, background: '#2563eb', color: 'white', fontWeight: 700 }}>
        Parse PDF
      </button>
      {status ? <p className="muted">{status}</p> : null}
    </form>
  );
}
