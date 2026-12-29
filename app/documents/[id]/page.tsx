import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readerVersion } from '@/lib/reading';
import { ReadingUpdate } from '@/components/reading-update';
import { GroupEditor } from '@/components/group-editor';
import { Icon } from '@/components/ui';
import { Study } from '@/components/study';
import { getDocument } from '@/lib/documents';
import { studyQuestion, canGrade } from '@/lib/study';

export const metadata = { title: 'Repaso' };

export default async function DocumentPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ item?: string; filter?: string }>;
}) {
  const { item, filter } = await searchParams;
  const { id } = await params;
  const document = await getDocument(id);
  if (!document) notFound();

  const questions = document.questions.map(studyQuestion);
  const graded = questions.filter(canGrade).length;
  const discarded = document.notes?.match(/Discarded incomplete fragments: (\d+)/)?.[1];
  const skipped = document.notes?.match(/Pages without readable text: (\d+)/)?.[1];

  return (
    <div className="reading">
      <Link href="/" className="text-button back"><Icon name="left" size={17} /> Biblioteca</Link>
      <div className="heading">
        <div>
          <h1>{document.title}</h1>
          <p>{questions.length} {questions.length === 1 ? 'registro' : 'registros'} · {document.uniqueCount} {document.uniqueCount === 1 ? 'única' : 'únicas'} con nota · {questions.length - graded} para revisar</p>
        </div>
        {!!graded && <Link className="button secondary" href={`/practice?documentId=${id}`}><Icon name="play" size={18} /> Practicar</Link>}
      </div>
      <GroupEditor id={id} name={document.group} />
      <ReadingUpdate id={id} stamp={document.stamp} available={document.version !== readerVersion} />
      {document.conflicts > 0 && (
        <p className="note"><Icon name="info" />
          <span>{document.conflicts === 1 ? 'Una pregunta tiene' : `${document.conflicts} preguntas tienen`} soluciones distintas en tu banco.
            {' '}Usa el filtro «En conflicto» para revisarlas sin nota.</span>
        </p>
      )}
      {discarded && <p className="note"><Icon name="info"/> {discarded === '1' ? 'Se omitió una pregunta cortada al final del documento.' : `Se omitieron ${discarded} fragmentos incompletos.`} El original sigue disponible.</p>}
      {skipped && <p className="note"><Icon name="info"/> {skipped === '1' ? 'No se pudo leer una página.' : `No se pudieron leer ${skipped} páginas.`} Prueba con un PDF más corto o más nítido.</p>}
      {questions.length ? (
        <Study key={[id, item, filter].join('-')} initialOrdinal={Number(item)}
          initialFilter={filter === 'conflict' || filter === 'review' || filter === 'unscored-graphic' ? filter : undefined} documentId={id} pages={document.pageCount ?? 0} questions={questions} storageKey={`review-v1:${id}`} />
      ) : (
        <section className="sheet empty"><h2>Sin preguntas disponibles</h2><p>Prueba con un PDF que tenga preguntas numeradas.</p><Link className="button primary" href="/">Elegir PDF</Link></section>
      )}
    </div>
  );
}
