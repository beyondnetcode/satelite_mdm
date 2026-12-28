import { UI_TEXTS } from './ui-texts.ts';

/**
 * Fechas y horas de la interfaz. Un instante se guarda y viaja en UTC, y aquí se pinta con la región y la zona del NAVEGADOR (D-061 de
 * `satelite_ssm`), con el formateo de la plataforma (ADR-0109 §2.10). El mes va con letras: así `3/4` nunca se lee al revés en otro país.
 * Una fecha civil (`2026-10-18`: una vigencia, un vencimiento) no es un instante y no se desplaza por zona.
 */

/**
 * Región y zona con que se pinta un instante: por omisión, las del navegador. Se inyectan solo en pruebas o donde una pantalla deba
 * fijarlas por una decisión documentada.
 */
export interface InstantFormatOptions {
  readonly locales?: string | readonly string[];
  readonly timeZone?: string;
  /** `seconds` (por omisión) en fichas y bitácoras; `minutes` en las columnas de un listado. */
  readonly precision?: InstantPrecision;
}

/** Hasta dónde baja la hora de un instante en pantalla. */
export type InstantPrecision = 'seconds' | 'minutes';

/** Lo que se pinta si el instante no es una fecha válida: nunca el texto crudo que llegó. */
export const INVALID_INSTANT_TEXT = '—';

function browserLocales(): readonly string[] | undefined {
  return typeof navigator === 'undefined' || navigator.languages.length === 0 ? undefined : navigator.languages;
}

const formats = new Map<string, Intl.DateTimeFormat>();

/** `Intl` resuelve la lista de regiones y descarta las que no soporta; la zona omitida es la del sistema del navegador. */
function formatWith(options: Intl.DateTimeFormatOptions, locales: string | readonly string[] | undefined = browserLocales()): Intl.DateTimeFormat {
  const key = `${[locales ?? ''].flat().join(',')}|${JSON.stringify(options)}`;
  const cached = formats.get(key);
  if (cached !== undefined) return cached;
  const created = new Intl.DateTimeFormat(locales === undefined ? undefined : [locales].flat(), options);
  formats.set(key, created);
  return created;
}

function paint(instant: string | Date, options: Intl.DateTimeFormatOptions, locales?: string | readonly string[]): string {
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? INVALID_INSTANT_TEXT : formatWith(options, locales).format(date);
}

const DATE = { dateStyle: 'medium' } as const;
const TIME = { timeStyle: 'short' } as const;
const SHORT_DATE_TIME = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } as const;

/** Instante → fecha y hora en la región y la zona del navegador: `26 nov 2026, 9:12:03 a. m.` en `es-PE`, `Nov 26, 2026, 9:12:03 AM` en `en-US`. */
export function formatInstant(instant: string, { locales, timeZone, precision = 'seconds' }: InstantFormatOptions = {}): string {
  return paint(instant, { dateStyle: 'medium', timeStyle: precision === 'minutes' ? 'short' : 'medium', ...(timeZone === undefined ? {} : { timeZone }) }, locales);
}

/** `2026-10-18` → `18/10/2026`. Una fecha civil no se desplaza por zona horaria. */
export function formatCivilDate(date: string): string {
  const [year, month, day] = date.split('-');
  return year !== undefined && month !== undefined && day !== undefined ? `${day}/${month}/${year}` : date;
}

/** Instante → `13 oct 2026`. */
export function formatDate(instant: string): string {
  return paint(instant, DATE);
}

/** Instante → `09:40 a. m.`. */
export function formatTime(instant: string): string {
  return paint(instant, TIME);
}

/** Instante → `13 oct, 09:40 a. m.` (columna «Actualizada»). */
export function formatShortDateTime(instant: string): string {
  return paint(instant, SHORT_DATE_TIME);
}

/** Instante → `13 oct 2026, 9:12:03 a. m.` (bitácora: la hora del servidor lleva segundos). */
export function formatDateTimeWithSeconds(instant: string): string {
  return formatInstant(instant);
}

/** Instante → `9:12:03 a. m.`. */
export function formatTimeWithSeconds(instant: string): string {
  return paint(instant, { timeStyle: 'medium' });
}

/** Instante → `13 oct 2026, 9:12 a. m.`. */
export function formatDateTime(instant: string): string {
  return formatInstant(instant, { precision: 'minutes' });
}

/** El día civil (`AAAA-MM-DD`) en que cae un instante para quien mira la pantalla. */
export function localDay(instant: string | Date): string {
  const date = new Date(instant);
  return [String(date.getFullYear()), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

/**
 * Instante → «hoy 9:40 a. m.», «ayer 10:50 p. m.» y, desde el segundo día, la fecha corta con su hora. Lo «hoy» y lo «ayer» se deciden por
 * el día civil del navegador, no por las últimas 24 horas. `now` se inyecta: sin reloj implícito.
 */
export function formatRelativeDateTime(instant: string, now: Date): string {
  const day = localDay(instant);
  if (day === localDay(now)) return UI_TEXTS.date.today(formatTime(instant));
  if (day === localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return UI_TEXTS.date.yesterday(formatTime(instant));
  return formatShortDateTime(instant);
}

/** Antigüedad de una lectura: «ahora», «hace 2 min», «hace 3 h». `elapsedMs` se calcula fuera, con un reloj inyectado. */
export function formatAge(elapsedMs: number): string {
  const minutes = Math.floor(Math.max(elapsedMs, 0) / 60_000);
  if (minutes < 1) return UI_TEXTS.date.now;
  if (minutes < 60) return UI_TEXTS.date.minutesAgo(minutes);
  return UI_TEXTS.date.hoursAgo(Math.floor(minutes / 60));
}
