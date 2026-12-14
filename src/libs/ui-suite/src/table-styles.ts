/**
 * Clases de la tabla de datos de M3 (UI-SIL-001 §4.7, UI-03). M3 no tiene componente de tabla (G-136): es una
 * composición con tokens. Plana: sin caja exterior ni radio, cabecera sin fondo con un divisor de 1 dp debajo,
 * filas con divisor y un solo relleno horizontal de 16 dp en todas las tablas. Las alturas salen de los tokens de
 * componente de `theme.css` (`h-row-two-lines` 56 dp, `h-row-one-line` 48 dp, `h-table-header` 48 dp), que bajan
 * a 44, 40 y 40 dp con la densidad compacta (`data-density="compact"`).
 */
export const TABLE_STYLES = {
  /**
   * Contenedor: sin borde ni radio; solo desplaza si no cabe. Uso exclusivo de `TableRegion`, que además lo vuelve una
   * región enfocable cuando desborda (WCAG 2.1.1): ninguna pantalla lo aplica a mano (lo vigila `hygiene.test.ts`).
   */
  wrapper: 'overflow-x-auto',
  table: 'w-full border-collapse',
  /** Fila de cabecera: el divisor decorativo de 1 dp (`outline-variant`). */
  headerRow: 'border-b border-outline-variant',
  headerCell: 'h-table-header whitespace-nowrap px-4 text-left align-middle text-title-small text-on-surface-variant',
  /** Fila de dato: divisor de 1 dp. La capa de estado y el foco hacia dentro vienen de `row-state`. */
  row: 'border-b border-outline-variant',
  /** Fila de una línea (48 dp) y de dos líneas (56 dp) con su divisor, para quien no compone la altura a mano. */
  rowOneLine: 'h-row-one-line border-b border-outline-variant',
  rowTwoLines: 'h-row-two-lines border-b border-outline-variant',
  /** Celdas: una línea (48 dp) o dos (56 dp). */
  cell: 'px-4 align-middle text-body-medium',
  /**
   * Política de columnas (se suma a `cell`). Sin ella, cuando la tabla no cabe, cada columna cae a su ancho mínimo de
   * contenido: el texto libre se parte en tres líneas mientras un estado o una fecha ocupan el doble, y las filas salen
   * de alturas distintas. Cada columna declara su comportamiento:
   * - `cellText`: texto libre (nombre, descripción). Se parte solo pasado un mínimo legible de 192 dp.
   * - `cellTruncate`: texto libre en una sola línea con puntos suspensivos (rejillas anchas como la sábana); quien la
   *   usa da el texto completo en `title` o en la ficha.
   * - `cellNowrap`: códigos, estados, catálogos cortos y vigencias: nunca se parten.
   * - `cellNumeric`: cifras y fechas: a la derecha, sin partir y con cifras tabulares para que se alineen.
   */
  cellText: 'min-w-48',
  cellTruncate: 'max-w-80 truncate',
  cellNowrap: 'whitespace-nowrap',
  cellNumeric: 'whitespace-nowrap text-right tabular-nums',
  /** Celda del menú de acciones de la fila, al final y estrecha (el botón trae su objetivo de 48 dp). */
  actionsCell: 'w-14 px-1 text-right align-middle',
  /** Enlace de la fila: ocupa toda la fila con `::after`, así que la fila entera es el objetivo (WCAG 2.5.8). */
  rowLink:
    'text-body-medium-emphasized text-primary underline-offset-2 after:absolute after:inset-0 hover:underline focus-visible:outline-none',
  /**
   * Código de la fila como enlace que abre su hoja (editar para quien puede, ver para quien no) en los mantenimientos
   * sin ficha propia. Sin `::after`: esas filas llevan además su menú de acciones, que no debe quedar tapado.
   */
  codeButton:
    'cursor-pointer text-left text-body-medium-emphasized text-primary underline-offset-2 hover:underline focus-visible:underline',
  /** Segunda línea de la celda de identificador: el cliente. */
  secondaryLine: 'block truncate text-body-small text-on-surface-variant',
} as const;
