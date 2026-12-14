import { useId, useRef, useState, type RefObject } from 'react';
import type { FieldDensity, FieldLabelLayout } from './field-density.ts';
import type { SelectOption } from './Fields.tsx';
import { joinClasses } from './join-classes.ts';
import { MasterDataSearchDialog, worthSearching } from './MasterDataSearchDialog.tsx';
import { FieldLabel, SupportingTexts, TrailingControls } from './master-data-field-parts.tsx';
import { OptionList } from './master-data-option-list.tsx';
import { useComboboxState, type ComboboxState } from './use-master-data-combobox.ts';

/**
 * Núcleo común de los campos de un maestro (`MasterDataSelect`, `MasterDataAutocomplete` y el `MasterDataField` de
 * compatibilidad): el combobox del APG (ARIA 1.2) sobre el campo delineado de 56 dp de M3, su lista flotante, el «···»
 * de la búsqueda ampliada y el texto de apoyo. Interno de la librería: lo público son las variantes.
 */

/** Lo que comparten todas las variantes. */
export interface MasterDataCommonProps {
  readonly label: string;
  readonly options: readonly SelectOption[];
  /** Nombre del campo en el formulario: el valor que viaja es el id de la opción. */
  readonly name?: string;
  /** Controlado: el id elegido. */
  readonly value?: string;
  /** No controlado: el id con que empieza. */
  readonly defaultValue?: string;
  readonly onValueChange?: (id: string) => void;
  readonly required?: boolean;
  /** Texto que solo oyen los lectores de pantalla, tras la etiqueta («1» en «Servicio 1»). */
  readonly labelSuffix?: string;
  readonly error?: string | undefined;
  readonly help?: string | undefined;
  readonly fieldId?: string;
  /** Mientras llegan las opciones: «Cargando opciones…» dentro del campo. */
  readonly loading?: boolean;
  /** El valor difiere del vigente (P-07): borde `primary` de 2 dp. */
  readonly changed?: boolean;
  /** El campo no aplica: se ve atenuado, no se abre ni se edita (el valor que viaja es el de `value`). */
  readonly disabled?: boolean;
  /** Maestro del que salen las opciones: «clientes». Sirve para el aviso de un valor no proyectado. */
  readonly masterData?: string;
  /** Suma un «···» dentro del campo que abre un diálogo de búsqueda sobre la lista (formulario de solicitud). */
  readonly searchModal?: boolean;
  /**
   * Búsqueda en el servidor: avisa de lo que se escribe, en el campo o en el «···», para que quien lo usa traiga las opciones
   * de ese texto (p. ej. los puertos de MDM, que no se pueden listar enteros). El campo sigue filtrando en local lo que
   * recibe (salvo `matchedIds`), y con `searchModal` el «···» se ofrece siempre: la lista no se conoce de antemano.
   */
  readonly onTextChange?: (text: string) => void;
  /**
   * Con la búsqueda en el servidor: los ids que el servidor ya encontró para lo escrito (por código, subpartida o IMO, no solo
   * por nombre). La lista y el «···» los muestran tal cual, sin volver a filtrarlos por nombre; las demás opciones (p. ej. la
   * elegida) se filtran como siempre. Sin esto, el campo filtra todo en local.
   */
  readonly matchedIds?: readonly string[];
  /** Lo que dice la lista cuando no hay opciones que mostrar; por defecto, «No hay coincidencias.». */
  readonly emptyText?: string;
  readonly className?: string;
  /** Con `''`, el campo recibe el foco al abrirse el `ModalDialog` que lo contiene (como en `TextField`). */
  readonly 'data-autofocus'?: string | undefined;
}

/** Densidad del campo de un maestro: la de `field-density.ts`, con su nombre de la 1.1.0. */
export type MasterDataDensity = FieldDensity;

/** Lo que una variante pública añade al núcleo para colocar la etiqueta según su densidad. */
export interface MasterDataLayoutProps {
  readonly density?: MasterDataDensity;
  /**
   * Con `density="table"`: el campo es obligatorio solo en esta fila (el encabezado de la columna no lo marca), así que la
   * etiqueta y su «(obligatorio)» se ven también con la tabla ancha. P. ej., la tecnología de un contenedor RH o RF.
   */
  readonly rowRequired?: boolean;
  /**
   * Resto de la etiqueta que el encabezado ya dice: «de contenedor» tras «Tipo». Se ve en un formulario y con la tabla
   * apilada; con la tabla ancha solo lo oyen los lectores de pantalla.
   */
  readonly labelRest?: string;
}

/** `select`: se abre al hacer clic y elige. `autocomplete`: texto con sugerencias que solo se abren al escribir. */
export type MasterDataMode = 'select' | 'autocomplete';

export interface MasterDataComboboxProps extends MasterDataCommonProps {
  readonly mode: MasterDataMode;
  readonly layout: FieldLabelLayout;
  readonly labelRest?: string | undefined;
}

/** El mensaje de error: el recibido o, si el valor elegido no está entre las opciones (no proyectado), el aviso. */
function errorText(props: MasterDataComboboxProps, chosen: string, chosenName: string): string | undefined {
  if (props.error !== undefined && props.error !== '') return props.error;
  const notProjected = chosen !== '' && chosenName === '' && props.options.length > 0 && props.loading !== true;
  return notProjected ? `No encontramos ${chosen} en el maestro de ${props.masterData ?? 'este campo'}. Sin él no se puede registrar la solicitud.` : undefined;
}

