/**
 * Densidad de un campo. `form`: campo de formulario. `table`: celda de una tabla cuyo encabezado nombra la columna (y marca
 * lo obligatorio) desde `@2xl`: con la tabla ancha la etiqueta y el «(obligatorio)» quedan para los lectores de pantalla y,
 * con la tabla apilada, se ven; la ayuda solo la oyen los lectores (no ocupa alto en la celda). La usan `TextField`,
 * `MasterDataSelect` y `MasterDataAutocomplete` (G-1375).
 */
export type FieldDensity = 'form' | 'table';

/** Clases de cada parte de la etiqueta y si la ayuda solo la oyen los lectores: las fija la densidad. */
export interface FieldLabelLayout {
  readonly label?: string | undefined;
  readonly rest?: string | undefined;
  readonly suffix: string;
  readonly mark?: string | undefined;
  readonly helpHidden: boolean;
}

/** Con la tabla ancha (contenedor de `@2xl`) el encabezado de la columna ya lo dice: queda para lectores de pantalla. */
const IN_HEADER = '@2xl:sr-only';

/** Clases de la etiqueta según la densidad y si el campo es obligatorio solo en su fila. */
export function layoutFor({ density = 'form', rowRequired = false }: { readonly density?: FieldDensity | undefined; readonly rowRequired?: boolean | undefined }): FieldLabelLayout {
  if (density === 'form') return { suffix: 'sr-only', helpHidden: false };
  if (rowRequired) return { rest: IN_HEADER, suffix: 'sr-only', helpHidden: true };
  return { label: IN_HEADER, rest: IN_HEADER, suffix: 'sr-only', mark: IN_HEADER, helpHidden: true };
}
