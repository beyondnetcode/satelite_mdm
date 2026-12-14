import { isDesktop } from '@sil/ui-tokens';
import { createContext, use, useMemo, useState, type ReactNode } from 'react';
import { useWindowSizeClass } from './use-window-size-class.ts';

/** El contenedor fijo donde se apilan los botones flotantes; `null` hasta que se monta. */
const FabHostContext = createContext<{ readonly stack: HTMLElement | null } | null>(null);

/**
 * Pone, una sola vez, la pila fija de botones flotantes (abajo a la derecha, a 16 dp de los bordes). Los `Button` y `Fab`
 * con `floating` que haya debajo se acomodan solos dentro de ella, uno encima de otro.
 */
export function FabHost({ children }: { readonly children: ReactNode }) {
  const [stack, setStack] = useState<HTMLElement | null>(null);
  const value = useMemo(() => ({ stack }), [stack]);
  return (
    <FabHostContext value={value}>
      {children}
      {/* `flex-col-reverse`: el primero en montarse queda abajo y los demás se colocan encima (M3: separación de 12 dp). */}
      <div
        ref={setStack}
        data-fab-stack=""
        className="pointer-events-none fixed right-4 bottom-4 z-30 flex flex-col-reverse items-end gap-3 *:pointer-events-auto"
      />
    </FabHostContext>
  );
}

/** Dónde va un botón con el flag `floating` según el tamaño de la ventana. */
export type FloatingPlace =
  /** En su sitio, tal como se escribió: sin el flag, en laptop o sin `FabHost`. */
  | { readonly kind: 'inline' }
  /** Debe flotar, pero la pila aún no está montada. */
  | { readonly kind: 'pending' }
  /** Flota en la pila; en teléfono (`compact`) se ve solo el icono. */
  | { readonly kind: 'stack'; readonly stack: HTMLElement; readonly iconOnly: boolean };

/**
 * Decide dónde se dibuja un botón con el flag `floating` (M3): teléfono, pila con solo el icono; tableta, pila con su texto;
 * laptop o mayor, en línea. Lo comparten `Button` y `Fab`: quien lo use no calcula tamaños ni posiciones.
 */
export function useFloatingPlace(floating: boolean): FloatingPlace {
  const host = use(FabHostContext);
  const sizeClass = useWindowSizeClass();
  if (!floating || isDesktop(sizeClass) || host === null) return { kind: 'inline' };
  if (host.stack === null) return { kind: 'pending' };
  return { kind: 'stack', stack: host.stack, iconOnly: sizeClass === 'compact' };
}
