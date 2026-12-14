import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Icon, type IconName } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';

/**
 * Ocho tonos de la etiqueta de estado (UI-SIL-001 §4.8, UI-01). Realizan las cuatro familias de color de estado
 * del anexo A1 §12 (R-14): atención, en curso, listo y cerrado. Regla rectora: LO NOMINAL CALLA Y LA EXCEPCIÓN HABLA.
 * Solo `block`, `attention`, `progress`, `info` y `success` llevan contenedor de color; el resto es icono más texto sin
 * relleno (`ready` y `quiet`) o contorno (`outline`). `info` (primary-container) y `success` (el color personalizado de
 * M3 `success-container`) existen solo para la paleta simple de SIL: «Creado» en azul (D-035) y «Enviado al TMS» en
 * verde (D-081, excepción declarada a UI-01, G-819). Ningún tono usa `tertiary`, `brand` ni un relleno sólido.
 */
export type TagTone = 'block' | 'attention' | 'progress' | 'info' | 'success' | 'outline' | 'ready' | 'quiet';

interface ToneStyle {
  /** Contenedor y texto: el par `on-*` accesible (P-UX-06). */
  readonly container: string;
  /** Color del icono, cuando difiere del texto. */
  readonly icon?: string;
  /** `true` si lleva fondo o borde: necesita relleno horizontal. */
  readonly boxed: boolean;
}

const TONES: Readonly<Record<TagTone, ToneStyle>> = {
  /** Impide avanzar. */
  block: { container: 'bg-error-container text-on-error-container', boxed: true },
  /** Pide actuar. */
  attention: { container: 'bg-warning-container text-on-warning-container', boxed: true },
  /** En marcha, sin incidencia. */
  progress: { container: 'bg-secondary-container text-on-secondary-container', boxed: true },
  /** Paleta simple de la bandeja (D-035): el expediente recién creado, en azul. */
  info: { container: 'bg-primary-container text-on-primary-container', boxed: true },
  /** Paleta simple de SIL (D-081): la solicitud enviada al TMS, en verde. */
  success: { container: 'bg-success-container text-on-success-container', boxed: true },
  /** Hecho por el sistema, sin más acción. */
  outline: { container: 'border border-outline text-on-surface', icon: 'text-on-surface-variant', boxed: true },
  /** Listo para la acción siguiente; lo nominal del semáforo. */
  ready: { container: 'text-on-surface', icon: 'text-success', boxed: false },
  /** Inicial, inexistente o sin evaluar. */
  quiet: { container: 'text-on-surface-variant', boxed: false },
};

export type TagSize = 'compact' | 'standard';

const SIZES: Readonly<Record<TagSize, { readonly box: string; readonly text: string; readonly icon: string; readonly padding: string }>> = {
  /** 24 dp: tabla y lista. */
  compact: { box: 'h-6 gap-1', text: 'text-label-medium', icon: 'size-4', padding: 'px-2' },
  /** 32 dp: ficha. */
  standard: { box: 'h-8 gap-2', text: 'text-label-large', icon: 'size-4.5', padding: 'px-3' },
};

/**
 * El icono sale del conjunto de `ui-suite` (`icon`) o lo pinta quien usa la etiqueta con su propio conjunto
 * (`renderIcon`, p. ej. los iconos locales de MDM), que recibe las clases de tamaño y color del tono. Nunca ambos.
 */
type TagIcon =
  | { readonly icon?: IconName; readonly renderIcon?: never }
  | { readonly icon?: never; readonly renderIcon: (className: string) => ReactNode };

type TagProps = ComponentPropsWithoutRef<'span'> &
  TagIcon & {
    readonly tone: TagTone;
    readonly size?: TagSize;
    /**
     * Sobre la fila seleccionada de una lista-detalle (`secondary-container`): el contorno de `outline` pasa a
     * `on-secondary-container`, porque `outline` mide 2,95:1 en oscuro (UI-MDM-001 §2.6, DV-04, G-582). Solo
     * afecta al tono `outline`.
     */
    readonly onSelected?: boolean;
  };

/** Contorno de `outline` sobre una fila seleccionada (`secondary-container`). */
const OUTLINE_ON_SELECTED = 'border border-on-secondary-container text-on-secondary-container';

/**
 * Etiqueta de estado: composición con la anatomía de un chip de M3 pero no interactiva, sin capa de estado ni
 * foco. El significado va en el TEXTO; el icono es decorativo y el color nunca va solo (WCAG 1.4.1).
 */
export function Tag({ tone, icon, renderIcon, size = 'standard', onSelected = false, className, children, ...rest }: TagProps) {
  const style = TONES[tone];
  const measure = SIZES[size];
  const iconClass = joinClasses(measure.icon, style.icon);
  return (
    <span
      className={joinClasses(
        'inline-flex max-w-full items-center rounded-sm whitespace-nowrap',
        measure.box,
        measure.text,
        style.boxed && measure.padding,
        onSelected && tone === 'outline' ? OUTLINE_ON_SELECTED : style.container,
        className,
      )}
      {...rest}
    >
      {renderIcon !== undefined ? renderIcon(iconClass) : icon !== undefined && <Icon name={icon} className={iconClass} />}
      {children}
    </span>
  );
}
