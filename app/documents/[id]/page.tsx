import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/ui';
import { Study } from '@/components/study';
import { getDocument } from '@/lib/documents';
import { studyQuestion, canGrade } from '@/lib/study';

export const metadata = { title: 'Repaso' };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const document = await getDocument(id);
  if (!document) notFound();

  const questions = document.questions.map(studyQuestion);
  const graded = questions.filter(canGrade).length;
  const skipped = document.notes?.match(/Pages without readable text: (\d+)/)?.[1];

  return (
    <div className="reading">
      <Link href="/" className="text-button back"><Icon name="left" size={17} /> Biblioteca</Link>
      <div className="heading">
        <div>
          <h1>{document.title}</h1>
          <p>{questions.length} {questions.length === 1 ? 'pregunta' : 'preguntas'} · {graded} con nota · {questions.length - graded} para revisar</p>
        </div>
        {!!graded && <Link className="button secondary" href={`/practice?documentId=${id}`}><Icon name="play" size={18} /> Practicar</Link>}
      </div>
      {document.conflicts > 0 && (
        <p className="note"><Icon name="info" />
          <span>{document.conflicts === 1 ? 'Una pregunta tiene' : `${document.conflicts} preguntas tienen`} soluciones distintas en otros PDF.
            {' '}Usa el filtro «En conflicto» para revisarlas sin nota.</span>
        </p>
      )}
      {skipped && <p className="note"><Icon name="info"/> {skipped === '1' ? 'No se pudo leer una página.' : `No se pudieron leer ${skipped} páginas.`} Prueba con un PDF más corto o más nítido.</p>}
      {questions.length ? (
        <Study key={id} documentId={id} pages={document.pageCount ?? 0} questions={questions} storageKey={`review-v1:${id}`} />
      ) : (
        <section className="sheet empty"><h2>Sin preguntas disponibles</h2><p>Prueba con un PDF que tenga preguntas numeradas.</p><Link className="button primary" href="/">Elegir PDF</Link></section>
      )}
    </div>
  );
}
