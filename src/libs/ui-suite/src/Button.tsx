import type { ComponentPropsWithRef } from 'react';
import { createPortal } from 'react-dom';
import { useFloatingPlace } from './floating-stack.tsx';
import { Icon, type IconName } from './Icon.tsx';
import { Tooltip } from './Tooltip.tsx';
import { joinClasses } from './join-classes.ts';

export type ButtonVariant = 'filled' | 'tonal' | 'outlined' | 'text' | 'text-inverse' | 'text-inherit' | 'danger';

/**
 * Tamaño del botón: `sm`, el de 40 dp de M3 (por defecto), o `xs`, el extra-small de M3 Expressive de 32 dp (`h-chip`)
 * para las barras de filtros, junto a los chips (D-994 §2). Los dos conservan el objetivo táctil de 48 dp (`target-48`),
 * la forma de botón (`rounded-button`: la píldora `full` salvo que la marca del tenant la cambie, D-054) y los mismos estados.
 */
export type ButtonSize = 'sm' | 'xs';

const BASE =
  'state-layer target-48 inline-flex shrink-0 cursor-pointer items-center justify-center rounded-button text-label-large whitespace-nowrap ' +
  'disabled:cursor-not-allowed disabled:bg-on-surface/12 disabled:text-on-surface/38 ' +
  // `aria-disabled` (bloqueado sin perder el foco) se ve igual que `disabled`: contenedor y texto atenuados (M3).
  'aria-disabled:not-data-pending:cursor-not-allowed aria-disabled:not-data-pending:bg-on-surface/12 aria-disabled:not-data-pending:text-on-surface/38 data-pending:cursor-progress';

const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  // El deshabilitado blando (`aria-disabled`, sigue enfocable) toma el contenedor gris de `BASE`, no el color de la
  // acción; las variantes sin contenedor lo dejan transparente.
  filled: 'bg-primary text-on-primary',
  tonal: 'bg-secondary-container text-on-secondary-container',
  outlined: 'border border-outline text-primary disabled:border-on-surface/12 disabled:bg-transparent aria-disabled:not-data-pending:border-on-surface/12 aria-disabled:not-data-pending:bg-transparent',
  text: 'text-primary disabled:bg-transparent aria-disabled:not-data-pending:bg-transparent',
  /** Sobre `inverse-surface` (snackbar). */
  'text-inverse': 'text-inverse-primary focus-visible:outline-inverse-primary disabled:bg-transparent aria-disabled:not-data-pending:bg-transparent',
  /** Sobre un contenedor de color (aviso en línea): hereda el `on-*-container` del fondo. */
  'text-inherit': 'text-inherit disabled:bg-transparent aria-disabled:not-data-pending:bg-transparent',
  /** Relleno de error para la acción de una confirmación terminal (borrar, descartar): mismas medidas que `filled`. */
  danger: 'bg-error text-on-error',
};

/** Variantes con contenedor o borde: relleno lateral de 24 dp (16 dp en `xs`); las de texto, 12 dp en los dos tamaños. */
const CONTAINED: ReadonlySet<ButtonVariant> = new Set<ButtonVariant>(['filled', 'tonal', 'outlined', 'danger']);

const SIZES: Readonly<Record<ButtonSize, { readonly height: string; readonly contained: string }>> = {
  sm: { height: 'h-10 gap-2', contained: 'px-6' },
  xs: { height: 'h-chip gap-1', contained: 'px-4' },
};

/** Clases de botón de M3 (40 dp o, con `xs`, 32 dp; forma `full`), para aplicarlas también a enlaces de navegación. */
export function buttonStyles(variant: ButtonVariant, className?: string, size: ButtonSize = 'sm'): string {
  const { height, contained } = SIZES[size];
  return joinClasses(BASE, height, CONTAINED.has(variant) ? contained : 'px-3', VARIANTS[variant], className);
}

/**
 * Botón flotante: conserva los colores de su variante (no toma los del FAB) y adopta el tamaño y la forma del FAB
 * (56 dp, forma `large`, sombra nivel 3) sea cual sea su `size`. Las variantes solo traen colores: el alto, el hueco y el
 * relleno horizontal son los del FAB, no los de `SIZES`.
 */
function floatingStyles(variant: ButtonVariant, iconOnly: boolean, className?: string): string {
  return joinClasses(
    BASE.replace('rounded-button ', 'rounded-lg '),
    'h-14 gap-3',
    VARIANTS[variant],
    'shadow-level-3',
    iconOnly ? 'w-14 px-0' : 'px-4',
    className,
  );
}

