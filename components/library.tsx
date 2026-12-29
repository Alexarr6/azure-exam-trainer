'use client';

import Link from 'next/link';
import { DocumentActions } from '@/components/document-actions';
import { useState } from 'react';
import { Icon } from '@/components/ui';
import type { librarySummary } from '@/lib/catalog';

type LibraryData = Pick<Awaited<ReturnType<typeof librarySummary>>, 'documents' | 'archived'>;

const date = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Madrid' });

export function Library({ documents, archived }: LibraryData) {
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const filtered = documents.filter(doc => `${doc.title} ${doc.fileName} ${doc.group}`.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <section className="library" aria-labelledby="library-title">
      <div className="section-title">
        <h2 id="library-title">Mi biblioteca{documents.length > 0 && <span className="count">{documents.length}</span>}</h2>
        {documents.length > 3 && (
          <label className="search"><Icon name="search" size={18} />
            <input type="search" aria-label="Buscar en la biblioteca" placeholder="Buscar documento" value={search} onChange={e => setSearch(e.target.value)} />
          </label>
        )}
      </div>
      {message && <p role="status" className="library-change"><Icon name="check" size={18}/>{message}</p>}
      <ul className="sheet document-list">
        {filtered.map(doc => {
          const ready = doc.uniqueCount;
          const review = `/documents/${doc.id}`;
          return (
            <li className="document-row" key={doc.id}>
              <span className="doc-icon"><Icon name="file" size={26} /></span>
              <div className="doc-copy">
                <h3><Link href={review} prefetch={false}>{doc.title}</Link></h3>
                <p>{doc.group && <>{doc.group} · </>}{doc.detectedCount} {doc.detectedCount === 1 ? 'registro' : 'registros'} · {doc.pageCount ?? 0} {doc.pageCount === 1 ? 'pág.' : 'págs.'} · {date.format(doc.createdAt)}</p>
              </div>
              <div className="readiness">
                {ready > 0 ? <span className="tag good">{ready} {ready === 1 ? 'única' : 'únicas'} con nota</span> : <span className="tag warm">Sin nota</span>}
                {doc.lowConfidenceCount > 0 && <Link href={review + '?filter=review'} prefetch={false}>{doc.lowConfidenceCount} para revisar</Link>}
                {doc.unscoredInteractive > 0 && <Link href={review + '?filter=unscored-graphic'} prefetch={false}>
                  Interactivas sin nota ({doc.unscoredInteractive})
                </Link>}
                {doc.conflicts > 0 && <Link href={review + '?filter=conflict'} prefetch={false}>{doc.conflicts} en conflicto</Link>}
              </div>
              <div className="actions">
                <Link className="button secondary" href={review} prefetch={false}>Repasar</Link>
                {ready > 0 && <Link className="button primary" href={`/practice?documentId=${doc.id}`} prefetch={false}>Practicar <Icon name="right" size={17} /></Link>}
                <DocumentActions source={doc} onDone={setMessage} />
              </div>
            </li>
          );
        })}
        {!documents.length && (
          <li className="document-row sample-row">
            <span className="doc-icon sample"><Icon name="star" size={26} /></span>
            <div className="doc-copy">
              <span className="kicker">Ejemplo · 5 preguntas</span>
              <h3>Fundamentos de la nube</h3>
              <p>Prueba el modo práctica antes de subir tu primer PDF.</p>
            </div>
            <Link href="/practice?demo=1" className="button secondary">Probar ejemplo <Icon name="right" size={18} /></Link>
          </li>
        )}
        {!filtered.length && !!documents.length && <li className="empty" role="status">No hay documentos con ese nombre.</li>}
      </ul>
      {archived.length > 0 && <details className="trash">
        <summary><Icon name="trash" size={18}/> Papelera ({archived.length}) <Icon name="next" size={16}/></summary>
        <ul className="sheet document-list">
          {archived.map(doc => <li className="document-row" key={doc.id}>
            <div className="doc-copy"><h3>{doc.title}</h3></div>
            <DocumentActions archived source={doc} onDone={text => {setMessage(text); setSearch('');}}/>
          </li>)}
        </ul>
      </details>}
      <p className="privacy"><Icon name="lock" size={15} /> Tus PDF se procesan y se guardan en este servidor privado.</p>
    </section>
  );
}
