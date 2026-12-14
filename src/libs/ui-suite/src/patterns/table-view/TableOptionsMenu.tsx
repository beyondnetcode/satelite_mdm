import { ActionMenu } from '../../ActionMenu.tsx';
import type { TableToolbarTexts, TableViewOptions } from './types.ts';

interface Props<Column extends string> {
  readonly texts: Pick<TableToolbarTexts, 'moreActions' | 'columnsSection' | 'densitySection' | 'compactDensity'>;
  readonly options: TableViewOptions<Column>;
}

/**
 * Menú del botón de icono «Más», en dos secciones separadas por un divisor: «Columnas», qué columnas se ven, y
 * «Densidad», la de la tabla (R-20 del rediseño). Las columnas se reactivan en el orden de `options.columns`, sea cual
 * sea el orden en que se fueron activando. Qué se hace con la elección (la dirección, la sesión) lo decide la pantalla.
 */
export function TableOptionsMenu<Column extends string>({ texts, options }: Props<Column>) {
  const { columns, visible, onVisibleChange, density, onDensityChange } = options;
  function toggle(column: Column): void {
    onVisibleChange(visible.includes(column) ? visible.filter((id) => id !== column) : columns.map((option) => option.id).filter((id) => id === column || visible.includes(id)));
  }
  return (
    <ActionMenu
      label={texts.moreActions}
      items={[
        { type: 'section', id: 'seccion-columnas', label: texts.columnsSection },
        ...columns.map((column) => ({
          id: column.id,
          label: column.label,
          type: 'checkbox' as const,
          checked: visible.includes(column.id),
          onSelect: () => toggle(column.id),
        })),
        { type: 'divider', id: 'separador-densidad' },
        { type: 'section', id: 'seccion-densidad', label: texts.densitySection },
        // R-20 y D-994: filas de 48 dp (cómoda) o de 40 dp (compacta); la fila entera sigue siendo el objetivo (WCAG 2.5.8).
        {
          id: 'densidad',
          label: texts.compactDensity,
          type: 'checkbox' as const,
          checked: density === 'compact',
          onSelect: () => onDensityChange(density === 'compact' ? 'comfortable' : 'compact'),
        },
      ]}
    />
  );
}
