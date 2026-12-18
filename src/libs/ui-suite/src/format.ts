/**
 * Fechas y horas de la interfaz: siempre en hora de Lima (UTC-5, RNF-013), 24 h y `es-PE`,
 * con el formateo de la plataforma (ADR-0109 §2.10).
 */
import { LIMA } from '@suite/locale';
import { UI_TEXTS } from './ui-texts.ts';

const TIME_ZONE = LIMA;
const LOCALE = 'es-PE';

const fullDate = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, day: '2-digit', month: '2-digit' });
const time = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** `2026-10-18` → `18/10/2026`. Una fecha civil no se desplaza por zona horaria. */
export function formatCivilDate(date: string): string {
  const [year, month, day] = date.split('-');
  return year !== undefined && month !== undefined && day !== undefined ? `${day}/${month}/${year}` : date;
}

/** Instante → `13/10/2026`. */
export function formatDate(instant: string): string {
  return fullDate.format(new Date(instant));
}

/** Instante → `13/10 09:40` (columna «Actualizada»). */
export function formatShortDateTime(instant: string): string {
  const date = new Date(instant);
  return `${shortDate.format(date)} ${time.format(date)}`;
}

const timeWithSeconds = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

/** Instante → `13/10/2026 09:12:03` (bitácora: la hora del servidor lleva segundos). */
export function formatDateTimeWithSeconds(instant: string): string {
  const date = new Date(instant);
  return `${fullDate.format(date)} ${timeWithSeconds.format(date)}`;
}

/** Instante → `09:12:03`. */
export function formatTimeWithSeconds(instant: string): string {
  return timeWithSeconds.format(new Date(instant));
}

/** Instante → `13/10/2026 09:12`. */
export function formatDateTime(instant: string): string {
  const date = new Date(instant);
  return `${fullDate.format(date)} ${time.format(date)}`;
}

const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * Instante → «hoy 09:40», «ayer 22:50» y, desde el segundo día, `13/10 09:40` (R-13 del anexo A1 §12). Lo «hoy» y
 * lo «ayer» se deciden por el día CIVIL de Lima, no por las últimas 24 horas. `now` se inyecta: sin reloj implícito.
 */
export function formatRelativeDateTime(instant: string, now: Date): string {
  const date = new Date(instant);
  const day = dayKey.format(date);
  if (day === dayKey.format(now)) return UI_TEXTS.date.today(time.format(date));
  if (day === dayKey.format(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return UI_TEXTS.date.yesterday(time.format(date));
  return `${shortDate.format(date)} ${time.format(date)}`;
}

/** Antigüedad de una lectura: «ahora», «hace 2 min», «hace 3 h». `elapsedMs` se calcula fuera, con un reloj inyectado. */
export function formatAge(elapsedMs: number): string {
  const minutes = Math.floor(Math.max(elapsedMs, 0) / 60_000);
  if (minutes < 1) return UI_TEXTS.date.now;
  if (minutes < 60) return UI_TEXTS.date.minutesAgo(minutes);
  return UI_TEXTS.date.hoursAgo(Math.floor(minutes / 60));
}

/**
 * Región y zona con que se pinta un instante. Por omisión, las del NAVEGADOR (D-1072): `navigator.languages` y la zona del
 * sistema. Se inyectan solo en pruebas o donde una pantalla deba fijarlas por una decisión documentada.
 */
export interface InstantFormatOptions {
  readonly locales?: string | readonly string[];
  readonly timeZone?: string;
  /**
   * `seconds` (por omisión, D-1072) en fichas, bitácoras y sellos de auditoría; `minutes` solo en las columnas de un listado,
   * donde el segundo es ruido al escanear filas (UI-SUITE-001 PS-10, D-1084).
   */
  readonly precision?: InstantPrecision;
}

/** Hasta dónde baja la hora de un instante en pantalla. */
export type InstantPrecision = 'seconds' | 'minutes';

/** Lo que se pinta si el instante no es una fecha válida: nunca el texto crudo que llegó. */
export const INVALID_INSTANT_TEXT = '—';

function browserLocales(): readonly string[] | undefined {
  return typeof navigator === 'undefined' || navigator.languages.length === 0 ? undefined : navigator.languages;
}

const instantFormats = new Map<string, Intl.DateTimeFormat>();

function instantFormat(options: InstantFormatOptions): Intl.DateTimeFormat {
  const locales = options.locales ?? browserLocales();
  const precision = options.precision ?? 'seconds';
  const key = `${[locales ?? ''].flat().join(',')}|${options.timeZone ?? ''}|${precision}`;
  const cached = instantFormats.get(key);
  if (cached !== undefined) return cached;
  // `Intl` resuelve la lista de regiones y descarta las que no soporta; la zona omitida es la del sistema del navegador.
  const created = new Intl.DateTimeFormat(locales === undefined ? undefined : [locales].flat(), {
    dateStyle: 'medium',
    timeStyle: precision === 'minutes' ? 'short' : 'medium',
    ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
  });
  instantFormats.set(key, created);
  return created;
}

/**
 * Instante RFC 3339 → fecha y hora con segundos en la región y la zona del navegador (D-1072, regla del propietario del
 * 2026-11-26): `26 nov 2026, 9:12:03 a. m.` en `es-PE`, `Nov 26, 2026, 9:12:03 AM` en `en-US`. Un instante inválido pinta «—»,
 * nunca el texto recibido. Con `precision: 'minutes'` (columnas de listado) baja solo hasta el minuto: `26 nov 2026, 9:12 a. m.`.
 */
export function formatInstant(instant: string, options: InstantFormatOptions = {}): string {
  const date = new Date(instant);
  return Number.isNaN(date.getTime()) ? INVALID_INSTANT_TEXT : instantFormat(options).format(date);
}
