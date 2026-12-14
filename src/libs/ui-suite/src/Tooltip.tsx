import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { useAnchoredPopover } from './use-anchored-popover.ts';

const DELAY_MS = 500;
const MARGIN_PX = 8;
/** Separación entre el control y el globo; forma parte del globo para que el cursor pase de uno al otro (1.4.13). */
const GAP_PX = 4;

interface TooltipProps {
  /** Texto breve; es lo mismo que el nombre accesible del control, para quien no pueda pasar el cursor. */
  readonly text: string;
  /**
   * Aviso persistente: el globo se ve siempre, sin esperar al cursor ni al foco, encima del control y alineado a su borde
   * final (debajo si arriba no cabe bajo la barra superior fija); sigue al control al desplazar y se oculta si este sale de
   * la vista. No es el nombre accesible del control: el globo es `aria-hidden` y quien lo usa lo da como descripción
   * (`aria-describedby`). P. ej., el «···» de una fila con datos por completar en su modal.
   */
  readonly persistent?: boolean;
  /**
   * Texto que puede pasar de una línea (el motivo de una acción bloqueada y su salida): el globo se ajusta a un ancho máximo y parte
   * líneas, en vez de una sola línea que se saldría de la ventana.
   */
  readonly wrap?: boolean;
  readonly children: ReactNode;
}

/** Barra superior fija de la suite (64 dp) y su margen: un aviso persistente no se pinta debajo de ella. */
const STICKY_BAR_PX = 72;

/** Globo de M3 (tooltip simple): superficie inversa, forma `extra-small`, una línea. */
const BUBBLE = 'block rounded-xs bg-inverse-surface px-2 py-1 text-body-small whitespace-nowrap text-inverse-on-surface';
/** El globo de varias líneas (`wrap`): mismo color y forma, con un ancho máximo legible. */
const WRAPPED_BUBBLE = 'block w-max max-w-80 rounded-xs bg-inverse-surface px-2 py-1 text-body-small text-inverse-on-surface';

function withFocus(destination: EventTarget): boolean {
  if (!(destination instanceof Element)) return true;
  try {
    return destination.matches(':focus-visible');
  } catch {
    return true;
  }
}

/**
 * Si el navegador tiene la API Popover: el globo va a la capa superior, por encima de los diálogos modales y fuera de
 * cualquier contenedor que lo recorte (la región desplazable de una tabla, el cuerpo de un diálogo). Sin ella (jsdom),
 * se pinta como antes, debajo del control.
 */
const TOP_LAYER = typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.showPopover === 'function';

/** Dónde va el globo en la capa superior: debajo del control y centrado; arriba si debajo no cabe; dentro de la ventana. */
function placeBubble(anchor: DOMRect, bubble: DOMRect): CSSProperties {
  const width = document.documentElement.clientWidth;
  const height = document.documentElement.clientHeight;
  const below = anchor.bottom + GAP_PX + bubble.height <= height - MARGIN_PX;
  const left = Math.min(Math.max(anchor.left + anchor.width / 2 - bubble.width / 2, MARGIN_PX), Math.max(MARGIN_PX, width - MARGIN_PX - bubble.width));
  // `right` y `bottom` anulan el `inset: 0` del popover.
  return below
    ? { top: anchor.bottom, left, right: 'auto', bottom: 'auto', paddingTop: GAP_PX }
    : { top: Math.max(MARGIN_PX, anchor.top - GAP_PX - bubble.height), left, right: 'auto', bottom: 'auto', paddingBottom: GAP_PX };
}

/**
 * Tooltip simple de M3 (UX-SIL-001 §3.8, WCAG 1.4.13): aparece al pasar el cursor y con el foco del
 * teclado (`:focus-visible`), `Escape` lo cierra, se puede pasar el cursor sobre él sin que
 * desaparezca y no tapa el control. Solo acompaña a controles enfocables: nunca a una etiqueta de
 * estado. El texto no sustituye al nombre accesible, que el control ya tiene. Mientras el control
 * tiene abierto su panel (`aria-expanded="true"`), el globo no aparece: taparía el panel y se quedaría
 * con el `Escape` que debe cerrarlo (ADR-0110 P-UX-08). El globo se ve siempre entero: va a la capa superior
 * (`popover`), se coloca arriba si debajo no cabe y se oculta al desplazar la página o un contenedor.
 */
export function Tooltip({ persistent = false, ...props }: TooltipProps) {
  return persistent ? <PersistentTooltip {...props} /> : <HoverTooltip {...props} />;
}

const bubbleClass = (wrap: boolean | undefined): string => (wrap === true ? WRAPPED_BUBBLE : BUBBLE);