/** Relleno derecho del texto: deja sitio a la flecha (selección) y al «···». */
function trailingPadding(mode: MasterDataMode, withSearch: boolean): string {
  if (mode === 'autocomplete') return withSearch ? 'pr-14' : 'pr-4';
  return withSearch ? 'pr-20' : 'pr-12';
}

/**
 * Menú desplegable con filtrado, de solo selección (UX-SIL-001 §3.6): campo de texto delineado de 56 dp con la lista de
 * un maestro. Escribir filtra; solo se puede elegir una opción de la lista: SIL no crea maestros, así que no hay «Agregar
 * nuevo» (R-08). Un campo opcional ofrece «Sin selección».
 */
export function MasterDataCombobox(props: MasterDataComboboxProps) {
  const { label, options, name, labelSuffix, labelRest, fieldId, layout, onTextChange, className } = props;
  const autoId = useId();
  const id = fieldId ?? autoId;
  const entry = useRef<HTMLInputElement>(null);
  const state = useComboboxState(props, entry);
  const [searching, setSearching] = useState(false);
  // El «···» solo aparece donde la búsqueda ampliada aporta algo: listas largas o con datos que distinguen a las opciones.
  // Con la búsqueda en el servidor, siempre: lo que la lista tendrá no se sabe hasta escribir.
  const withSearch = props.searchModal === true && (onTextChange !== undefined || worthSearching(options));
  const errorMessage = errorText(props, state.chosen, state.chosenName);
  const emptyText = props.emptyText ?? 'No hay coincidencias.';

  return (
    <div className={joinClasses('relative flex min-w-0 flex-col gap-1', className)}>
      <div className="relative">
        {name !== undefined && <input type="hidden" name={name} value={state.chosen} />}
        <ComboboxInput id={id} entry={entry} props={props} state={state} errorMessage={errorMessage} withSearch={withSearch} />
        <FieldLabel htmlFor={id} label={label} rest={labelRest} suffix={labelSuffix} required={props.required === true} layout={layout} />
        <TrailingControls props={props} open={state.open} withSearch={withSearch} onSearch={() => setSearching(true)} />
        {state.open && <OptionList id={id} label={label} anchor={entry} state={state} emptyText={emptyText} />}
      </div>
      <SupportingTexts id={`${id}-apoyo`} errorMessage={errorMessage} help={props.help} helpHidden={layout.helpHidden} />
      {withSearch && (
        <MasterDataSearchDialog
          label={label}
          options={options}
          chosen={state.chosen}
          {...(onTextChange === undefined ? {} : { onTextChange, emptyText })}
          {...(props.matchedIds === undefined ? {} : { matchedIds: props.matchedIds })}
          open={searching}
          onClose={() => setSearching(false)}
          onSelect={(option) => {
            state.choose(option);
            setSearching(false);
          }}
        />
      )}
    </div>
  );
}

interface ComboboxInputProps {
  readonly id: string;
  readonly entry: RefObject<HTMLInputElement | null>;
  readonly props: MasterDataComboboxProps;
  readonly state: ComboboxState;
  readonly errorMessage: string | undefined;
  readonly withSearch: boolean;
}

/** El campo de texto con rol `combobox` (APG): la lista se maneja desde aquí con `aria-activedescendant`. */
function ComboboxInput({ id, entry, props, state, errorMessage, withSearch }: ComboboxInputProps) {
  const loading = props.loading === true;
  const text = state.typed ?? state.chosenName;
  const activeOption = state.open && state.rows[state.active] !== undefined ? `${id}-opcion-${state.active}` : undefined;
  return (
    <input
      ref={entry}
      id={id}
      type="text"
      role="combobox"
      autoComplete="off"
      aria-expanded={state.open}
      aria-controls={state.open ? `${id}-lista` : undefined}
      aria-autocomplete="list"
      aria-activedescendant={activeOption}
      aria-required={props.required === true}
      aria-invalid={errorMessage === undefined ? undefined : true}
      aria-describedby={errorMessage !== undefined || props.help !== undefined ? `${id}-apoyo` : undefined}
      aria-busy={loading}
      disabled={props.disabled === true}
      data-changed={props.changed === true ? '' : undefined}
      data-autofocus={props['data-autofocus']}
      value={loading ? '' : text}
      // Un valor largo se corta con «…» y se lee entero al pasar el cursor.
      title={loading || text === '' ? undefined : text}
      placeholder={loading ? 'Cargando opciones…' : undefined}
      onChange={state.onInput}
      onClick={state.openPanel}
      onFocus={(event) => event.target.select()}
      onBlur={state.close}
      onKeyDown={state.onKeyDown}
      className={joinClasses(
        'peer h-14 w-full rounded-xs border border-outline bg-transparent pl-4 text-body-large text-ellipsis text-on-surface placeholder:text-on-surface-variant',
        'focus:border-2 focus:border-primary focus:outline-none data-changed:border-2 data-changed:border-primary',
        'aria-invalid:border-error aria-invalid:focus:border-error disabled:border-on-surface/12 disabled:text-on-surface/38',
        trailingPadding(props.mode, withSearch),
      )}
    />
  );
}
