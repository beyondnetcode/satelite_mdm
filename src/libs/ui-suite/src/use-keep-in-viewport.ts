import { useCallback } from 'react';

/** Margen que queda entre el panel y el borde derecho de la ventana. */
const EDGE_GAP = 8;

/**
 * Ref para un panel que se abre anclado a su disparador (`absolute left-0`): si por la derecha se sale de la ventana, lo
 * corre a la izquierda lo justo para que quepa, en vez de ensanchar la página y empujarla (scroll horizontal). Se mide al
 * montar el panel y en cada render, con el desplazamiento anterior ya quitado.
 */
export function useKeepInViewport(): (panel: HTMLElement | null) => void {
  return useCallback((panel: HTMLElement | null) => {
    if (panel === null) return;
    panel.style.translate = '';
    const overflow = panel.getBoundingClientRect().right - (document.documentElement.clientWidth - EDGE_GAP);
    if (overflow > 0) panel.style.translate = `${-overflow}px 0`;
  }, []);
}
