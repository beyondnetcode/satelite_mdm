import type { KeyboardEvent } from 'react';

/**
 * Teclado de un menú del APG abierto (`ActionMenu`, `SelectionMenu`): las flechas, Inicio y Fin mueven el foco entre
 * `items`; `Tab` y `Mayús+Tab` los recorren en círculo, sin salir del menú (ADR-0110 P-UX-08).
 */
export function moveMenuFocus(event: KeyboardEvent<HTMLElement>, items: readonly HTMLElement[]): void {
  const index = items.findIndex((element) => element === document.activeElement);
  const destination: Record<string, number> = {
    ArrowDown: (index + 1) % items.length,
    ArrowUp: (index - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  };
  const next = destination[event.key];
  if (next !== undefined) {
    event.preventDefault();
    items[next]?.focus();
  } else if (event.key === 'Tab') {
    event.preventDefault();
    items[(index + (event.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
  }
}
