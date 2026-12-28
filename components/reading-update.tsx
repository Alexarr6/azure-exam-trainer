'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { refreshReading } from '@/app/documents/edit';

export function ReadingUpdate({ id, available }: { id: string; available: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!available && !busy) return message ? <p role="status" className="reading-success">{message}</p> : null;
  return <section className="sheet reading-update">
    <div>
      <h2>Hay una lectura más reciente</h2>
      <p>Vuelve a buscar opciones e imágenes en tu PDF. Se conservan el original y tus correcciones.</p>
    </div>
    <button className="button secondary" type="button" disabled={busy} onClick={async () => {
      setBusy(true);
      setMessage('Leyendo el PDF. Deja abierta esta pestaña.');
      const result = await refreshReading(id).catch(() => 'error');
      if (result === 'ok') router.refresh();
      setMessage(result === 'ok' ? 'Lectura actualizada.' : result === 'changed'
        ? 'No coinciden el archivo o las posiciones de las preguntas. Se ha conservado la lectura anterior.'
        : result === 'busy' ? 'Hay otra lectura en curso. Inténtalo en un momento.'
        : 'No se pudo actualizar. Se ha conservado la lectura anterior.');
      setBusy(false);
    }}>Actualizar lectura</button>
    {message && <p role="status">{message}</p>}
  </section>;
}
