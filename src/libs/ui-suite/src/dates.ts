import { LIMA, displayDate, nowInLima, readIsoDate, toIsoDate, type CivilDay } from '@suite/locale';

/*
 * La zona horaria de la suite (RNF-013), las fechas civiles `AAAA-MM-DD` y la hora de Lima viven en `@suite/locale`, sin React
 * (las usan también los contratos y el dominio); se reexportan aquí sin cambiar la API de este compartido.
 */
export { LIMA, displayDate, nowInLima, readIsoDate, toIsoDate, type CivilDay };

/** Interpreta lo escrito como `dd/mm/aaaa`; si no es una fecha válida devuelve el texto tal cual. */
export function parseTypedDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  const formatted = dateOfDigits(digits);
  if (digits.length < 8) return formatted;
  const day = Number(digits.slice(0, 2));
  const month = Number(digits.slice(2, 4));
  const year = Number(digits.slice(4, 8));
  const date = readIsoDate(toIsoDate({ year, month, day }));
  return date === null ? formatted : toIsoDate(date);
}

export function addDays(date: CivilDay, days: number): CivilDay {
  const d = new Date(Date.UTC(date.year, date.month - 1, date.day + days));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

export function addMonths(date: CivilDay, months: number): CivilDay {
  const d = new Date(Date.UTC(date.year, date.month - 1 + months, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: Math.min(date.day, last) };
}

/** Lunes = 0 … domingo = 6. */
export function dayOfWeek(date: CivilDay): number {
  return (new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay() + 6) % 7;
}

export function daysOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function sameDay(a: CivilDay | null, b: CivilDay | null): boolean {
  return a !== null && b !== null && a.year === b.year && a.month === b.month && a.day === b.day;
}

/** Hoy en Lima; `now` se inyecta (el reloj de la pantalla) y por omisión es el del navegador. */
export function todayInLima(now: Date = new Date()): CivilDay {
  const [year = '1970', month = '01', day = '01'] = new Intl.DateTimeFormat('en-CA', { timeZone: LIMA }).format(now).split('-');
  return { year: Number(year), month: Number(month), day: Number(day) };
}

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidTime(value: string): boolean {
  return TIME_PATTERN.test(value);
}

/** Interpreta lo escrito como `hh:mm` de 24 h; si no es una hora válida devuelve el texto formateado. */
export function parseTypedTime(text: string): string {
  return timeOfDigits(text.replace(/\D/g, '').slice(0, 4));
}

/** `hhmm` → `hh:mm`: los dos puntos van solos después de las dos cifras de la hora. */
const timeOfDigits = (digits: string): string => (digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits);

/** `ddmmaaaa` → `dd/mm/aaaa`: las barras van solas entre el día, el mes y el año. */
const dateOfDigits = (digits: string): string => [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter((part) => part !== '').join('/');

/** Dónde queda el cursor en el texto formateado tras `count` cifras: después del separador si ya sigue otra cifra. */
function caretAfterDigits(text: string, count: number): number {
  let seen = 0;
  let index = 0;
  while (index < text.length && seen < count) {
    if (/\d/.test(text.charAt(index))) seen += 1;
    index += 1;
  }
  while (count > 0 && index < text.length && !/\d/.test(text.charAt(index))) index += 1;
  return index;
}

/**
 * Edición de un dato de cifras con separadores que pone el campo (`hh:mm`, `dd/mm/aaaa`), sin trabar al usuario:
 * - con el dato ya completo, la cifra que se escribe reemplaza a la que sigue al cursor (no se pierde ni se bloquea);
 * - borrar un separador borra la cifra de al lado, en vez de que el separador vuelva a aparecer;
 * - el cursor queda donde se escribió o borró, no salta al final.
 * Recibe lo que quedó en el campo, la posición del cursor, el tipo de edición (`InputEvent.inputType`), lo que se mostraba
 * antes, cuántas cifras admite y cómo se formatean.
 */
function editDigits(
  edit: { readonly raw: string; readonly caret: number; readonly inputType: string; readonly previous: string },
  size: number,
  format: (digits: string) => string,
): { readonly text: string; readonly caret: number } {
  const { raw, caret, inputType, previous } = edit;
  const digits = raw.replace(/\D/g, '').split('');
  let before = raw.slice(0, caret).replace(/\D/g, '').length;
  const onlySeparatorRemoved = inputType.startsWith('delete') && digits.join('') === previous.replace(/\D/g, '');
  if (onlySeparatorRemoved && inputType === 'deleteContentBackward' && before > 0) {
    digits.splice(before - 1, 1);
    before -= 1;
  } else if (onlySeparatorRemoved && inputType === 'deleteContentForward') {
    digits.splice(before, 1);
  }
  // Con el dato completo, lo escrito reemplaza a las cifras que siguen al cursor.
  if (digits.length > size && inputType.startsWith('insert')) digits.splice(before, digits.length - size);
  const kept = digits.slice(0, size).join('');
  const text = format(kept);
  return { text, caret: caretAfterDigits(text, Math.min(before, kept.length)) };
}

/** Edición de una hora escrita (`hh:mm`): ver `editDigits`. */
export function editTypedTime(raw: string, caret: number, inputType: string, previous: string): { readonly value: string; readonly caret: number } {
  const edited = editDigits({ raw, caret, inputType, previous }, 4, timeOfDigits);
  return { value: edited.text, caret: edited.caret };
}

/**
 * Edición de una fecha escrita (`dd/mm/aaaa`): ver `editDigits`. `previous` es lo que se mostraba (`dd/mm/aaaa`). El valor
 * es la fecha `AAAA-MM-DD` si las ocho cifras forman una fecha real; si no, el texto formateado.
 */
export function editTypedDate(raw: string, caret: number, inputType: string, previous: string): { readonly value: string; readonly caret: number } {
  const edited = editDigits({ raw, caret, inputType, previous }, 8, dateOfDigits);
  return { value: parseTypedDate(edited.text), caret: edited.caret };
}

/** La fecha civil (`AAAA-MM-DD`) de Lima `days` días antes de `now`: el mínimo de una fecha al modificar. */
export function daysAgoInLima(days: number, now: Date = new Date()): string {
  return nowInLima(new Date(now.getTime() - days * 24 * 60 * 60 * 1000)).date;
}
