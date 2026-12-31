import { civilDateIn } from '@mdm/contracts';

/**
 * Fechas del mock. «Vigente» se calcula contra la fecha de hoy en la zona horaria del tenant (G-731), como `mdm-api`, y las vigencias son intervalos cerrados `[desde, hasta]` con `hasta` nulo indefinido.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** Instante con milisegundos y desfase explícito, como el contrato (`2026-10-24T15:04:05.123+00:00`). */
export function isoInstant(epochMs: number): string {
  return new Date(epochMs).toISOString().replace('Z', '+00:00');
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** ¿`today` cae dentro de `[from, to]`? Las fechas ISO se comparan como texto; un `from` nulo es «no se sabe desde cuándo». */
export function isWithin(from: string | null, to: string | null, today: string): boolean {
  return (from === null || from <= today) && (to === null || today <= to);
}

/** ¿Se cruzan dos vigencias cerradas? `null` en «hasta» es indefinido. */
export function overlaps(a: { readonly from: string; readonly to: string | null }, b: { readonly from: string; readonly to: string | null }): boolean {
  return (b.to === null || a.from <= b.to) && (a.to === null || b.from <= a.to);
}

/** Reloj del mock: la fecha de hoy y el instante de cada escritura. Inyectable para las pruebas. */
export interface MockClock {
  readonly today: () => string;
  readonly now: () => string;
}

/** Reloj real con el día de esa zona; `null`, la de omisión. */
export function systemClockIn(timeZone: string | null): MockClock {
  return { today: () => civilDateIn(timeZone), now: () => isoInstant(Date.now()) };
}

/** Reloj fijo: los datos y las pruebas no cambian con el día. */
export function fixedClock(today: string): MockClock {
  return { today: () => today, now: () => `${today}T15:00:00.000+00:00` };
}
