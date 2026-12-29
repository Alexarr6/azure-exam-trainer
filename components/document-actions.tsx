'use client';

import { useId, useRef, useState } from 'react';
import { archiveDocument, refreshReading } from '@/app/documents/edit';
import { Icon } from '@/components/ui';

type Source = { id: string; title: string; stamp: string };
type Action = 'archive' | 'restore' | 'read';
const names = { archive: 'Mover a la papelera', restore: 'Restaurar', read: 'Reindexar' };
const details = {
  archive: 'Saldrá de la biblioteca, del repaso y de los bancos. Podrás restaurarlo con su PDF, grupo y correcciones.',
  restore: 'Volverá a la biblioteca y a su grupo con la misma lectura. Después podrás reindexarlo si quieres.',
  read: 'Se volverá a leer solo este PDF. Si no podemos conservar tus correcciones, mantendremos la lectura anterior.',
};

export function DocumentActions({ source, archived, onDone }: {
  source: Source; archived?: boolean; onDone: (message:string) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [action, setAction] = useState<Action>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(operation: Action) {
    if (busy) return;
    setBusy(true);
    setMessage(operation === 'read' ? 'Leyendo el PDF. Deja abierta esta pestaña.' : 'Guardando…');
    const {id, stamp} = source;
    const result = await (operation === 'read' ? refreshReading(id, stamp)
      : archiveDocument(id, stamp, operation === 'archive')).catch(() => 'error');
    setBusy(false);
    if (result === 'ok') {
      dialog.current?.close();
      onDone(source.title + (operation === 'archive' ? ' se ha movido a la papelera.' :
        operation === 'restore' ? ' se ha restaurado.' : ' se ha reindexado.'));
      return;
    }
    setMessage(result === 'busy' ? 'Hay otra lectura en curso. Inténtalo en un momento.'
      : result === 'changed' ? 'No se pudo verificar el PDF o conservar tus correcciones. Se mantiene la lectura anterior.'
      : result === 'stale' ? 'El documento ha cambiado. Actualiza la página e inténtalo de nuevo.'
      : 'No se pudo completar la operación. Vuelve a intentarlo.');
  }

  return <>
    <button className={archived ? 'button secondary' : 'square'} type="button" aria-haspopup="dialog"
      aria-label={(archived ? 'Restaurar ' : 'Gestionar ') + source.title} onClick={() => {
        setAction(archived ? 'restore' : undefined);
        setMessage('');
        dialog.current?.showModal();
      }}>{archived ? 'Restaurar' : <Icon name="more" />}</button>
    <dialog ref={dialog} className="document-actions" aria-labelledby={title} onCancel={e => { if (busy) e.preventDefault(); }}>
      <div className="q-meta"><span className="kicker">{action ? names[action] : 'Gestionar documento'}</span>
        <button type="button" className="square" aria-label="Cerrar" disabled={busy} onClick={() => dialog.current?.close()}><Icon name="close"/></button>
      </div>
      <h2 id={title}>{source.title}</h2>
      {!action ? <div className="document-operations">
        <button type="button" onClick={() => setAction('read')}><Icon name="reset"/> Reindexar <Icon name="next" /></button>
        <button type="button" className="remove" onClick={() => setAction('archive')}><Icon name="trash"/> Mover a la papelera <Icon name="next" /></button>
      </div> : <>
        <p>{details[action]}</p>
        <div className="actions">
          <button type="button" className="button secondary" onClick={() => dialog.current?.close()} disabled={busy}>Cancelar</button>
          <button type="button" className={'button ' + (action === 'archive' ? 'danger' : 'primary')}
            disabled={busy} onClick={() => submit(action)}>{names[action]}</button>
        </div>
        {message && <p role="status">{message}</p>}
      </>}
    </dialog>
  </>;
}
