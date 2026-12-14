import { useId, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import { Button, iconButtonStyles } from './Button.tsx';
import { Tooltip } from './Tooltip.tsx';
import { joinClasses } from './join-classes.ts';

/**
 * Por qué una acción no está disponible y qué hacer (regla del propietario del 2026-11-26): el motivo y la salida concreta. `exit`
 * es `null` solo si no hay nada que hacer. Lo decide el sistema (en SIL, `reasonText` de sus guardas); el componente solo lo pinta.
 */
export interface GuardBlock {
  readonly reason: string;
  readonly exit: string | null;
}

/** «Motivo. Salida.»: el texto completo en una línea. */
const sentence = (block: GuardBlock): string => (block.exit === null ? block.reason : `${block.reason} ${block.exit}`);

/** El clic de un control bloqueado no hace nada: es `aria-disabled` (sigue enfocable para que se lea el motivo), no `disabled`. */
const ignore = (event: MouseEvent): void => event.preventDefault();

type ButtonProps = ComponentProps<typeof Button>;

interface GuardedButtonProps extends Omit<ButtonProps, 'aria-disabled' | 'floating' | 'order'> {
  /** `null`: disponible, el botón de siempre. Con motivo: deshabilitado blando, tooltip con el motivo y la salida a la vista. */
  readonly blocked: GuardBlock | null;
  /**
   * Dónde va la salida: debajo del botón (`below`, por omisión: se ve sin pasar el cursor) o solo en el tooltip y la descripción
   * accesible (`tooltip`), donde no cabe una línea más (la cabecera de una página).
   */
  readonly exitPlacement?: 'below' | 'tooltip';
  /** Alineación del bloque botón + salida (`end` alinea la salida al borde derecho, como el botón en una barra). */
  readonly align?: 'start' | 'end';
}

/**
 * Botón con guarda (UI-SIL-001 §«Guardas de acciones»): disponible, es un `Button`; bloqueado, se ve deshabilitado (M3) sin perder el
 * foco (`aria-disabled`), su tooltip dice el motivo al pasar el cursor o con el foco del teclado (WCAG 1.4.13) y la salida se lee
 * debajo. Las dos líneas son su descripción accesible (`aria-describedby`): quien no ve el globo las oye. Ocultar se reserva a lo que
 * el rol nunca hará; lo que depende del estado, la sede, la unidad o los datos se muestra así, con su motivo.
 */
export function GuardedButton({ blocked, exitPlacement = 'below', align = 'end', onClick, children, className, ...rest }: GuardedButtonProps) {
  const id = useId();
  if (blocked === null) {
    return (
      <Button className={className} onClick={onClick} {...rest}>
        {children}
      </Button>
    );
  }
  const reasonId = `${id}-motivo`;
  const exitId = `${id}-salida`;
  const showExit = exitPlacement === 'below' && blocked.exit !== null;
  return (
    <span className={joinClasses('inline-flex flex-col gap-1', align === 'end' ? 'items-end text-right' : 'items-start')}>
      <Tooltip text={exitPlacement === 'tooltip' ? sentence(blocked) : blocked.reason} wrap>
        <Button {...rest} className={className} aria-disabled aria-describedby={showExit ? `${reasonId} ${exitId}` : reasonId} onClick={ignore}>
          {children}
        </Button>
      </Tooltip>
      <span id={reasonId} className="sr-only">
        {exitPlacement === 'tooltip' ? sentence(blocked) : blocked.reason}
      </span>
      {showExit && (
        <span id={exitId} className="max-w-80 text-body-small text-on-surface-variant">
          {blocked.exit}
        </span>
      )}
    </span>
  );
}

interface GuardedIconButtonProps extends Omit<ComponentProps<'button'>, 'aria-disabled' | 'children'> {
  /** Nombre accesible obligatorio: el de la acción («Enviar al TMS la solicitud 3»), también cuando está bloqueada. */
  readonly 'aria-label': string;
  readonly blocked: GuardBlock | null;
  readonly children: ReactNode;
}

/**
 * Botón de icono con guarda: disponible, el tooltip repite su nombre (como `IconButton`); bloqueado, el tooltip dice la acción, el
 * motivo y la salida —no hay sitio para una línea debajo— y lo mismo es su descripción accesible. Sigue enfocable (`aria-disabled`).
 */
export function GuardedIconButton({ blocked, type = 'button', className, onClick, ...rest }: GuardedIconButtonProps) {
  const id = useId();
  const label = rest['aria-label'];
  if (blocked === null) {
    return (
      <Tooltip text={label}>
        <button type={type} className={iconButtonStyles(className)} onClick={onClick} {...rest} />
      </Tooltip>
    );
  }
  const descriptionId = `${id}-motivo`;
  return (
    <>
      <Tooltip text={`${label}: ${sentence(blocked)}`} wrap>
        <button {...rest} type={type} className={iconButtonStyles(className)} aria-disabled aria-describedby={descriptionId} onClick={ignore} />
      </Tooltip>
      <span id={descriptionId} className="sr-only">
        {sentence(blocked)}
      </span>
    </>
  );
}
