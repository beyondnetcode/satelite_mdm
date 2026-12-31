import { useId, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { FieldError } from "./FieldError.tsx";
import { layoutFor, type FieldDensity, type FieldLabelLayout } from "./field-density.ts";
import { Icon } from "./Icon.tsx";
import { joinClasses } from "./join-classes.ts";
import { UI_TEXTS } from './ui-texts.ts';

interface FieldBase {
  readonly label: string;
  /** Texto de apoyo bajo el campo; no sustituye a la etiqueta (WCAG 3.3.2). */
  readonly help?: ReactNode;
  readonly error?: string | undefined;
  readonly fieldId?: string;
  /** El valor difiere del vigente (P-07): borde `primary` de 2 dp, con el «Cambió: antes …» en la ayuda. */
  readonly changed?: boolean;
}

const CONTAINER = "relative flex flex-col gap-1";
/**
 * Etiqueta sobre el borde: ocupa como mucho el ancho del campo y se trunca en una sola línea, así nunca baja
 * sobre el valor escrito (el nombre accesible sigue siendo el texto completo).
 */
const LABEL =
  "pointer-events-none absolute inset-x-3 -top-2 z-10 flex text-body-small text-on-surface-variant peer-focus:text-primary peer-aria-invalid:text-error " +
  // Deshabilitado: la etiqueta también se atenúa (M3).
  "peer-disabled:text-on-surface/38";
/** El fondo de la muesca lo fija el contenedor (`--field-background`, UI-09): no asoma como un parche de otro tono. */
const LABEL_TEXT =
  "pointer-events-auto min-w-0 truncate bg-(--field-background) px-1";
const CONTROL =
  "peer h-14 w-full rounded-xs border border-outline bg-transparent px-4 text-body-large text-on-surface " +
  "placeholder:text-on-surface-variant hover:border-on-surface focus:border-2 focus:border-primary focus:outline-none " +
  "data-changed:border-2 data-changed:border-primary aria-invalid:border-error aria-invalid:focus:border-error disabled:border-on-surface/12 disabled:text-on-surface/38 disabled:hover:border-on-surface/12 " +
  // Solo lectura (`readOnly`): sin el hover ni el borde de 2 dp del foco, que lo harían pasar por editable.
  "read-only-field:hover:border-outline read-only-field:focus:border read-only-field:focus:border-outline";

/**
 * Marca de campo obligatorio de la suite (UI-SIL-001 §4.5): texto visible «(obligatorio)» en la etiqueta, en el idioma elegido, además de
 * `required`. No depende del color ni de un asterisco (WCAG 1.4.1 y 3.3.2). La usan todos los campos. Con `className`
 * (p. ej. `@2xl:sr-only`) queda solo para lectores cuando el encabezado de la columna ya lo marca (celda de tabla).
 */
export function RequiredMark({ required, className }: { readonly required?: boolean | undefined; readonly className?: string | undefined }) {
  if (required !== true) return null;
  if (className === undefined) return <> {UI_TEXTS.requiredMark}</>;
  return (
    <>
      {" "}
      <span className={className}>{UI_TEXTS.requiredMark}</span>
    </>
  );
}

function SupportingText({
  id,
  help,
  error,
  hidden = false,
}: {
  id: string;
  help?: ReactNode;
  error?: string | undefined;
  hidden?: boolean;
}) {
  if (error !== undefined && error !== "") {
    return (
      <>
        <FieldError id={id} message={error} />
        {help !== undefined && (
          <p
            className={
              hidden
                ? "sr-only"
                : "px-4 text-body-small text-on-surface-variant"
            }
          >
            {help}
          </p>
        )}
      </>
    );
  }
  return help === undefined ? null : (
    <p
      id={id}
      className={
        hidden ? "sr-only" : "px-4 text-body-small text-on-surface-variant"
      }
    >
      {help}
    </p>
  );
}

interface TextFieldProps
  extends
    FieldBase,
    Omit<ComponentPropsWithoutRef<"input">, "id" | "aria-invalid"> {
  /** Marca el campo inválido (`aria-invalid`) sin mensaje propio: el motivo está en un aviso asociado con `aria-describedby`. */
  readonly invalid?: boolean;
  /** Texto que solo oyen los lectores de pantalla, tras la etiqueta («1» en «Servicio 1»): la etiqueta visible queda corta (tablas). */
  readonly labelSuffix?: string;
  /**
   * `form` (por omisión) o `table`: en una celda de tabla cuyo encabezado nombra la columna, la etiqueta y el «(obligatorio)»
   * quedan para los lectores con la tabla ancha y la ayuda no ocupa alto (como en `MasterDataSelect`, G-1375).
   */
  readonly density?: FieldDensity;
  /** Con `density="table"`: obligatorio solo en esta fila (el encabezado no lo marca), así que la etiqueta se ve siempre. */
  readonly rowRequired?: boolean;
  /** @deprecated Desde `@suite/ui` 1.1.0: usa `density`. Clases del `labelSuffix`. Se retira en la 2.0.0, como `MasterDataField`. */
  readonly labelSuffixClassName?: string;
  /** @deprecated Desde `@suite/ui` 1.1.0: usa `density="table"`. La ayuda solo para lectores. Se retira en la 2.0.0. */
  readonly helpHidden?: boolean;
  /** @deprecated Desde `@suite/ui` 1.1.0: usa `density`. Clases del «(obligatorio)». Se retira en la 2.0.0. */
  readonly requiredMarkClassName?: string;
  /** @deprecated Desde `@suite/ui` 1.1.0: usa `density`. Clases de la etiqueta. Se retira en la 2.0.0. */
  readonly labelClassName?: string;
  /** Control al final del campo (p. ej. «Mostrar contraseña»): un botón de icono de 48 dp dentro del borde. */
  readonly finalAction?: ReactNode;
}

/**
 * Campo de texto delineado de M3 (56 dp). La etiqueta es siempre visible y persistente sobre el
 * borde, salvo en una celda de tabla cuyo encabezado ya la nombra (`density="table"`). Con error se
 * marca `aria-invalid` y el mensaje se asocia con `aria-describedby`.
 */
export function TextField(props: TextFieldProps) {
  // Compatibilidad de la 1.0.0: `@suite/ui` es singleton y un remote compilado con ella sigue pasando las clases sueltas.
  // eslint-disable-next-line @typescript-eslint/no-deprecated -- se leen solo para traducirlas a la disposición de la etiqueta.
  const { density, rowRequired, labelSuffixClassName, requiredMarkClassName, labelClassName, helpHidden, ...control } = props;
  const legacy = labelSuffixClassName !== undefined || requiredMarkClassName !== undefined || labelClassName !== undefined || helpHidden !== undefined;
  const layout: FieldLabelLayout = legacy
    ? { label: labelClassName, suffix: labelSuffixClassName ?? "sr-only", mark: requiredMarkClassName, helpHidden: helpHidden === true }
    : layoutFor({ density, rowRequired });
  return <TextFieldControl {...control} layout={layout} />;
}

type TextFieldControlProps = Omit<TextFieldProps, "density" | "rowRequired" | "labelSuffixClassName" | "requiredMarkClassName" | "labelClassName" | "helpHidden"> & {
  readonly layout: FieldLabelLayout;
};

function TextFieldControl({
  label,
  help,
  error,
  required,
  labelSuffix,
  layout,
  fieldId,
  changed,
  finalAction,
  invalid,
  className,
  ...rest
}: TextFieldControlProps) {
  const autoId = useId();
  const id = fieldId ?? autoId;
  const supportingTextId = `${id}-apoyo`;
  const hasSupportingText =
    (error !== undefined && error !== "") || help !== undefined;
  return (
    <div className={joinClasses(CONTAINER, className)}>
      <div className="relative">
        <input
          id={id}
          required={required}
          aria-required={required}
          aria-invalid={
            (error !== undefined && error !== "") || invalid === true
              ? true
              : undefined
          }
          aria-describedby={hasSupportingText ? supportingTextId : undefined}
          data-changed={changed === true ? "" : undefined}
          className={joinClasses(CONTROL, finalAction !== undefined && "pr-14")}
          {...rest}
        />
        <label htmlFor={id} className={joinClasses(LABEL, layout.label)}>
          <span className={LABEL_TEXT}>
            {label}
            {labelSuffix !== undefined && (
              <>
                {" "}
                <span className={layout.suffix}>{labelSuffix}</span>
              </>
            )}
            <RequiredMark required={required} className={layout.mark} />
          </span>
        </label>
        {finalAction !== undefined && (
          <div className="absolute top-1 right-1 z-20">{finalAction}</div>
        )}
      </div>
      <SupportingText
        id={supportingTextId}
        help={help}
        error={error}
        hidden={layout.helpHidden}
      />
    </div>
  );
}

export interface SelectOption {
  readonly id: string;
  readonly name: string;
  /** Datos que distinguen a una opción de otra con el mismo nombre: columnas de la búsqueda ampliada del campo. */
  readonly attributes?: Readonly<Record<string, string>>;
}

interface SelectFieldProps
  extends
    FieldBase,
    Omit<
      ComponentPropsWithoutRef<"select">,
      "id" | "aria-invalid" | "children"
    > {
  readonly options: readonly SelectOption[];
  readonly emptyText?: string;
}

/** Menú desplegable de solo selección con la plataforma (`<select>`): teclado y lector de pantalla nativos. */
export function SelectField({
  label,
  help,
  error,
  required,
  fieldId,
  changed,
  options,
  emptyText = UI_TEXTS.select,
  className,
  ...rest
}: SelectFieldProps) {
  const autoId = useId();
  const id = fieldId ?? autoId;
  const supportingTextId = `${id}-apoyo`;
  const hasSupportingText =
    (error !== undefined && error !== "") || help !== undefined;
  return (
    <div className={joinClasses(CONTAINER, className)}>
      <div className="relative">
        <select
          id={id}
          required={required}
          aria-required={required}
          aria-invalid={error !== undefined && error !== "" ? true : undefined}
          aria-describedby={hasSupportingText ? supportingTextId : undefined}
          data-changed={changed === true ? "" : undefined}
          // `*:`: las opciones llevan fondo y texto propios; sin ellos, la lista nativa queda blanca con el texto claro del tema oscuro.
          className={joinClasses(
            CONTROL,
            "appearance-none pr-12 *:bg-surface-container-high *:text-on-surface",
          )}
          {...rest}
        >
          <option value="">{emptyText}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
        <label htmlFor={id} className={LABEL}>
          <span className={LABEL_TEXT}>
            {label}
            <RequiredMark required={required} />
          </span>
        </label>
        <Icon
          name="expand_more"
          className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-on-surface-variant"
        />
      </div>
      <SupportingText id={supportingTextId} help={help} error={error} />
    </div>
  );
}

interface TextAreaFieldProps
  extends
    FieldBase,
    Omit<ComponentPropsWithoutRef<"textarea">, "id" | "aria-invalid"> {
  readonly max?: number;
  readonly currentValue?: string;
}

/** Texto multilínea con contador visible («120 / 500»). */
export function TextAreaField({
  label,
  help,
  error,
  required,
  fieldId,
  changed,
  className,
  max,
  currentValue,
  ...rest
}: TextAreaFieldProps) {
  const autoId = useId();
  const id = fieldId ?? autoId;
  const supportingTextId = `${id}-apoyo`;
  const hasSupportingText =
    (error !== undefined && error !== "") || help !== undefined;
  return (
    <div className={joinClasses(CONTAINER, className)}>
      <div className="relative">
        <textarea
          id={id}
          required={required}
          aria-required={required}
          aria-invalid={error !== undefined && error !== "" ? true : undefined}
          aria-describedby={hasSupportingText ? supportingTextId : undefined}
          data-changed={changed === true ? "" : undefined}
          maxLength={max}
          className={joinClasses(CONTROL, "min-h-28 py-4")}
          {...rest}
        />
        <label htmlFor={id} className={LABEL}>
          <span className={LABEL_TEXT}>
            {label}
            <RequiredMark required={required} />
          </span>
        </label>
      </div>
      <div className="flex justify-between gap-2">
        <div className="min-w-0 flex-1">
          <SupportingText id={supportingTextId} help={help} error={error} />
        </div>
        {max !== undefined && currentValue !== undefined && (
          <span className="px-4 text-body-small text-on-surface-variant">
            {currentValue.length} / {max}
          </span>
        )}
      </div>
    </div>
  );
}
