import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { joinClasses } from '../join-classes.ts';
import { TABLE_STYLES } from '../table-styles.ts';

/**
 * Contenedor de una tabla plana de la suite (`TABLE_STYLES.wrapper`: sin borde ni radio). Si la tabla no cabe, el
 * contenedor entra en el orden de tabulación como región con nombre para desplazarla con el teclado (WCAG 2.1.1; regla
 * `scrollable-region-focusable` de axe); si cabe, no añade una parada de foco inútil. Promovido de `mdm-app`
 * (`TableFrame`) al adoptar MDM el estilo plano (decisión del propietario del 2026-11-05).
 */
/** `className` se suma al contenedor, p. ej. `@container` para ocultar columnas por el ancho real de la tabla. */
export function TableRegion({ label, className, children }: { readonly label: string; readonly className?: string; readonly children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);

  useLayoutEffect(() => {
    const element = frame.current;
    if (element === null) return;
    const measure = (): void => setScrollable(element.scrollWidth > element.clientWidth);
    measure();
    // jsdom no tiene `ResizeObserver`: allí no hay maquetación y la tabla nunca desborda.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={frame}
      role={scrollable ? 'region' : undefined}
      aria-label={scrollable ? label : undefined}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- región desplazable: debe poder recibir el foco para desplazarla con el teclado (WCAG 2.1.1)
      tabIndex={scrollable ? 0 : undefined}
      className={joinClasses(TABLE_STYLES.wrapper, className)}
    >
      {children}
    </div>
  );
}
