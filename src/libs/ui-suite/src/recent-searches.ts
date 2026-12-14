import { useState } from 'react';

/** Largo máximo de una búsqueda reciente: lo que no cabría en ninguna barra no viene de ella. */
const MAX_RECENT_TEXT = 200;

/**
 * Lee la lista guardada. `sessionStorage` es entrada no confiable (ADR-0109 P-FE-06): se queda solo con textos no
 * vacíos, sin repetir y de largo razonable, hasta `limit`; cualquier otra cosa equivale a no tener recientes.
 */
export function parseRecentSearches(raw: string | null, limit: number, maxLength = MAX_RECENT_TEXT): readonly string[] {
  if (raw === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error: unknown) {
    // Un valor ilegible no es un fallo de la pantalla: se trata como lista vacía y se reescribe en la próxima búsqueda.
    if (error instanceof SyntaxError) return [];
    throw error;
  }
  if (!Array.isArray(value)) return [];
  const texts = value.filter((item): item is string => typeof item === 'string').map((item) => item.trim());
  return [...new Set(texts.filter((item) => item !== '' && item.length <= maxLength))].slice(0, limit);
}

/** Pone `text` al principio sin repetirlo (sin distinguir mayúsculas) y recorta a `limit`. */
export function withRecentSearch(list: readonly string[], text: string, limit: number, maxLength = MAX_RECENT_TEXT): readonly string[] {
  const clean = text.trim();
  if (clean === '' || clean.length > maxLength) return list;
  return [clean, ...list.filter((item) => item.toLocaleLowerCase('es') !== clean.toLocaleLowerCase('es'))].slice(0, limit);
}

/** Dónde se guardan las recientes: `sessionStorage` por omisión, u otro almacén con la misma forma (el de la sesión de un sistema). */
export type RecentSearchStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Opciones de `useRecentSearches`: cuántas, de qué largo como mucho y en qué almacén. */
export interface RecentSearchOptions {
  readonly limit?: number;
  readonly maxLength?: number;
  /** Sin él, `sessionStorage` (o solo memoria si el navegador lo niega). */
  readonly store?: RecentSearchStore | null;
}

/** `sessionStorage` si el navegador lo permite; `null` en modo privado estricto o sin `window` (las recientes viven en memoria). */
function sessionStore(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch (error: unknown) {
    // El navegador puede negar el acceso (SecurityError): las recientes son una comodidad y la búsqueda sigue sin ellas.
    if (error instanceof DOMException) return null;
    throw error;
  }
}

function persist(store: RecentSearchStore | null, key: string, list: readonly string[]): void {
  if (store === null) return;
  try {
    if (list.length === 0) store.removeItem(key);
    else store.setItem(key, JSON.stringify(list));
  } catch (error: unknown) {
    // Cuota agotada o almacén bloqueado: se conservan en memoria durante la visita.
    if (!(error instanceof DOMException)) throw error;
  }
}

export interface RecentSearches {
  /** Las más recientes primero. */
  readonly items: readonly string[];
  readonly add: (text: string) => void;
  readonly clear: () => void;
}

/**
 * Búsquedas recientes de una lista, por pestaña del navegador (`sessionStorage`, como SIL): se pierden al cerrarla y no
 * salen del equipo. Guardan solo el texto buscado, nunca resultados ni datos de sesión. `key` debe ser propia de la
 * lista (`mdm.recientes.puertos`). Un sistema con su propio almacén de sesión (SIL, por pruebas) lo pasa en `store`.
 */
export function useRecentSearches(key: string, options: number | RecentSearchOptions = {}): RecentSearches {
  // Un número es el `limit` (la firma anterior, que siguen usando los remotes compilados con la 1.0.0).
  const { limit = 5, maxLength = MAX_RECENT_TEXT, store: given } = typeof options === 'number' ? { limit: options } : options;
  const storeOf = (): RecentSearchStore | null => (given === undefined ? sessionStore() : given);
  const [items, setItems] = useState<readonly string[]>(() => parseRecentSearches(storeOf()?.getItem(key) ?? null, limit, maxLength));

  function add(text: string): void {
    const next = withRecentSearch(items, text, limit, maxLength);
    if (next === items) return;
    setItems(next);
    persist(storeOf(), key, next);
  }

  function clear(): void {
    setItems([]);
    persist(storeOf(), key, []);
  }

  return { items, add, clear };
}
