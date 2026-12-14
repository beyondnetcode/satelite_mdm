import { useState } from 'react';

/** Estado del panel de búsqueda avanzada de una lista (`AdvancedSearchFrame`). */
export interface AdvancedSearchPanel {
  readonly open: boolean;
  /** Cambia en cada apertura: el panel se vuelve a montar y su borrador parte de lo aplicado. */
  readonly key: number;
  readonly show: () => void;
  readonly hide: () => void;
}

/**
 * Apertura y cierre de la búsqueda avanzada que abre el botón `tune` de la barra (UI-MDM-001 §5.2). Cerrar no aplica nada:
 * el borrador se descarta y la lista no consulta (ADR-0283).
 */
export function useAdvancedSearch(): AdvancedSearchPanel {
  const [state, setState] = useState({ open: false, seq: 0 });
  return {
    open: state.open,
    key: state.seq,
    show: () => setState((current) => ({ open: true, seq: current.seq + 1 })),
    hide: () => setState((current) => ({ ...current, open: false })),
  };
}
