/** Densidad de las filas: cómoda (48 dp) o compacta (40 dp); la preferencia guardada es de la pantalla. */
export type Density = 'comfortable' | 'compact';

/** Los textos de la barra de la tabla y de su menú «⋮»: la pantalla los pasa en su vocabulario. */
export interface TableToolbarTexts {
  /** Nombre accesible del botón de refrescar («Actualizar la bandeja»). */
  readonly refresh: string;
  /** Nombre del grupo de acciones de la barra («Acciones de la tabla»). */
  readonly actionsLabel: string;
  /** Nombre del botón «⋮» y de su menú. */
  readonly moreActions: string;
  /** Secciones del menú «⋮». */
  readonly columnsSection: string;
  readonly densitySection: string;
  readonly compactDensity: string;
}

/** Una columna que la persona puede mostrar u ocultar desde el menú «⋮». */
export interface TableColumnOption<Column extends string> {
  readonly id: Column;
  readonly label: string;
}

/** Lo que la persona elige sobre cómo ver la tabla: columnas visibles y densidad. Va en el menú «⋮». */
export interface TableViewOptions<Column extends string> {
  /** Las columnas que ofrece el menú, en el orden en que se activan. */
  readonly columns: ReadonlyArray<TableColumnOption<Column>>;
  readonly visible: readonly Column[];
  readonly onVisibleChange: (visible: Column[]) => void;
  readonly density: Density;
  readonly onDensityChange: (density: Density) => void;
}