/** Dónde va un aviso persistente: encima y alineado al borde final del control; debajo si arriba lo tapa la barra fija. */
function placeHint(anchor: DOMRect, bubble: DOMRect): CSSProperties {
  const above = anchor.top - bubble.height - GAP_PX;
  const top = above >= STICKY_BAR_PX ? above : anchor.bottom + GAP_PX;
  const outside = anchor.bottom < STICKY_BAR_PX || anchor.top > window.innerHeight;
  const left = Math.max(MARGIN_PX, Math.min(anchor.right - bubble.width, document.documentElement.clientWidth - bubble.width - MARGIN_PX));
  return { top, left, right: 'auto', bottom: 'auto', visibility: outside ? 'hidden' : 'visible' };
}

/** El aviso persistente (`persistent`): en la capa superior para que ningún contenedor desplazable lo recorte. */
function PersistentTooltip({ text, wrap, children }: Omit<TooltipProps, 'persistent'>) {
  const wrapper = useRef<HTMLSpanElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const style = useAnchoredPopover(wrapper, layer, placeHint, { open: true, remeasureKey: text });
  return (
    <span ref={wrapper} className="relative inline-flex">
      {children}
      <span
        ref={layer}
        aria-hidden="true"
        popover="manual"
        // Hasta medirlo (y siempre sin capa superior, en jsdom), invisible: no parpadea en la esquina de la ventana.
        style={style ?? { visibility: 'hidden' }}
        className="pointer-events-none fixed m-0 overflow-visible border-0 bg-transparent p-0"
      >
        <span className={bubbleClass(wrap)}>{text}</span>
      </span>
    </span>
  );
}

function HoverTooltip({ text, wrap, children }: Omit<TooltipProps, 'persistent'>) {
  const [visible, setVisible] = useState(false);
  const [offset, setOffset] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapper = useRef<HTMLSpanElement>(null);
  const layer = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);

  function cancel(): void {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }

  function panelOpen(): boolean {
    return (wrapper.current?.querySelector('[aria-expanded="true"]') ?? null) !== null;
  }

  function showAfter(ms: number): void {
    cancel();
    timer.current = setTimeout(() => {
      if (!panelOpen()) setVisible(true);
    }, ms);
  }

  function hide(): void {
    cancel();
    setVisible(false);
  }

  useEffect(() => cancel, []);

  // Capa superior: el globo se mide y se coloca junto al control antes de pintarse. Fijo en la capa superior se quedaría en
  // su sitio al desplazar la página o un contenedor: se oculta.
  const placement = useAnchoredPopover(wrapper, layer, (anchor, panel) => placeBubble(anchor, bubble.current?.getBoundingClientRect() ?? panel), {
    open: visible && TOP_LAYER,
    onScroll: 'dismiss',
    onDismiss: hide,
    remeasureKey: text,
  });

  // Sin capa superior: si el globo se saldría de la ventana (el avatar está en el borde), se desplaza lo justo.
  useLayoutEffect(() => {
    const element = bubble.current;
    if (!visible || TOP_LAYER || element === null) return;
    const box = element.getBoundingClientRect();
    const width = document.documentElement.clientWidth;
    setOffset(Math.max(MARGIN_PX - box.left, 0) - Math.max(box.right - (width - MARGIN_PX), 0));
  }, [visible, text]);

  function onKeyDown(event: KeyboardEvent<HTMLSpanElement>): void {
    if (event.key === 'Escape' && visible) {
      // Con el panel abierto, el `Escape` sigue hasta el panel para cerrarlo.
      if (!panelOpen()) event.stopPropagation();
      hide();
    }
  }

  return (
    // El envoltorio solo escucha eventos que ya burbujean desde el control enfocable que contiene.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <span
      ref={wrapper}
      className="relative inline-flex"
      onMouseEnter={() => showAfter(DELAY_MS)}
      onMouseLeave={hide}
      onPointerDown={hide}
      onFocus={(event) => {
        if (withFocus(event.target)) showAfter(0);
      }}
      onBlur={hide}
      onKeyDown={onKeyDown}
    >
      {children}
      {visible &&
        (TOP_LAYER ? (
          // En la capa superior sigue dentro del envoltorio en el DOM: pasar el cursor del control al globo no lo cierra.
          <span
            ref={layer}
            role="tooltip"
            popover="manual"
            // Hasta medirlo, invisible: no parpadea en la esquina de la ventana.
            style={placement ?? { visibility: 'hidden', top: 0, left: 0, right: 'auto', bottom: 'auto' }}
            className="pointer-events-auto fixed m-0 overflow-visible border-0 bg-transparent p-0"
          >
            <span ref={bubble} className={bubbleClass(wrap)}>
              {text}
            </span>
          </span>
        ) : (
          // El `pt-1` forma parte del globo: el cursor puede viajar del control al texto sin salir (1.4.13).
          <span ref={layer} role="tooltip" className="pointer-events-auto absolute top-full left-1/2 z-50 pt-1" style={{ translate: '-50% 0' }}>
            <span
              ref={bubble}
              style={{ translate: `${offset}px 0` }}
              className={bubbleClass(wrap)}
            >
              {text}
            </span>
          </span>
        ))}
    </span>
  );
}
