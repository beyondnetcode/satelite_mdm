/** La zona horaria de toda fecha y hora de la suite (RNF-013): una sola constante, nunca el literal. */
export const LIMA = 'America/Lima';

const MINUTE_MS = 60 * 1000;

const offsetFormat = new Intl.DateTimeFormat('en-US', { timeZone: LIMA, timeZoneName: 'longOffset' });

/**
 * El desfase de Lima respecto de UTC en el instante `utcMs`, en minutos (`-300` es UTC-5). Sale de la base de zonas del
 * entorno (IANA, por `Intl`), no de un literal: si Lima cambia de regla, cambia con la base y no con el código.
 */
function limaOffsetMinutes(utcMs: number): number {
  const name = offsetFormat.formatToParts(utcMs).find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
  // `longOffset` da «GMT-05:00», o «GMT» a secas cuando el desfase es cero.
  const parts = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name);
  if (parts === null) return 0;
  const minutes = Number(parts[2]) * 60 + Number(parts[3]);
  return parts[1] === '-' ? -minutes : minutes;
}

/** `-300` → `-05:00`; `0` → `+00:00` (RFC 3339 con desfase numérico, nunca `Z`: es una hora de Lima). */
function offsetText(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  const absolute = Math.abs(minutes);
  return `${sign}${String(Math.floor(absolute / 60)).padStart(2, '0')}:${String(absolute % 60).padStart(2, '0')}`;
}

const wallFormat = new Intl.DateTimeFormat('en-CA', { timeZone: LIMA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** Fecha (`AAAA-MM-DD`) y hora (`hh:mm`) de pared de Lima en el instante `now`; por omisión, el del navegador. */
export function nowInLima(now: Date = new Date()): { readonly date: string; readonly time: string } {
  const parts = wallFormat.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find((item) => item.type === type)?.value ?? '00';
  return { date: `${part('year')}-${part('month')}-${part('day')}`, time: `${part('hour')}:${part('minute')}` };
}

/**
 * El instante RFC 3339 de una fecha (`AAAA-MM-DD`) y una hora (`hh:mm`) de LIMA, con el desfase que Lima tiene en ESE momento
 * (`2026-10-24T14:00:00-05:00`). No valida: quien llama ya comprobó la fecha y la hora. El desfase se calcula en dos pasos —el
 * de la hora leída como UTC y el de la hora corregida—, como se resuelve una hora de pared con una zona IANA.
 */
export function limaInstant(date: string, time: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const [hour = 0, minute = 0] = time.split(':').map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const first = limaOffsetMinutes(wall);
  const offset = limaOffsetMinutes(wall - first * MINUTE_MS);
  return `${date}T${time}:00${offsetText(offset)}`;
}
