import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { joinClasses } from '../join-classes.ts';

interface CardListProps<Row> {
  /** Nombre accesible de la lista. */
  readonly label: string;
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  readonly rowHref: (row: Row) => string;
  readonly rowState?: unknown;
  /**
   * Titular del elemento: es el enlace, y todo el elemento es su objetivo táctil. Admite marcado en línea (p. ej. un
   * código con `translate="no"`), nunca otro elemento interactivo.
   */
  readonly title: (row: Row) => ReactNode;
  /** Dato breve a la derecha del titular (p. ej. la fecha de creación). */
  readonly meta?: (row: Row) => ReactNode;
  /** Líneas de apoyo y etiquetas debajo del titular. */
  readonly body: (row: Row) => ReactNode;
  /**
   * Elemento de lista de tres líneas de M3, de 88 dp (R-18, UI-SIL-001 §4.7): titular y dos líneas de apoyo seguidas,
   * sin separación entre ellas. Sin él, las líneas de apoyo van separadas 8 dp y el alto sale del contenido.
   */
  readonly threeLine?: boolean;
}

/**
 * Lista de `compact` de una bandeja (composición de M3, D-021): la versión de la tabla de datos para
 * pantallas angostas (SIL y MDM). Plana como la tabla (UI-SIL-001 §4.7): sin caja ni radio, con un divisor de 1 dp
 * arriba y bajo cada elemento, de borde a borde. Un elemento por fila, con el identificador como titular enlazado, un
 * dato breve al final y las demás columnas como apoyo. Todo el elemento es el objetivo táctil.
 */
export function CardList<Row>({ label, rows, rowKey, rowHref, rowState, title, meta, body, threeLine = false }: CardListProps<Row>) {
  return (
    <ul aria-label={label} className="border-t border-outline-variant">
      {rows.map((row) => (
        <li
          key={rowKey(row)}
          className={joinClasses('relative flex flex-col border-b border-outline-variant px-4 py-3 row-state', threeLine ? 'min-h-22 justify-center' : 'gap-2')}
        >
          <div className={joinClasses('flex justify-between gap-2', threeLine ? 'items-center' : 'items-baseline')}>
            <Link to={rowHref(row)} state={rowState} className="text-body-large-emphasized text-primary tabular-nums after:absolute after:inset-0">
              {title(row)}
            </Link>
            {meta !== undefined && <span className="text-label-small text-on-surface-variant tabular-nums">{meta(row)}</span>}
          </div>
          {body(row)}
        </li>
      ))}
    </ul>
  );
}
