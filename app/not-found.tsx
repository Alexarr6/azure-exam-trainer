import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="sheet empty">
      <h1>Documento no encontrado</h1>
      <p>Elige uno de los documentos guardados en la biblioteca.</p>
      <Link className="button primary" href="/">Ver biblioteca</Link>
    </section>
  );
}
