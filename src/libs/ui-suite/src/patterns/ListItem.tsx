import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { joinClasses } from '../join-classes.ts';

interface ListItemProps extends Omit<ComponentPropsWithoutRef<'li'>, 'children'> {
  /** Elemento inicial (icono de 24 dp en `on-surface-variant`); decorativo: el nombre lo da el titular. */
  readonly leading?: ReactNode;
  /** Titular en `body-large`, en una línea con puntos suspensivos. */
  readonly headline: ReactNode;
  /** Texto de apoyo en `body-small` `on-surface-variant`; admite varios párrafos si hace falta una tercera línea. */
  readonly supporting?: ReactNode;
  /** Zona final: botones de la fila (texto o icono), con su propio nombre accesible. */
  readonly trailing?: ReactNode;
}

/**
 * Elemento de lista de M3 (icono inicial, titular, texto de apoyo y zona final) separado del anterior por un divisor
 * `outline-variant`, al modo de las listas de archivos de Google Drive (D-994 §4: 48 dp como mínimo). Va dentro de un
 * `ul`; en pantallas estrechas la zona final baja bajo el texto en vez de comprimirlo.
 */
export function ListItem({ leading, headline, supporting, trailing, className, ...rest }: ListItemProps) {
  return (
    <li className={joinClasses('flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 border-t border-outline-variant py-2 first:border-t-0', className)} {...rest}>
      {leading !== undefined && (
        <span aria-hidden="true" className="flex shrink-0 text-on-surface-variant">
          {leading}
        </span>
      )}
      <div className="min-w-48 flex-1">
        <p className="truncate text-body-large">{headline}</p>
        {supporting !== undefined && <div className="text-body-small text-on-surface-variant">{supporting}</div>}
      </div>
      {trailing !== undefined && <div className="flex items-center gap-2">{trailing}</div>}
    </li>
  );
}
