import { Skeleton } from '../Loading.tsx';
import { joinClasses } from '../join-classes.ts';

interface SkeletonRowsProps {
  readonly count?: number;
  /**
   * Alto de cada fila: por omisión el de la fila de una línea de la tabla (`h-row-one-line`, 48 dp, D-994 §4); o el del
   * elemento de la lista (`h-22`, 88 dp).
   */
  readonly rowClassName?: string;
  /** Imita también la cabecera de la tabla (48 dp con su divisor). */
  readonly header?: boolean;
}

/** Marcas de una fila: el identificador y dos datos más cortos, con el ancho de la columna fija delante. */
function SkeletonLine() {
  return (
    <>
      <Skeleton className="h-4 w-24 shrink-0" />
      <Skeleton className="h-4 w-1/3" />
      <Skeleton className="h-4 w-1/5" />
    </>
  );
}

/**
 * Marcadores de carga de una lista o tabla con la forma del contenido final: cada fila reserva el alto real de la fila
 * que la sustituye (por defecto la de una línea, 48 dp, D-994 §4), sin hueco entre filas y con el mismo divisor de 1 dp
 * y, si se pide, la cabecera. Reservan el alto para que nada salte al llegar los datos (CLS). No lleva `data-density`:
 * la densidad es de la tabla que llega.
 */
export function SkeletonRows({ count = 8, rowClassName = 'h-row-one-line', header = false }: SkeletonRowsProps) {
  const row = 'flex items-center gap-6 border-b border-outline-variant px-3';
  return (
    <div className="flex flex-col" aria-hidden="true">
      {header && (
        <div className={joinClasses(row, 'h-table-header')}>
          <Skeleton className="h-3 w-20 shrink-0" />
          <Skeleton className="h-3 w-16" />
        </div>
      )}
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={joinClasses(row, rowClassName)}>
          <SkeletonLine />
        </div>
      ))}
    </div>
  );
}
