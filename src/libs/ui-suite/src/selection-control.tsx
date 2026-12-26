import type { ComponentPropsWithoutRef } from 'react';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';

/**
 * Controles de selección de M3 (G-365): la casilla (contenedor de 18 dp, forma `xs`, borde de 2 dp) y el botón de opción
 * (círculo de 20 dp con punto de 10 dp). El `input` sigue siendo nativo, para que el teclado, el formulario y el lector
 * de pantalla no cambien: solo se le quita la apariencia del navegador y se pinta encima la anatomía de M3. El estado
 * marcado se lee del propio `input` con `peer-checked:` (sirve igual con `checked` controlado que con `defaultChecked`).
 *
 * Con `halo` (por defecto) el control lleva su capa de estado de 40 dp (hover 8 %, foco y pulsado 10 %), en `on-surface`
 * sin marcar y en `primary` marcado; dentro de un elemento de menú o de lista que ya tiene la suya (`state-layer` en la
 * fila), `halo={false}` deja solo el contenedor, como pide M3 para los elementos con casilla.
 */
interface SelectionControlProps extends Omit<ComponentPropsWithoutRef<'input'>, 'type' | 'className' | 'size'> {
  /** Capa de estado propia de 40 dp; sin ella, la del elemento que la contiene. */
  readonly halo?: boolean;
  /** Colores de error de M3 (borde y relleno en `error`). */
  readonly invalid?: boolean;
  /** Clases del envoltorio (márgenes de alineación). */
  readonly className?: string;
}

/** Capa de estado de 40 dp: el color sale de `currentColor` (`on-surface`, `primary` al marcar o `error`). */
function Halo({ invalid }: { readonly invalid: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-selection-halo=""
      className={joinClasses(
        'pointer-events-none absolute inset-0 rounded-full bg-current opacity-0 transition-opacity',
        'peer-hover:opacity-(--md-sys-state-hover-state-layer-opacity) peer-focus-visible:opacity-(--md-sys-state-focus-state-layer-opacity) peer-active:opacity-(--md-sys-state-pressed-state-layer-opacity)',
        invalid ? 'text-error' : 'text-on-surface peer-checked:text-primary',
      )}
    />
  );
}

/** Envoltorio y `input` nativo sin apariencia, que recibe el puntero, el foco (con el anillo global) y el teclado. */
function wrapperClasses(halo: boolean, className: string | undefined): string {
  return joinClasses('relative inline-flex shrink-0 items-center justify-center', halo ? 'size-10' : 'size-5', className);
}

function inputClasses(halo: boolean, round: boolean, disabled: boolean): string {
  return joinClasses(
    'peer absolute inset-0 m-0 size-full appearance-none',
    halo || round ? 'rounded-full' : 'rounded-xs',
    disabled ? 'cursor-not-allowed' : 'cursor-pointer',
  );
}

/** Casilla de M3: contenedor de 18 dp con forma `xs`; marcada, relleno `primary` y la marca en `on-primary`. */
export function CheckboxControl({ halo = true, invalid = false, className, disabled = false, ...input }: SelectionControlProps) {
  const box = disabled
    ? 'border-on-surface/38 peer-checked:border-transparent peer-checked:bg-on-surface/38'
    : invalid
      ? 'border-error peer-checked:bg-error'
      : 'border-on-surface-variant peer-checked:border-primary peer-checked:bg-primary';
  const mark = disabled ? 'text-surface' : invalid ? 'text-on-error' : 'text-on-primary';
  return (
    <span className={wrapperClasses(halo, className)} data-selection-control="checkbox">
      <input type="checkbox" disabled={disabled} className={inputClasses(halo, false, disabled)} {...input} />
      {halo && !disabled && <Halo invalid={invalid} />}
      <span aria-hidden="true" data-selection-container="" className={joinClasses('pointer-events-none size-4.5 rounded-xs border-2 transition-colors', box)} />
      <Icon name="check" className={joinClasses('pointer-events-none absolute size-4 invisible peer-checked:visible', mark)} />
    </span>
  );
}

/** Botón de opción de M3: círculo de 20 dp con borde de 2 dp; elegido, borde y punto de 10 dp en `primary`. */
export function RadioControl({ halo = true, invalid = false, className, disabled = false, ...input }: SelectionControlProps) {
  const ring = disabled ? 'border-on-surface/38' : invalid ? 'border-error' : 'border-on-surface-variant peer-checked:border-primary';
  const dot = disabled ? 'bg-on-surface/38' : invalid ? 'bg-error' : 'bg-primary';
  return (
    <span className={wrapperClasses(halo, className)} data-selection-control="radio">
      <input type="radio" disabled={disabled} className={inputClasses(halo, true, disabled)} {...input} />
      {halo && !disabled && <Halo invalid={invalid} />}
      <span aria-hidden="true" data-selection-container="" className={joinClasses('pointer-events-none size-5 rounded-full border-2 transition-colors', ring)} />
      <span aria-hidden="true" className={joinClasses('pointer-events-none absolute size-2.5 scale-0 rounded-full transition-transform peer-checked:scale-100', dot)} />
    </span>
  );
}
