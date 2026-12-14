import { useState, type ReactNode } from 'react';
import { Icon } from '../../Icon.tsx';
import { joinClasses } from '../../join-classes.ts';

/*
 * Los grupos de `CollectionView`: filas seguidas con la misma clave bajo una cabecera que se pliega y se despliega, en la tabla y en la
 * galería. La vista no reordena ni consulta: junta lo que ya llegó en orden.
 */

/**
 * Agrupación de filas CONTIGUAS bajo una cabecera que se pliega y se despliega (p. ej. las órdenes de un expediente). El orden lo pone
 * quien pasa las filas —el servidor, para que un grupo no se parta entre páginas—: la lista no reordena, solo junta las seguidas que
 * comparten clave. En la tabla, un `<tbody>` por grupo con su cabecera (`th scope="rowgroup"`); en la galería, una sección por grupo.
 */
export interface CollectionRowGroups<Row> {
  /** La clave del grupo de una fila; las filas seguidas con la misma clave forman un grupo. */
  readonly key: (row: Row) => string;
  /** Lo que muestra la cabecera del grupo, con sus filas (su código, sus datos y cuántas filas tiene). Es el nombre de su botón. */
  readonly header: (rows: readonly Row[]) => ReactNode;
  /** El nombre de la sección del grupo en la galería (el mismo texto que la cabecera, sin formato). */
  readonly label: (rows: readonly Row[]) => string;
}

/** Un grupo de filas seguidas con la misma clave. */
interface RowGroup<Row> {
  readonly key: string;
  readonly rows: readonly Row[];
}

/** Las filas seguidas con la misma clave, en el orden en que llegan; una clave que reaparece abre otro grupo. */
export function contiguousGroups<Row>(rows: readonly Row[], keyOf: (row: Row) => string): ReadonlyArray<RowGroup<Row>> {
  const groups: Array<{ key: string; rows: Row[] }> = [];
  for (const row of rows) {
    const key = keyOf(row);
    const last = groups.at(-1);
    if (last?.key === key) last.rows.push(row);
    else groups.push({ key, rows: [row] });
  }
  return groups;
}

/** Los grupos plegados, por clave: el estado es de la vista (no consulta nada). */
export function useCollapsedGroups(): { readonly isCollapsed: (key: string) => boolean; readonly toggle: (key: string) => void } {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  return {
    isCollapsed: (key) => collapsed.has(key),
    toggle: (key) =>
      setCollapsed((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      }),
  };
}

/** El botón de la cabecera de un grupo: todo su ancho, con el chevrón que dice si está desplegado (`aria-expanded`). */
export function GroupToggle({ expanded, onToggle, children }: { readonly expanded: boolean; readonly onToggle: () => void; readonly children: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className="state-layer flex min-h-12 w-full cursor-pointer items-center gap-2 px-3 py-2 text-start text-title-small text-on-surface-variant"
    >
      <Icon name="expand_more" className={joinClasses('size-6 shrink-0 transition-transform motion-reduce:transition-none', !expanded && '-rotate-90')} />
      <span className="min-w-0 flex-1">{children}</span>
    </button>
  );
}
