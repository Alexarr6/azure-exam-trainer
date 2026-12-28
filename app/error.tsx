'use client';

import Link from 'next/link';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="sheet empty" role="alert">
      <h1>No se pudo abrir esta vista</h1>
      <p>Comprueba la conexión e inténtalo de nuevo.</p>
      <div className="actions">
        <button type="button" className="button primary" onClick={reset}>Reintentar</button>
        <Link className="text-button" href="/">Volver a la biblioteca</Link>
      </div>
    </section>
  );
}
