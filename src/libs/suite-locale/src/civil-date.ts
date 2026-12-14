/**
 * Fechas civiles `AAAA-MM-DD` (una ETD, un vencimiento): sin zona horaria, todo en UTC para que un día no se corra por el
 * desfase de Lima. Una fecha civil no es un instante.
 */
export interface CivilDay {
  readonly year: number;
  /** 1 a 12. */
  readonly month: number;
  readonly day: number;
}

const ISO_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `AAAA-MM-DD` que existe en el calendario; si no, `null` (`2026-02-30` no existe). */
export function readIsoDate(value: string): CivilDay | null {
  const parts = ISO_PATTERN.exec(value);
  if (parts === null) return null;
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? { year, month, day } : null;
}

export function toIsoDate({ year, month, day }: CivilDay): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** `2026-10-18` → `18/10/2026`; lo que no es una fecha válida se muestra tal como se escribió. */
export function displayDate(value: string): string {
  const date = readIsoDate(value);
  return date === null ? value : `${String(date.day).padStart(2, '0')}/${String(date.month).padStart(2, '0')}/${date.year}`;
}
