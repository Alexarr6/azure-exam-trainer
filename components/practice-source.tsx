'use client';

import { useState } from 'react';
import { formats, formatNames, practiceFormat, type FormatCounts } from '@/lib/formats';

type Source = { id: string; title: string; uniqueCount: number; formats: FormatCounts };

export function PracticeSource({ banks, documents, initialId, initialFormat }: {
  banks: Source[]; documents: Source[]; initialId: string; initialFormat: string;
}) {
  const [id, setId] = useState(initialId);
  const [filter, setFilter] = useState(() => practiceFormat(initialFormat));
  const sources = [...banks, ...documents];
  const selected = sources.find(item => item.id === id) ?? sources[0];
  const available = formats.filter(format => selected.formats[format]);
  const active = filter !== 'all' && selected.formats[filter] ? filter : 'all';
  const options = (items: Source[]) => items.map(item =>
    <option key={item.id} value={item.id}>{item.title} · {item.uniqueCount} con nota</option>);

  return <>
    <label>Banco o documento
      <select name="documentId" value={selected.id} onChange={event => {
        setId(event.target.value);
        setFilter('all');
      }}>
        {!!banks.length && <optgroup label="Bancos">{options(banks)}</optgroup>}
        {!!documents.length && <optgroup label="Documentos">{options(documents)}</optgroup>}
      </select>
    </label>
    <label>Tipo de pregunta
      <select name="format" value={active} onChange={event => setFilter(practiceFormat(event.target.value))}>
        <option value="all">Todos los tipos · {selected.uniqueCount}</option>
        {available.map(format => <option key={format} value={format}>{formatNames[format]} · {selected.formats[format]}</option>)}
      </select>
    </label>
  </>;
}
