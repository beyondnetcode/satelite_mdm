import type { ComponentPropsWithoutRef } from 'react';
import { joinClasses } from './join-classes.ts';

/**
 * Insignia numérica grande de M3 (16 dp de alto, `error`, `label-small`): crece en ancho con las cifras, así que «12» o
 * «99+» no se recortan. Una sola implementación para pestañas, botones de icono y la barra de búsqueda; quien la sitúa
 * sobre un icono añade su posición con `className` (p. ej. `absolute top-1 right-1`).
 */
export function Badge({ className, ...rest }: ComponentPropsWithoutRef<'span'>) {
  return <span className={joinClasses('inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-error px-1 text-label-small text-on-error tabular-nums', className)} {...rest} />;
}
