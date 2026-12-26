import { useEffect, useEffectEvent, useId, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { iconButtonStyles } from './Button.tsx';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { useAnchoredPopover } from './use-anchored-popover.ts';
import { usePointerOutside } from './use-pointer-outside.ts';
import { UI_TEXTS } from './ui-texts.ts';

/** Qué es la pantalla, en una a tres frases cortas: qué es, para qué sirve y su relación clave con otras. */
export interface PageHelpContent {
  readonly summary: string;
  /** Lista corta opcional (dos o tres puntos), solo si una frase no basta. */
  readonly points?: readonly string[];
}

interface PageHelpProps {
  readonly help: PageHelpContent;
  /** Contenido extra al final del globo, p. ej. un enlace a otra pantalla. */
  readonly children?: ReactNode;
  /** Nombre accesible del botón. Por omisión, «Qué es esta pantalla». */
  readonly label?: string;
}

/** Capa del globo: transparente; el relleno superior o inferior es el puente del puntero entre icono y texto. */
const PANEL_LAYER = 'm-0 w-max max-w-sm overflow-visible border-0 bg-transparent p-0';

/** El rótulo en español, por compatibilidad de la API pública; el componente usa el del idioma actual (`UI_TEXTS.pageHelp`). */
export const PAGE_HELP_LABEL = 'Qué es esta pantalla';

/** Espera antes de mostrar el globo al pasar el puntero: cruzar el encabezado no lo abre por accidente. */
const HOVER_DELAY_MS = 300;
const MARGIN_PX = 8;
/** Separación entre el icono y el globo; es relleno del globo para que el puntero pase de uno a otro (WCAG 1.4.13). */
const GAP_PX = 4;

/** Con la API Popover el globo va a la capa superior; sin ella (jsdom) se pinta debajo del botón, en su sitio. */
const TOP_LAYER = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';

/** Debajo del icono y alineado a su borde inicial; arriba si debajo no cabe; siempre dentro de la ventana. */
function placeBelowStart(anchor: DOMRect, panel: DOMRect): CSSProperties {
  const width = document.documentElement.clientWidth;
  const height = document.documentElement.clientHeight;
  const below = anchor.bottom + panel.height <= height - MARGIN_PX;
  const maxWidth = width - 2 * MARGIN_PX;
  const left = Math.min(Math.max(anchor.left, MARGIN_PX), Math.max(MARGIN_PX, width - MARGIN_PX - Math.min(panel.width, maxWidth)));
  // `right` y `bottom` anulan el `inset: 0` del popover.
  return below
    ? { top: anchor.bottom, left, right: 'auto', bottom: 'auto', maxWidth, paddingTop: GAP_PX }
    : { top: Math.max(MARGIN_PX, anchor.top - panel.height), left, right: 'auto', bottom: 'auto', maxWidth, paddingBottom: GAP_PX };
}

function keyboardFocus(target: EventTarget): boolean {
  if (!(target instanceof Element)) return true;
  try {
    return target.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * Ayuda de pantalla (patrón _toggletip_; pedido del propietario del 2026-11-26): un botón de icono `info` al lado del título (`PageTitle`)
 * que muestra en un globo anclado qué es la pantalla. Empieza siempre cerrada. El globo aparece al pasar el puntero o al
 * llegar con el teclado, y se fija con clic, `Intro` o `Espacio`; otro clic lo cierra. WCAG 1.4.13: se puede llevar el
 * puntero al texto sin que desaparezca (el globo es hijo del contenedor en el DOM), `Escape` lo cierra sin mover el foco
 * y no se cierra solo. No empuja el contenido: va a la capa superior (`popover`), medido y volteado si no cabe
 * (`useAnchoredPopover`, el mismo que `ActionMenu` y `Tooltip`). Sin animación, así que respeta `prefers-reduced-motion`.
 * El botón lleva `aria-expanded` y `aria-controls`; el globo sigue al botón en el orden del DOM, de modo que `Tab` llega a
 * sus enlaces.
 */
export function PageHelp({ help, children, label = UI_TEXTS.pageHelp }: PageHelpProps) {
  const [pinned, setPinned] = useState(false);
  const [peek, setPeek] = useState(false);
  const open = pinned || peek;
  const panelId = useId();
  const container = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function cancelHover(): void {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }

  function close(): void {
    cancelHover();
    setPinned(false);
    setPeek(false);
  }

  useEffect(() => cancelHover, []);

  const style = useAnchoredPopover(button, layer, placeBelowStart, { open, remeasureKey: help.summary });

  // Un clic fuera lo cierra (la persona ya llevó su atención a otro sitio).
  usePointerOutside(container, open, close);

  // `Escape` lo cierra también cuando lo abrió el puntero y el foco está en otra parte (WCAG 1.4.13, descartable).
  const onEscape = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key === 'Escape') close();
  });
  useEffect(() => {
    if (!open) return undefined;
    const listener = (event: globalThis.KeyboardEvent): void => onEscape(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLSpanElement>): void {
    if (event.key !== 'Escape' || !open) return;
    // Lo resuelve este control: no cierra además el diálogo o la vista que lo contiene.
    event.stopPropagation();
    close();
    button.current?.focus();
  }

  function onBlur(event: FocusEvent<HTMLSpanElement>): void {
    const next = event.relatedTarget;
    if (next instanceof Node && container.current?.contains(next) === true) return;
    close();
  }

  return (
    // El contenedor solo escucha eventos que burbujean desde el botón y los enlaces del globo.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <span
      ref={container}
      className="relative -my-2 inline-flex w-fit"
      onMouseEnter={() => {
        cancelHover();
        timer.current = setTimeout(() => setPeek(true), HOVER_DELAY_MS);
      }}
      onMouseLeave={() => {
        cancelHover();
        setPeek(false);
      }}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <button
        ref={button}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        className={iconButtonStyles()}
        onFocus={(event) => {
          if (keyboardFocus(event.currentTarget)) setPeek(true);
        }}
        onClick={() => {
          cancelHover();
          if (pinned) close();
          else setPinned(true);
        }}
      >
        <Icon name="info" className="size-5" />
      </button>
      <div
        ref={layer}
        id={panelId}
        hidden={!open}
        {...(TOP_LAYER
          ? // Hasta medirlo, invisible: no parpadea en la esquina de la ventana.
            { popover: 'manual' as const, style: style ?? { visibility: 'hidden' as const }, className: joinClasses(PANEL_LAYER, 'fixed') }
          : { className: joinClasses(PANEL_LAYER, 'absolute top-full left-0 z-50 pt-1') })}
      >
        <div className="flex w-max max-w-sm flex-col gap-2 rounded-md bg-surface-container px-4 py-3 text-body-medium text-pretty break-words whitespace-normal text-on-surface-variant shadow-level-2">
          <p>{help.summary}</p>
          {help.points !== undefined && help.points.length > 0 && (
            <ul className="list-disc ps-5">
              {help.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          )}
          {children}
        </div>
      </div>
    </span>
  );
}
