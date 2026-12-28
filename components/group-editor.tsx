'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { changeGroup } from '@/app/documents/edit';

export function GroupEditor({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  return <details className="group-editor">
    <summary>Grupo · {name || 'Sin asignar'}</summary>
    <form onSubmit={async e=>{
      e.preventDefault();
      const value = String(new FormData(e.currentTarget).get('name') ?? '');
      setBusy(true);
      const ok = await changeGroup(id, value).catch(()=>false);
      if (ok) router.refresh();
      setMessage(ok ? 'Grupo actualizado.' : 'No se pudo cambiar el grupo.');
      setBusy(false);
    }}>
      <label>Certificación o grupo
        <input name="name" maxLength={50} defaultValue={name} placeholder="Sin asignar" />
      </label>
      <button className="button secondary" disabled={busy}>Guardar grupo</button>
      {message && <span role="status">{message}</span>}
    </form>
    <p>Se comparan las soluciones únicamente dentro del mismo grupo.</p>
  </details>;
}
