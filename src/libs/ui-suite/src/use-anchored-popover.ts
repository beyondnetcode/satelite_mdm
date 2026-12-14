import { useEffectEvent, useLayoutEffect, useState, type CSSProperties, type RefObject } from 'react';

/** Estrategia de colocación: con la caja del ancla y la del panel (en la ventana), el estilo fijo del panel. */
export type AnchoredPlacement = (anchor: DOMRect, panel: DOMRect) => CSSProperties;

export interface AnchoredPopoverOptions {
  /** El panel está montado y debe verse. */
  readonly open: boolean;
  /**
   * Al desplazar la página o un contenedor: `follow` (por omisión) lo recoloca en el siguiente cuadro; `dismiss` llama a
   * `onDismiss`, para un globo que no debe perseguir al control (tooltip).
   */
  readonly onScroll?: 'follow' | 'dismiss';
  readonly onDismiss?: () => void;
  /**
   * Un panel con `popover` en un navegador sin la API Popover (jsdom): no hay capa superior y el panel se pinta en su
   * sitio; aquí quien lo usa hace lo que le toque (p. ej. `revealWhenShown`). El estilo devuelto queda `undefined`.
   */
  readonly withoutTopLayer?: (panel: HTMLElement) => void;
  /** Valor cuyo cambio obliga a medir de nuevo aunque el panel siga abierto (p. ej. el texto del globo). */
  readonly remeasureKey?: unknown;
}

/**
 * Ancla un panel flotante a un control (ADR-0109 P-FE-04): si el panel lleva `popover`, lo sube a la capa superior
 * (por encima de los diálogos modales y fuera de cualquier contenedor que lo recorte); lo mide y lo coloca con `place`
 * antes de pintar, y lo recoloca al cambiar el tamaño de la ventana y al desplazar (o avisa con `onDismiss`). Al cerrarse
 * o desmontarse quita los oyentes, cancela el cuadro pendiente y lo baja de la capa superior. Sin `popover` (un menú con
 * `position: fixed`) solo coloca. `place` y `onDismiss` se leen en el momento: no hace falta memorizarlas.
 */
export function useAnchoredPopover(
  anchor: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
  place: AnchoredPlacement,
  options: AnchoredPopoverOptions,
): CSSProperties | undefined {
  const { open, onScroll = 'follow', remeasureKey } = options;
  const [style, setStyle] = useState<CSSProperties | undefined>(undefined);
  const placed = useEffectEvent((target: HTMLElement, element: HTMLElement): CSSProperties => place(target.getBoundingClientRect(), element.getBoundingClientRect()));
  const dismiss = useEffectEvent(() => options.onDismiss?.());
  const unsupported = useEffectEvent((element: HTMLElement) => options.withoutTopLayer?.(element));

  useLayoutEffect(() => {
    const target = anchor.current;
    const element = panel.current;
    if (!open || target === null || element === null) return undefined;
    const topLayer = element.hasAttribute('popover');
    if (topLayer && typeof element.showPopover !== 'function') {
      unsupported(element);
      return undefined;
    }
    if (topLayer && !element.matches(':popover-open')) element.showPopover();
    let frame = 0;
    const follow = (): void => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setStyle(placed(target, element)));
    };
    const scrolled = onScroll === 'follow' ? follow : dismiss;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- medición de diseño: colocar el panel con la caja del ancla ANTES de pintar es el uso previsto de useLayoutEffect (no deriva estado de props ni de estado); sin ello el panel parpadea en la esquina.
    setStyle(placed(target, element));
    window.addEventListener('scroll', scrolled, { capture: true, passive: true });
    window.addEventListener('resize', follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', scrolled, { capture: true });
      window.removeEventListener('resize', follow);
      if (topLayer && element.matches(':popover-open')) element.hidePopover();
      setStyle(undefined);
    };
  }, [open, anchor, panel, onScroll, remeasureKey]);

  return style;
}
