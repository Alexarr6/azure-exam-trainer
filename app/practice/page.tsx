import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import Form from 'next/form';
import { Resume } from '@/components/resume';
import { practiceOrder, selectPractice } from '@/lib/practice';
import { Icon } from '@/components/ui';
import { Study } from '@/components/study';
import { getDocument, listDocuments } from '@/lib/documents';
import { canGrade, studyQuestion } from '@/lib/study';
import { exampleQuestions } from '@/lib/example';

export const metadata = { title: 'Práctica' };

type Search = { documentId?: string; demo?: string; size?: string; order?: string; start?: string };

export default async function PracticePage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const example = params.demo === '1';
  const id = typeof params.documentId === 'string' ? params.documentId : '';
  const session = example || params.start === '1';

  if (!session) {
    const documents = await listDocuments();
    const available = documents.filter(doc => doc.detectedCount > doc.lowConfidenceCount);
    const selected = available.find(doc => doc.id === id) || available[0];
    const seed = randomUUID();
    return (
      <div className="narrow">
        <span className="kicker">Modo práctica</span>
        <h1>Prepara una sesión</h1>
        <p>Practica con las preguntas que tienen una solución identificable. Las demás siguen en el repaso del documento.</p>
        {selected ? (
          <Form className="sheet setup" action="/practice" prefetch={false}>
            <input type="hidden" name="start" value="1" />
            <Resume ids={available.map(doc => doc.id)} />
            <label>Documento
              <select name="documentId" defaultValue={selected.id}>
                {available.map(doc => <option key={doc.id} value={doc.id}>{doc.title} · {doc.detectedCount - doc.lowConfidenceCount} con nota</option>)}
              </select>
            </label>
            <label>Preguntas por sesión
              <select name="size" defaultValue="10">
                <option value="10">Hasta 10</option><option value="20">Hasta 20</option>
                <option value="50">Hasta 50</option><option value="all">Todas</option>
              </select>
            </label>
            <label>Orden de las preguntas
              <select name="order" defaultValue={seed}>
                <option value={seed}>Al azar</option>
                <option value="source">Orden del PDF</option>
              </select>
            </label>
            <button type="submit" className="button primary">Empezar <Icon name="right" /></button>
          </Form>
        ) : (
          <section className="sheet empty">
            <h2>{documents.length ? 'Tus documentos necesitan revisión' : 'Empieza con un ejemplo'}</h2>
            <p>{documents.length ? 'Puedes repasar tus PDF sin nota desde la biblioteca o probar las preguntas de ejemplo.' : 'Responde cinco preguntas sobre fundamentos de la nube o añade tu propio material.'}</p>
            <div className="actions">
              <Link className="button primary" href="/practice?demo=1">Probar ejemplo <Icon name="right" /></Link>
              <Link className="text-button" href="/">Ir a la biblioteca</Link>
            </div>
          </section>
        )}
      </div>
    );
  }

  const document = id && !example ? await getDocument(id) : null;
  const available = example ? exampleQuestions : document?.questions.map(studyQuestion).filter(canGrade) ?? [];
  const order = practiceOrder(params.order);
  const questions = example ? available : selectPractice(available, params.size, order);
  const storageKey = example ? 'example-v1' : `practice-v1:${id}:${questions.length}:${order}`;

  return (
    <div className="reading">
      <Link className="text-button back" href={document ? `/practice?documentId=${document.id}` : '/practice?setup=1'} prefetch={false}><Icon name="left" size={17} /> Sesiones</Link>
      <div className="heading">
        <div>
          <span className="kicker">{example ? 'Práctica de ejemplo' : 'Modo práctica'}</span>
          <h1>{example ? 'Fundamentos de la nube' : document?.title ?? 'Sesión no disponible'}</h1>
        </div>
      </div>
      {questions.length ? (
        <Study key={storageKey} documentId={example ? '' : id} pages={document?.pageCount ?? 0} questions={questions} storageKey={storageKey} practice />
      ) : (
        <p role="status">No hay preguntas con nota para esta sesión. <Link className="text-button" href="/">Volver a la biblioteca</Link></p>
      )}
    </div>
  );
}
