'use client';

import { useState } from 'react';
import { Figure, location } from '@/components/graphic-exercise';
import { distinctZones, type Zone } from '@/lib/activity';
import { optionLabel } from '@/lib/review';

type Point = [number, number];

export function ZoneEditor({ id, zones, onChange }: { id: string; zones: Zone[]; onChange: (value:Zone[]) => void }) {
  const [start, setStart] = useState<Point>();
  const [point, setPoint] = useState<Point>([0.5,0.5]);
  const [message,setMessage] = useState('');
  function mark([x,y]: Point) {
    if (zones.length >= 10) return;
    setMessage('');
    setPoint([x,y]);
    if (!start) return setStart([x,y]);
    const box: Zone = [Math.min(x,start[0]), Math.min(y,start[1]), Math.max(x,start[0]), Math.max(y,start[1])];
    if (!distinctZones([...zones,box])) {
      setMessage('Las zonas deben estar separadas y ocupar un área visible.');
    } else {
      onChange([...zones,box]);
    }
    setStart(undefined);
  }
  return <section className="mark-zones">
    <p>Marca las esquinas opuestas de cada zona, incluidas las opciones incorrectas. Usa dos toques o las flechas y la tecla Intro.</p>
    <Figure id={id}>
      {zones.map((box,i) => <span className="area custom-zone" key={i} style={location(box)}>{optionLabel(i)}</span>)}
      {start && <span className="pin" style={{left:start[0]*100+'%',top:start[1]*100+'%'}} />}
      <button type="button" className="marker" aria-label="Marcar esquina" disabled={zones.length>=10}
        onClick={e=>{
          const box=e.currentTarget.getBoundingClientRect();
          mark(e.detail === 0 ? point : [(e.clientX-box.x)/box.width,(e.clientY-box.y)/box.height]);
        }}
        onKeyDown={e=>{
          if (!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) return;
          e.preventDefault();
          const delta=e.shiftKey ? 0.05 : 0.01;
          const clamp=(n:number)=>Math.min(1,Math.max(0,n));
          const [x,y]=point;
          setPoint([clamp(x+(e.key==='ArrowRight' ? delta : e.key==='ArrowLeft' ? -delta : 0)),
            clamp(y+(e.key==='ArrowDown' ? delta : e.key==='ArrowUp' ? -delta : 0))]);
        }}>
        <span className="cursor" style={{left:point[0]*100+'%',top:point[1]*100+'%'}} />
      </button>
    </Figure>
    <p role="status">{message || (zones.length === 10 ? 'Has marcado diez zonas.' :
      'Zona '+optionLabel(zones.length)+' · '+(start ? 'Marca la esquina opuesta.' : 'Marca la primera esquina.'))}</p>
    <button type="button" className="text-button" disabled={!start && !zones.length}
      onClick={()=>{setMessage(''); if (start) setStart(undefined); else onChange(zones.slice(0,-1));}}>
      Deshacer última marca
    </button>
  </section>;
}
