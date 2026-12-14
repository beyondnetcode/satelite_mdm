import { useState } from 'react';

/** Cómo se ve una lista: tabla (la de siempre), galería de tarjetas o tabla compacta (filas de 40 dp). */
export type CollectionViewMode = 'table' | 'gallery' | 'compact';

export const COLLECTION_VIEW_MODES: readonly CollectionViewMode[] = ['table', 'gallery', 'compact'];

/** Lo que se guarda por usuario y por lista: la vista y las columnas que la persona ocultó. */
export interface CollectionViewPreference {
  readonly view: CollectionViewMode;
  /** Se guardan las ocultas, no las visibles: una columna nueva de la pantalla aparece sin tocar la preferencia. */
  readonly hidden: readonly string[];
}

/** Una columna, para la preferencia: su `id` y si se puede ocultar. */
export interface PreferenceColumn {
  readonly id: string;
  readonly required?: boolean | undefined;
}

/** Dónde se guarda: `localStorage` por omisión, u otro almacén con la misma forma (en pruebas). */
export type ViewPreferenceStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const isViewMode = (value: unknown): value is CollectionViewMode => COLLECTION_VIEW_MODES.some((mode) => mode === value);

/** Solo las columnas que existen y se pueden ocultar: una obligatoria nunca queda oculta, aunque lo diga el almacén. */
function hideable(ids: readonly string[], columns: readonly PreferenceColumn[]): string[] {
  const allowed = new Set(columns.filter((column) => column.required !== true).map((column) => column.id));
  return [...new Set(ids)].filter((id) => allowed.has(id));
}

/**
 * Lee la preferencia guardada. El almacén es entrada no confiable (ADR-0109 P-FE-06): se queda con una vista conocida y
 * con columnas ocultables que existen; cualquier otra cosa vale lo que `fallback`.
 */
export function parseViewPreference(raw: string | null, columns: readonly PreferenceColumn[], fallback: CollectionViewPreference): CollectionViewPreference {
  if (raw === null) return fallback;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch (error: unknown) {
    if (error instanceof SyntaxError) return fallback;
    throw error;
  }
  if (typeof value !== 'object' || value === null) return fallback;
  const view = 'view' in value ? value.view : undefined;
  const hidden = 'hidden' in value ? value.hidden : undefined;
  const ids = Array.isArray(hidden) ? hidden.filter((id): id is string => typeof id === 'string') : [...fallback.hidden];
  return { view: isViewMode(view) ? view : fallback.view, hidden: hideable(ids, columns) };
}

/** `localStorage` si el navegador lo permite; `null` en modo privado estricto o sin `window`: la vista vive en memoria. */
function localStore(): ViewPreferenceStore | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch (error: unknown) {
    // El navegador puede negar el acceso (SecurityError): la vista es una comodidad y la lista sigue con la de omisión.
    if (error instanceof DOMException) return null;
    throw error;
  }
}

function readStored(store: ViewPreferenceStore | null, key: string): string | null {
  if (store === null) return null;
  try {
    return store.getItem(key);
  } catch (error: unknown) {
    if (error instanceof DOMException) return null;
    throw error;
  }
}

function persist(store: ViewPreferenceStore | null, key: string, preference: CollectionViewPreference, fallback: CollectionViewPreference): void {
  if (store === null) return;
  try {
    const isDefault = preference.view === fallback.view && preference.hidden.length === fallback.hidden.length && preference.hidden.every((id) => fallback.hidden.includes(id));
    if (isDefault) store.removeItem(key);
    else store.setItem(key, JSON.stringify(preference));
  } catch (error: unknown) {
    // Almacén lleno o negado (QuotaExceededError, SecurityError): la elección vale para esta visita y no se guarda.
    if (error instanceof DOMException) return;
    throw error;
  }
}

/**
 * Clave estable de la preferencia: por sistema, por usuario y por lista (`suite.vista.mdm.organizaciones.<usuario>`).
 * Sin usuario conocido, solo por lista.
 */
export function viewPreferenceKey(listKey: string, userId?: string): string {
  return userId === undefined || userId === '' ? `suite.vista.${listKey}` : `suite.vista.${listKey}.${userId}`;
}

interface Options {
  /** Clave de `viewPreferenceKey`. */
  readonly storageKey: string;
  readonly columns: readonly PreferenceColumn[];
  readonly defaultView?: CollectionViewMode;
  /** Columnas ocultas por omisión (y al «Restablecer»). */
  readonly defaultHidden?: readonly string[];
  /** Sin él, `localStorage`; `null`, solo memoria. */
  readonly store?: ViewPreferenceStore | null;
}

export interface CollectionViewState {
  readonly view: CollectionViewMode;
  readonly hidden: readonly string[];
  readonly setView: (view: CollectionViewMode) => void;
  readonly toggleColumn: (id: string) => void;
  /** Vuelve a las columnas por omisión (la vista se conserva). */
  readonly resetColumns: () => void;
}

/** La vista y las columnas de una lista, guardadas en el navegador (nunca en el servidor). Si el almacén falla, la de omisión. */
export function useCollectionViewPreference({ storageKey, columns, defaultView = 'table', defaultHidden = [], store }: Options): CollectionViewState {
  const target = store === undefined ? localStore() : store;
  const fallback: CollectionViewPreference = { view: defaultView, hidden: hideable(defaultHidden, columns) };
  const [state, setState] = useState(() => ({ key: storageKey, preference: parseViewPreference(readStored(target, storageKey), columns, fallback) }));
  // Otra lista (u otro usuario) en el mismo componente: se lee su preferencia (ajuste en el render, sin efecto).
  let preference = state.preference;
  if (state.key !== storageKey) {
    preference = parseViewPreference(readStored(target, storageKey), columns, fallback);
    setState({ key: storageKey, preference });
  }

  function update(next: CollectionViewPreference): void {
    setState({ key: storageKey, preference: next });
    persist(target, storageKey, next, fallback);
  }

  return {
    view: preference.view,
    hidden: preference.hidden,
    setView: (view) => update({ ...preference, view }),
    toggleColumn: (id) => update({ ...preference, hidden: hideable(preference.hidden.includes(id) ? preference.hidden.filter((other) => other !== id) : [...preference.hidden, id], columns) }),
    resetColumns: () => update({ ...preference, hidden: fallback.hidden }),
  };
}
