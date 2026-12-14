import { useEffect, useEffectEvent, type RefObject } from 'react';

/**
 * Llama a `onOutside` cuando, con `active`, se pulsa (`pointerdown`) fuera de `ref`: cerrar una vista de búsqueda, un panel o un
 * menú al hacer clic fuera. El documento es un sistema externo: se escucha solo mientras está activo y se deja de escuchar al
 * desactivarse o desmontarse. `onOutside` siempre es el del último render (no hace falta memoizarlo).
 */
export function usePointerOutside(ref: RefObject<Element | null>, active: boolean, onOutside: () => void): void {
  const outside = useEffectEvent(onOutside);
  useEffect(() => {
    if (!active) return undefined;
    const onPointerDown = (event: PointerEvent): void => {
      const node = ref.current;
      if (node !== null && event.target instanceof Node && !node.contains(event.target)) outside();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [ref, active]);
}
