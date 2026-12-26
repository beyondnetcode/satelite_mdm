import type { PlaceSummary } from '@mdm/contracts';
import { useEffect, useState } from 'react';
import type { ComboboxResults } from '../../common/AsyncCombobox.tsx';

/* Búsqueda de un lugar por su nombre en un combobox: espera tras la última tecla y estado de los resultados. */

export const MIN_CHARS = 2;
const DEBOUNCE_MS = 250;

export function useDebounced(value: string): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}

interface ComboInput {
  readonly searching: boolean;
  /** Escribió lo suficiente y la búsqueda aún no arranca (espera tras la última tecla). */
  readonly waiting: boolean;
  readonly typing: boolean;
  readonly search: { readonly isPending: boolean; readonly isError: boolean };
  readonly items: readonly PlaceSummary[];
}

/** Estado del combobox como unión discriminada: nada que buscar, buscando, error o resultados. */
export function comboResults({ searching, waiting, typing, search, items }: ComboInput): ComboboxResults {
  if (!searching) return { kind: waiting ? 'loading' : 'idle' };
  if (typing || search.isPending) return { kind: 'loading' };
  if (search.isError) return { kind: 'error' };
  return { kind: 'ready', options: items.map((item) => ({ id: item.id, label: item.displayPath })) };
}
