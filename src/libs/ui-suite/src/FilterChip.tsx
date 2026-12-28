import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { useDisclosure } from './use-disclosure.ts';
import { useKeepInViewport } from './use-keep-in-viewport.ts';
import { CheckboxControl } from './selection-control.tsx';

export interface FilterOption<T extends string> {
  readonly value: T;
  readonly label: string;
  /** No se puede marcar (p. ej. se alcanzó el máximo de la selección); si ya está marcada, se puede desmarcar. */
  readonly disabled?: boolean;
}

interface FilterChipProps<T extends string> {
  readonly label: string;
  readonly options: ReadonlyArray<FilterOption<T>>;
  readonly selection: readonly T[];
  readonly onChange: (selection: T[]) => void;
  /** Valor del chip sin selección: «Contenedor: Todos». Sin él, el chip solo muestra su etiqueta. */
  readonly noSelectionText?: string;
  /** Texto del chip con varias opciones marcadas (por omisión, «N seleccionados»). */
  readonly summary?: (labels: readonly string[]) => string;
  /**
   * Alto visible del chip: 32 dp (D-994, D-037: el de toda la suite) con el objetivo táctil de 48 dp por `target-48`
   * (ADR-0110 §2.3). Los 48 dp quedan solo por compatibilidad.
   */
  readonly containerHeight?: 32 | 48;
}

/** Clase del alto visible de un chip de filtro: el token de 32 dp (`h-chip`, D-994) o, por compatibilidad, 48 dp. */
export function chipHeightClass(containerHeight: 32 | 48 = 32): string {
  return containerHeight === 32 ? 'h-chip' : 'h-12';
}

interface FilterChipStyleOptions {
  /** Con selección: relleno `secondary-container` sin borde; sin ella, borde `outline`. */
  readonly applied: boolean;
  /** Alto visible (ver `chipHeightClass`); por omisión, 32 dp. */
  readonly containerHeight?: 32 | 48 | undefined;
  /** Lleva icono inicial (por omisión, el «✓» de la selección: solo si `applied`). Con icono, 8 dp a la izquierda; sin él, 16 dp. */
  readonly leadingIcon?: boolean | undefined;
  /** Lleva icono final (el desplegable o «quitar»): 8 dp a la derecha; sin él, 16 dp. Por omisión, sí. */
  readonly trailingIcon?: boolean | undefined;
}

/**
 * Estilo único del filter chip de M3 en la suite (forma `small`, `label-large`, 32 dp con objetivo de 48 dp): lo usan
 * `FilterChip`, el chip de rango de fechas y los chips de las barras y hojas de filtros, para que todos midan y se
 * vean igual. El relleno lateral sigue la anatomía de M3: 8 dp junto a un icono y 16 dp sin él.
 */
export function filterChipStyles({ applied, containerHeight = 32, leadingIcon = applied, trailingIcon = true }: FilterChipStyleOptions): string {
  return joinClasses(
    'state-layer target-48 inline-flex cursor-pointer items-center gap-2 rounded-full text-label-large',
    chipHeightClass(containerHeight),
    leadingIcon ? 'pl-2' : 'pl-4',
    trailingIcon ? 'pr-2' : 'pr-4',
    applied ? 'bg-secondary-container text-on-secondary-container' : 'border border-outline text-on-surface-variant',
  );
}

/**
 * Filter chip con menú de selección múltiple (forma `small`). El menú es un grupo de
 * casillas nativas: `Escape` lo cierra y devuelve el foco al chip; un clic fuera también lo cierra.
 */
export function FilterChip<T extends string>({ label, options, selection, onChange, noSelectionText, summary: summarize, containerHeight = 32 }: FilterChipProps<T>) {
  const { open, toggle, pinContainer, pinButton, panelId, onKeyDown } = useDisclosure();
  const keepInViewport = useKeepInViewport();
  const applied = selection.length > 0;
  const labels = selection.map((value) => options.find((o) => o.value === value)?.label ?? value);
  const summary = selection.length === 1 ? (labels[0] ?? '') : (summarize?.(labels) ?? `${selection.length} seleccionados`);

  return (
    <div ref={pinContainer} role="presentation" className="relative" onKeyDown={onKeyDown}>
      <button
        ref={pinButton}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        className={joinClasses(filterChipStyles({ applied, containerHeight }), 'whitespace-nowrap')}
      >
        {applied && <Icon name="check" className="size-4.5" />}
        {applied ? `${label}: ${summary}` : noSelectionText === undefined ? label : `${label}: ${noSelectionText}`}
        <Icon name="expand_more" className="size-4.5" />
      </button>
      {open && (
        <fieldset
          ref={keepInViewport}
          id={panelId}
          className="absolute top-full left-0 z-20 mt-1 flex max-h-96 w-max min-w-56 flex-col overflow-y-auto rounded-xs bg-surface-container py-2 shadow-level-2"
        >
          <legend className="sr-only">{label}</legend>
          {options.map((option) => {
            const checked = selection.includes(option.value);
            return (
              <label
                key={option.value}
                className={joinClasses(
                  // Elemento de menú de M3: `label-large`, como en `ChoiceChip`, `ActionMenu` y `SelectionMenu`.
                  'state-layer flex h-12 shrink-0 items-center gap-3 px-4 text-label-large',
                  option.disabled === true && !checked ? 'cursor-not-allowed text-on-surface/38' : 'cursor-pointer text-on-surface',
                )}
              >
                <CheckboxControl
                  halo={false}
                  checked={checked}
                  disabled={option.disabled === true && !checked}
                  onChange={() =>
                    onChange(checked ? selection.filter((v) => v !== option.value) : [...selection, option.value])
                  }
                />
                {option.label}
              </label>
            );
          })}
        </fieldset>
      )}
    </div>
  );
}
