import { useState } from 'react';

/** Un registro abierto para editar o confirmar: la versión de `If-Match` y su «Recargar y revisar» (D-MDM-14). */
export interface LoadedItem<T> {
  /** Versión con la que se abrió el formulario o la confirmación: la que viaja en `If-Match`. */
  readonly version: number;
  readonly reloading: boolean;
  /**
   * «Recargar y revisar»: lee el registro de nuevo y adopta su versión, sin tocar el borrador. Devuelve el registro, o
   * `null` si no se pudo leer (la versión no cambia y se puede reintentar).
   */
  readonly reload: () => Promise<T | null>;
}

/** La versión con la que se abrió un registro y cómo recargarlo; `read` devuelve `null` si no se pudo leer. */
export function useLoadedItem<T extends { readonly version: number }>(initialVersion: number, read: () => Promise<T | null>): LoadedItem<T> {
  const [version, setVersion] = useState(initialVersion);
  const [reloading, setReloading] = useState(false);

  async function reload(): Promise<T | null> {
    setReloading(true);
    try {
      const fresh = await read();
      if (fresh !== null) setVersion(fresh.version);
      return fresh;
    } finally {
      setReloading(false);
    }
  }

  return { version, reloading, reload };
}

/** Para las lecturas que fallan en vez de devolver `null` (la ficha completa): el fallo es «no se pudo leer». */
export function nullOnFailure<T>(read: () => Promise<T>): () => Promise<T | null> {
  return () => read().catch(() => null);
}
