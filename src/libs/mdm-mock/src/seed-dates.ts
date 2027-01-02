import { civilDateIn } from '@mdm/contracts';

/*
 * FECHAS FUTURAS DE LA SEMILLA (G-799): lo «programado» de los datos de ejemplo se cuenta desde el día en que se crea el almacén.
 * Con una fecha fija, el ejemplo pasaba a vigente al llegar ese día y la demostración perdía el estado «Programada».
 */

/** Empieza un día 1, cuando ya pasaron al menos estos meses desde hoy. */
export interface FutureStart {
  readonly startsInMonths: number;
}

/** Fecha de la semilla: fija (`AAAA-MM-DD`) o contada desde hoy. */
export type SeedDate = string | FutureStart;

/**
 * La fecha que se guarda. La contada desde hoy cae siempre en un día 1 y deja al menos un mes de margen: así no vence con la
 * pestaña abierta ni cambia de estado por la zona horaria del tenant.
 */
export function seedDate(date: SeedDate): string {
  if (typeof date === 'string') return date;
  const today = new Date(`${civilDateIn(null)}T00:00:00Z`);
  return new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + date.startsInMonths + 1, 1)).toISOString().slice(0, 10);
}