interface ButtonProps extends ComponentPropsWithRef<'button'> {
  readonly variant?: ButtonVariant;
  /** `xs`: botón de 32 dp de las barras de filtros (D-994 §2); por omisión, el de 40 dp. Con `floating`, manda el FAB. */
  readonly size?: ButtonSize;
  /** Icono antes del texto. Con `floating` es el que queda visible en teléfono. */
  readonly icon?: IconName;
  /**
   * El flag: el botón se acomoda solo según el tamaño de la ventana (M3). En teléfono y tableta pasa a la pila fija de
   * abajo a la derecha del `FabHost`, encima de los demás flotantes (en teléfono, solo con `icon`); en laptop queda donde
   * se escribió. Sin `FabHost` se queda en su sitio.
   */
  readonly floating?: boolean;
  /** Posición en la pila flotante: menor, más abajo (por omisión, 0). */
  readonly order?: number;
  /**
   * Envío en curso: conserva los colores del botón (no se atenúa, que lo dejaría ilegible), muestra un indicador
   * circular y se marca `aria-disabled` —no `disabled`, para no perder el foco— bloqueando el doble envío.
   */
  readonly pending?: boolean;
}

/** Indicador circular indeterminado de M3, pequeño; con movimiento reducido queda estático. */
function PendingSpinner() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4.5 shrink-0 motion-safe:animate-spin" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <circle cx="12" cy="12" r="9" strokeDasharray="42 56" />
    </svg>
  );
}

/** Atributos del envío en curso: bloquea el clic sin perder el foco. */
const PENDING_PROPS = { 'aria-disabled': true, 'aria-busy': true, 'data-pending': '', onClick: (event: { preventDefault: () => void }) => event.preventDefault() } as const;

/** `relleno` solo para la acción primaria de la pantalla (Hick): una por vista. */
export function Button({ variant = 'text', size, type = 'button', className, icon, floating = false, order = 0, pending = false, children, ...rest }: ButtonProps) {
  const place = useFloatingPlace(floating);
  if (place.kind === 'pending') return null;
  const pendingProps = pending ? PENDING_PROPS : {};
  if (place.kind === 'inline') {
    // Sin `size`, `buttonStyles` toma el de 40 dp (`sm`).
    return (
      <button type={type} className={buttonStyles(variant, className, size)} {...rest} {...pendingProps}>
        {pending ? <PendingSpinner /> : icon !== undefined && <Icon name={icon} />}
        {children}
      </button>
    );
  }
  const iconOnly = place.iconOnly && icon !== undefined;
  return createPortal(
    <button type={type} {...rest} {...pendingProps} style={{ order }} className={floatingStyles(variant, iconOnly, className)}>
      {icon !== undefined && <Icon name={icon} />}
      <span className={iconOnly ? 'sr-only' : undefined}>{children}</span>
    </button>,
    place.stack,
  );
}

/**
 * `aria-disabled` es el deshabilitado blando de Material Web (`soft-disabled`): se ve igual que `disabled`, pero el botón
 * sigue enfocable y su tooltip puede decir por qué no está disponible. Quien lo usa ignora el clic.
 */
const ICON =
  'state-layer-icon inline-flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full disabled:cursor-not-allowed disabled:text-on-surface/38 aria-disabled:cursor-not-allowed aria-disabled:text-on-surface/38';
const STANDARD_ICON = 'text-on-surface-variant';
/** Sobre una superficie `brand` (anexo A1 §11.4): el icono y el anillo de foco usan `on-brand` (≥ 3:1). */
const ICON_ON_BRAND = 'text-on-brand focus-visible:outline-on-brand';
/** Sobre `inverse-surface` (snackbar): icono `inverse-on-surface` y anillo `inverse-primary` (≥ 4,5:1 sobre ese fondo). */
const ICON_INVERSE = 'text-inverse-on-surface focus-visible:outline-inverse-primary';

/** Clases del botón de icono: círculo de 40 dp dentro de un objetivo de 48 dp. */
export function iconButtonStyles(className?: string, onBrand = false, inverse = false): string {
  return joinClasses(ICON, inverse ? ICON_INVERSE : onBrand ? ICON_ON_BRAND : STANDARD_ICON, className);
}

interface IconButtonProps extends ComponentPropsWithRef<'button'> {
  /** Nombre accesible obligatorio: un botón de icono no tiene texto visible. */
  readonly 'aria-label': string;
  /** El botón va sobre una superficie `brand` (banda de marca de S-01): color de icono y de foco `on-brand`. */
  readonly onBrand?: boolean;
  /** El botón va sobre `inverse-surface` (snackbar). */
  readonly inverse?: boolean;
}

/** Botón de icono con su tooltip de M3 (aparece también con el foco del teclado, WCAG 1.4.13). */
export function IconButton({ type = 'button', className, onBrand = false, inverse = false, ...rest }: IconButtonProps) {
  return (
    <Tooltip text={rest['aria-label']}>
      <button type={type} className={iconButtonStyles(className, onBrand, inverse)} {...rest} />
    </Tooltip>
  );
}

/** FAB extendido (56 dp, forma `large`): la acción principal de la aplicación. Con `tonal`, en `secondary-container` (gris). */
export function fabStyles(className?: string, tonal = false): string {
  return joinClasses(
    'state-layer inline-flex h-14 cursor-pointer items-center justify-center gap-3 rounded-lg px-4 text-label-large whitespace-nowrap shadow-level-3',
    tonal ? 'bg-secondary-container text-on-secondary-container' : 'bg-primary-container text-on-primary-container',
    className,
  );
}
