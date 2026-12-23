import { formatDate, formatTime, localDay, pick } from '@suite/ui';
import type { Notification } from '@suite/contracts';

/**
 * Agrupación por fecha (anexo A1 §10.3): «Hoy», «Ayer» y después la fecha, siempre por el día de quien mira la pantalla: el de la zona de
 * su navegador (D-061 de `satelite_ssm`), no el de UTC ni el de un país fijo.
 */

/** `AAAA-MM-DD` del día local de un instante. */
export function dayKey(instantMs: number): string {
  return localDay(new Date(instantMs));
}

/** El día anterior por calendario: con horario de verano, un día no siempre dura 24 horas. */
function dayBefore(nowMs: number): number {
  const now = new Date(nowMs);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
}

export function dayLabel(instant: string, nowMs: number): string {
  const day = dayKey(Date.parse(instant));
  if (day === dayKey(nowMs)) return pick({ es: 'Hoy', en: 'Today' });
  if (day === dayKey(dayBefore(nowMs))) return pick({ es: 'Ayer', en: 'Yesterday' });
  return formatDate(instant);
}

/** La hora local, para `<time>`. */
export function shortTime(instant: string): string {
  return formatTime(instant);
}

export interface NotificationGroup {
  readonly key: string;
  readonly label: string;
  readonly items: readonly Notification[];
}

/** Agrupa conservando el orden recibido (más reciente arriba): cada día es un grupo contiguo. */
export function groupByDate(items: readonly Notification[], nowMs: number): NotificationGroup[] {
  const groups: Array<{ key: string; label: string; items: Notification[] }> = [];
  for (const item of items) {
    const key = dayKey(Date.parse(item.createdAt));
    const current = groups.at(-1);
    if (current?.key === key) current.items.push(item);
    else groups.push({ key, label: dayLabel(item.createdAt, nowMs), items: [item] });
  }
  return groups;
}
