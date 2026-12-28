import Link from 'next/link';
import { Icon } from '@/components/ui';
import type { librarySummary } from '@/lib/catalog';

type Summaries = Awaited<ReturnType<typeof librarySummary>>['banks'];

export function Banks({ banks }: { banks: Summaries }) {
  if (!banks.length) return null;
  return <section className="library" aria-labelledby="bank-title">
    <div className="section-title"><h2 id="bank-title">Banco de preguntas</h2></div>
    <div className="bank-list">
      {banks.map(bank => <article key={bank.id} className="sheet bank-row">
        <div className="bank-title">
          <span className="kicker">{bank.documents} PDF · {bank.count} {bank.count === 1 ? 'registro' : 'registros'}</span>
          <h3>{bank.title}</h3>
        </div>
        <div className="bank-metrics">
          <div><strong>{bank.uniqueCount}</strong><span>{bank.uniqueCount === 1 ? 'Única con nota' : 'Únicas con nota'}</span></div>
          <div><strong>{bank.review}</strong><span>{bank.review === 1 ? 'Registro sin nota' : 'Registros sin nota'}</span></div>
          <div><strong>{bank.conflicts}</strong><span>{bank.conflicts === 1 ? 'Conflicto' : 'Conflictos'}</span></div>
        </div>
        {bank.uniqueCount > 0 ? <Link className="button primary" href={'/practice?documentId='+bank.id} prefetch={false}>
          Practicar banco <Icon name="play" size={17} />
        </Link> : <a className="button secondary" href="#library-title">Ver documentos</a>}
        <details><summary>Cómo se cuentan</summary>
          <p>Hay {bank.groups} {bank.groups === 1 ? 'combinación' : 'combinaciones'} de enunciado y opciones en este grupo. Las copias con solución compatible cuentan una vez en la práctica. Las discrepancias quedan sin nota hasta que las revises.</p>
          {!!bank.linked && <p>{bank.linked} {bank.linked === 1 ? 'registro usa una respuesta vinculada' : 'registros usan respuestas vinculadas'} a otro PDF.</p>}
        </details>
      </article>)}
    </div>
  </section>;
}
