import type { CSSProperties } from 'react';

/* Dónde se abre un menú de `ActionMenu.tsx`: hacia dónde cabe, hasta qué alto y, `floating`, en posición fija. */

/**
 * Margen que el menú deja a la ventana, en dp: arriba, poco; abajo, más, porque la ventana puede estar a medio tapar
 * (barra de tareas, barra de herramientas del navegador) y un menú pegado al borde parece desbordarse. Y separación
 * del botón.
 */
const VIEWPORT_MARGIN_TOP = 16;
const VIEWPORT_MARGIN_BOTTOM = 64;
const MENU_GAP = 4;

/** Alto mínimo que se concede a un menú que se desplaza: unos tres elementos. */
const MENU_MIN_HEIGHT = 168;

export interface MenuPlacement {
  readonly up: boolean;
  readonly maxHeight: number;
}

/** Hacia dónde y hasta qué alto se abre un menú anclado a `anchor`: hacia donde hay más espacio libre. */
export function placementFor(rect: DOMRect): MenuPlacement {
  const below = window.innerHeight - rect.bottom - VIEWPORT_MARGIN_BOTTOM - MENU_GAP;
  const above = rect.top - VIEWPORT_MARGIN_TOP - MENU_GAP;
  const up = below < MENU_MIN_HEIGHT && above > below;
  return { up, maxHeight: Math.max(up ? above : below, MENU_MIN_HEIGHT) };
}

/**
 * El menú se pinta en la capa superior con `position: fixed` junto al disparador, así ningún contenedor con `overflow`,
 * `@container` o contexto de apilamiento (filas con `row-state`) lo recorta, lo desplaza ni lo tapa (G-1590). Se abre
 * hacia arriba si no cabe abajo. Con `scrollable` toma además el lado y el alto de `placementFor` y se desplaza por
 * dentro. Con `alignStart` (disparador con texto) su borde izquierdo coincide con el del botón; si no, el derecho. Los
 * lados que no fija quedan en `auto` y el margen en 0: anulan el `inset: 0` y el `margin: auto` que el navegador da a
 * todo `[popover]`.
 */
export function fixedPlacementFor(rect: DOMRect, menuHeight: number, scrollable: boolean, alignStart: boolean): CSSProperties {
  const horizontal = alignStart ? { left: Math.max(8, rect.left), right: 'auto' } : { left: 'auto', right: Math.max(8, window.innerWidth - rect.right) };
  let up: boolean;
  let maxHeight: number | undefined;
  if (scrollable) {
    ({ up, maxHeight } = placementFor(rect));
  } else {
    const below = window.innerHeight - rect.bottom - MENU_GAP;
    up = below < menuHeight && rect.top > below;
  }
  const vertical = up ? { top: 'auto', bottom: window.innerHeight - rect.top + MENU_GAP } : { top: rect.bottom + MENU_GAP, bottom: 'auto' };
  return { position: 'fixed', margin: 0, ...vertical, ...horizontal, ...(maxHeight === undefined ? {} : { maxHeight }) };
}
