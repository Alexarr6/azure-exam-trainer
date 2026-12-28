import { z } from 'zod';

const unit = z.number().finite().min(0).max(1);
export const zoneSchema = z.tuple([unit, unit, unit, unit])
  .refine(([left, top, right, bottom]) => right > left && bottom > top);
export type Zone = z.infer<typeof zoneSchema>;

const coordinate = z.number().finite().min(0).max(2000);
const region = z.object({
  page: z.number().int().min(1).max(1500),
  top: coordinate, bottom: coordinate, left: coordinate, right: coordinate,
}).strict().refine(area => area.bottom > area.top + 5 && area.right > area.left + 5);

export const activitySchema = z.object({
  kind: z.enum(['image', 'grid', 'menu', 'match', 'subset', 'sequence']),
  blank: region, solved: region.optional(),
  sketch: z.string().regex(/^[0-9a-f]{768}$/).optional(),
  slots: z.array(z.array(zoneSchema).min(1).max(10)).max(24),
  keys: z.array(z.number().int().min(0).max(9)).max(24),
  cards: z.array(zoneSchema).max(10),
}).strict().refine(({ kind, slots, cards, solved, keys }) => {
  if (kind === 'image') return !slots.length && !cards.length && !keys.length;
  if (!slots.length || (keys.length && (!solved || slots.length !== keys.length))) return false;
  if (kind === 'grid' || kind === 'menu') {
    return !cards.length && slots.every((line, i) => line.length >= 2 &&
      (kind === 'menu' || line.length === slots[0].length) && (!keys.length || keys[i] < line.length));
  }
  return cards.length >= 2 && slots.every(line => line.length === 1) &&
    keys.every(k => k < cards.length) && (kind === 'match' || new Set(keys).size === keys.length);
});

export type Activity = z.infer<typeof activitySchema>;

export function storedActivity(reasons: unknown) {
  if (!Array.isArray(reasons)) return;
  const entry = reasons.find(r => r?.code === 'graphic-exercise');
  if (entry) return activitySchema.safeParse(entry.activity).data;
}

export function optionCount(activity: Activity, index: number) {
  return activity.cards.length || activity.slots[index]?.length || 0;
}

export function destinationName(activity: Activity, index: number) {
  const name = { grid: 'Fila', menu: 'Lista', match: 'Destino', sequence: 'Paso', subset: 'Selección', image: 'Zona' }[activity.kind];
  return name + ' ' + (index + 1);
}

export function optionName(activity: Activity, index: number) {
  return (activity.cards.length ? 'Tarjeta' : activity.kind === 'grid' ? 'Columna' : 'Opción') + ' ' + (index + 1);
}

export function formKind(activity: Activity) {
  if (activity.kind === 'grid' || activity.kind === 'menu') return 'table';
  if (activity.kind === 'sequence' && activity.slots.length === activity.cards.length) return 'order';
  if (activity.cards.length && activity.kind !== 'subset') return 'match';
  return 'choice';
}

export function distinctZones(zones: Zone[]) {
  return zones.every(([left, top, right, bottom], i) => right - left >= 0.015 && bottom - top >= 0.015 &&
    zones.slice(0, i).every(([x, y, x2, y2]) => right <= x || left >= x2 || bottom <= y || top >= y2));
}
