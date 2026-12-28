import { Fragment, useSyncExternalStore, type ReactNode } from 'react';

/**
 * Copia de `ui-sil/src/i18n.tsx` de satelite_ssm (G-703): misma clave de almacén (`suite.locale`), así MDM, servido bajo el
 * mismo origen que la suite, abre en el idioma que la persona eligió en el portal.
 *
 * Idioma de la interfaz (D-005): español o inglés. El español es el de partida —los literales del anexo A1 de
 * UX-SIL-001 están en español— y la elección de la persona se guarda en el navegador. Sin dependencia externa.
 */
export type Locale = 'es' | 'en';

export const LOCALES: readonly Locale[] = ['es', 'en'];

/** Nombre de cada idioma en su propio idioma: así lo reconoce quien no lee el actual. */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = { es: 'Español', en: 'English' };

const STORAGE_KEY = 'suite.locale';
const INTL_LOCALE: Readonly<Record<Locale, string>> = { es: 'es-PE', en: 'en-US' };

export function parseLocale(value: unknown): Locale | null {
  return value === 'es' || value === 'en' ? value : null;
}

// `localStorage` puede estar bloqueado (modo privado, políticas): el idioma sigue cambiando en memoria.
function readStored(): Locale | null {
  try {
    return parseLocale(globalThis.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStored(locale: Locale): void {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Sin almacén: la elección dura lo que la pestaña, como el tema (anexo A1 §9.2).
    return;
  }
}

function applyToDocument(locale: Locale): void {
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
}

let current: Locale = readStored() ?? 'es';
applyToDocument(current);
const listeners = new Set<() => void>();

export function getLocale(): Locale {
  return current;
}

/** Locale de `Intl` del idioma actual (fechas, números, orden). */
export function intlLocale(): string {
  return INTL_LOCALE[current];
}

export function setLocale(locale: Locale): void {
  if (locale === current) return;
  current = locale;
  writeStored(locale);
  applyToDocument(locale);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, getLocale);
}

/**
 * Un juego de textos por idioma, leído con el idioma actual en cada acceso: los módulos de textos se siguen
 * importando como un objeto, sin hook. El inglés debe tener la misma forma que el español (lo exige el tipo).
 * Sin efectos: si nadie usa un juego, el empaquetador descarta también la llamada; así los textos del acceso de prueba no
 * llegan al build de producción (G-669, G-014).
 */
/* @__NO_SIDE_EFFECTS__ */
export function localized<T extends object>(byLocale: { readonly es: T; readonly en: NoInfer<T> }): T {
  return new Proxy(byLocale.es, {
    get: (_target, property) => Reflect.get(byLocale[current], property) as unknown,
  });
}

/** Elige entre los dos textos de una función de textos según el idioma actual. */
export function pick<T>(byLocale: { readonly es: T; readonly en: T }): T {
  return byLocale[current];
}

/**
 * Vuelve a montar su contenido al cambiar el idioma: los textos se leen al pintar, y así ninguna pantalla
 * memorizada queda en el idioma anterior. Se pierde el estado efímero de la pantalla (lo escrito sin enviar).
 */
export function LocaleBoundary({ children }: { readonly children: ReactNode }) {
  const locale = useLocale();
  return <Fragment key={locale}>{children}</Fragment>;
}

/** Restablece el idioma de partida: solo para pruebas. */
export function resetLocaleForTesting(locale: Locale = 'es'): void {
  current = locale;
  applyToDocument(locale);
}
