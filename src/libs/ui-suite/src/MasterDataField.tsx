import { layoutFor } from './field-density.ts';
import { MasterDataCombobox, type MasterDataCommonProps, type MasterDataLayoutProps } from './master-data-combobox.tsx';

export type { MasterDataDensity } from './master-data-combobox.tsx';

/** Campo de un maestro, con su densidad (`form` o `table`) en vez de clases sueltas para cada parte de la etiqueta. */
export interface MasterDataSelectProps extends MasterDataCommonProps, MasterDataLayoutProps {}

export type MasterDataAutocompleteProps = MasterDataSelectProps;

/**
 * Menú desplegable con filtrado, de solo selección (UX-SIL-001 §3.6): campo de texto delineado de 56 dp con la lista de un
 * maestro. Hacer clic o las flechas abren la lista; escribir filtra (sin tildes ni mayúsculas, `foldSearchText`); solo se
 * puede elegir una opción de la lista: SIL no crea maestros, así que no hay «Agregar nuevo» (R-08). Patrón combobox del APG
 * (ARIA 1.2): flechas, Inicio y Fin, `Enter` elige, `Escape` cierra. Un campo opcional ofrece «Sin selección».
 */
export function MasterDataSelect({ density, rowRequired, labelRest, ...props }: MasterDataSelectProps) {
  return <MasterDataCombobox {...props} mode="select" layout={layoutFor({ density, rowRequired })} labelRest={labelRest} />;
}

/**
 * Campo de texto con sugerencias de un maestro: la lista no se abre al hacer clic, solo al escribir, con las coincidencias;
 * sin flecha de menú. Borrar el texto quita el valor. Con `searchModal`, el «···» abre la búsqueda ampliada.
 */
export function MasterDataAutocomplete({ density, rowRequired, labelRest, ...props }: MasterDataAutocompleteProps) {
  return <MasterDataCombobox {...props} mode="autocomplete" layout={layoutFor({ density, rowRequired })} labelRest={labelRest} />;
}

interface MasterDataFieldProps extends MasterDataCommonProps {
  /** Variante con sugerencias: `MasterDataAutocomplete`. */
  readonly suggestOnType?: boolean;
  /** Clases del `labelSuffix` (por defecto `sr-only`). */
  readonly labelSuffixClassName?: string;
  /** Clases del «(obligatorio)». */
  readonly requiredMarkClassName?: string;
  /** Clases de la etiqueta. */
  readonly labelClassName?: string;
  /** La ayuda solo la oyen los lectores de pantalla. */
  readonly helpHidden?: boolean;
}

/**
 * @deprecated Desde `@suite/ui` 1.1.0: usa `MasterDataSelect` o `MasterDataAutocomplete`, con `density="table"` en una celda
 * de tabla en vez de las clases de cada parte de la etiqueta. Se conserva con su API de la 1.0.0 porque `@suite/ui` es un
 * compartido `singleton` de la federación: un remote compilado con la 1.0.0 recibe la del anfitrión y sigue llamándolo
 * así. Se retira en la 2.0.0.
 */
export function MasterDataField({ suggestOnType = false, labelSuffixClassName = 'sr-only', requiredMarkClassName, labelClassName, helpHidden = false, ...props }: MasterDataFieldProps) {
  return (
    <MasterDataCombobox
      {...props}
      mode={suggestOnType ? 'autocomplete' : 'select'}
      layout={{ label: labelClassName, suffix: labelSuffixClassName, mark: requiredMarkClassName, helpHidden }}
    />
  );
}
