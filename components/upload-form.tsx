'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Callout } from '@/components/ui';

type UploadState =
  | { kind: 'idle' }
  | { kind: 'success'; documentId: string; title: string }
  | { kind: 'error'; message: string };

export function UploadForm() {
  const [state, setState] = useState<UploadState>({ kind: 'idle' });
  const [isPending, setIsPending] = useState(false);

  async function handleSubmit(formData: FormData) {
    setState({ kind: 'idle' });
    setIsPending(true);

    try {
      const response = await fetch('/api/documents/upload', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const error = await response.text();
        setState({ kind: 'error', message: error || 'The upload or parse request failed.' });
        return;
      }

      const payload = (await response.json()) as { documentId: string; title: string };
      setState({ kind: 'success', documentId: payload.documentId, title: payload.title });
    } catch (error) {
      setState({ kind: 'error', message: error instanceof Error ? error.message : 'The upload or parse request failed.' });
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form className="card ingest-panel" action={handleSubmit}>
      <div className="card-heading-row">
        <div>
          <p className="eyebrow">Upload → Parse → Review → Practice</p>
          <h2>Parse a PDF</h2>
          <p className="muted">Only local user-provided PDFs. Long documents can take a moment.</p>
        </div>
      </div>

      <div className="form-grid">
        <label className="field">
          <span>Exam code</span>
          <input name="examCode" placeholder="AZ-104" autoComplete="off" />
          <small>Optional, e.g. AZ-104</small>
        </label>
        <label className="field">
          <span>PDF file</span>
          <input name="file" type="file" accept="application/pdf" required />
          <small>Upload a PDF study guide or exam export.</small>
        </label>
      </div>

      <div className="action-row">
        <button className="button button-primary" type="submit" disabled={isPending}>
          {isPending ? 'Parsing…' : 'Parse PDF'}
        </button>
        {isPending ? <p className="muted">Uploading and parsing. This can take a moment for long PDFs.</p> : null}
      </div>

      {state.kind === 'success' ? (
        <Callout
          title={`Parsed “${state.title}”.`}
          variant="success"
          actions={<Link className="button button-secondary" href={`/documents/${state.documentId}`}>Review questions</Link>}
        />
      ) : null}

      {state.kind === 'error' ? (
        <Callout title="Parse failed" variant="error" role="alert">
          <p>The upload or parse request failed.</p>
          <pre>{state.message}</pre>
        </Callout>
      ) : null}
    </form>
  );
}
