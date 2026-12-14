import { Icon } from '../../Icon.tsx';
import { IconButton } from '../../Button.tsx';
import { useNow } from '../../use-now.ts';
import { useWindowSizeClass } from '../../use-window-size-class.ts';
import type { ReactNode } from 'react';
import { ResultLine } from './ResultLine.tsx';
import { TableOptionsMenu } from './TableOptionsMenu.tsx';
import type { TableToolbarTexts, TableViewOptions } from './types.ts';

interface Props<Column extends string> {
  readonly texts: TableToolbarTexts;
  /** Lo que dice la línea de resultado («25 expedientes en esta página»); vacío sin filas, mientras carga o sin búsqueda. */
  readonly summary: string;
  /** Instante de la lectura (`dataUpdatedAt` de React Query); 0 = aún sin lectura. Sin `summary` no se dice la antigüedad. */
  readonly readAt: number;
  /** Sin nada que actualizar (p. ej. sin búsqueda aplicada, ADR-0283 D1), `undefined`: el botón se ve deshabilitado. */
  readonly onRefresh: (() => void) | undefined;
  /** Acciones entre «Actualizar» y el menú «⋮» (p. ej. «Exportar»). */
  readonly actions?: ReactNode;
  /** El menú «⋮» con columnas y densidad; sin él, o en `compact` (no hay tabla), no se ofrece. */
  readonly options?: TableViewOptions<Column> | undefined;
}

/**
 * Barra de la tabla (D-050 y D-1023, al estilo de Gmail y Cloud Console), compartida por la bandeja de expedientes y la de
 * solicitudes: a la izquierda, la línea de resultado «25 expedientes en esta página · actualizado hace 2 min»; a la derecha,
 * Actualizar · acciones (Exportar) · Más, en ese orden y también en `compact` (D-041). La región en vivo existe desde el primer
 * render para que el lector anuncie la cantidad cuando llega (WCAG 4.1.3). El reloj de «hace 2 min» vive aquí y no en la
 * pantalla: solo esta barra se vuelve a pintar cada 30 s.
 *
 * Es una sola fila: la línea de resultado se estrecha (y, si no cabe, parte su texto) y las acciones siguen a su derecha. Así, en
 * `compact`, «Actualizar» queda en la línea de resultados (D-995).
 */
export function TableToolbar<Column extends string>({ texts, summary, readAt, onRefresh, actions, options }: Props<Column>) {
  const now = useNow();
  const compact = useWindowSizeClass() === 'compact';
  return (
    <div className="flex min-h-12 items-center gap-x-4">
      <div className="min-w-0 flex-1">
        <ResultLine summary={summary} readAt={summary === '' ? 0 : readAt} now={now} />
      </div>
      <div role="group" aria-label={texts.actionsLabel} className="flex shrink-0 items-center gap-2">
        <IconButton aria-label={texts.refresh} disabled={onRefresh === undefined} onClick={onRefresh}>
          <Icon name="refresh" />
        </IconButton>
        {actions}
        {!compact && options !== undefined && <TableOptionsMenu texts={texts} options={options} />}
      </div>
    </div>
  );
}
