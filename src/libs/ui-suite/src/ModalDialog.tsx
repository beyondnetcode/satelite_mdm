import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';
import { joinClasses } from './join-classes.ts';
import { KeepHyphenated } from './reveal.tsx';
import { UI_TEXTS } from './ui-texts.ts';

export type DialogVariant = 'basic' | 'bottom-sheet' | 'rail' | 'side-sheet' | 'full-screen';

interface ModalDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly variant?: DialogVariant;
  readonly title: string;
  readonly children: ReactNode;
  /** Acciones al final (botones de texto), solo en la variante `basico` y `hoja-inferior`. */
  readonly actions?: ReactNode;
  readonly className?: string;
  /**
   * `false`: el clic en el fondo no lo cierra y `Escape` no lo descarta, sino que activa `onEscape`
   * (p. ej. «Tu sesión terminó», que no admite cancelarse): ADR-0110 P-UX-08 exige que `Escape` actúe.
   */
  readonly closable?: boolean;
  /** Lo que hace `Escape` cuando `closable` es `false`: la acción segura del diálogo. */
  readonly onEscape?: () => void;
  /** Línea de apoyo bajo el título, solo en las variantes con barra (`hoja-lateral` y `pantalla-completa`). */
  readonly subtitle?: ReactNode;
  /**
   * Al abrir, el foco va al título (que pasa a ser enfocable) y no al primer control: el patrón de una
   * hoja cuyo primer control sería un botón de cerrar (anexo A1 §10.6, ADR-0110 P-UX-08).
   */
  readonly focusTitle?: boolean;
  /** Variante `basic`: en lugar del título de texto, una cabecera propia (el diálogo ya se nombra con `title`). */
  readonly header?: ReactNode;
  /**
   * Variantes `basic` y `bottom-sheet`: el título visible lleva al final un botón «Cerrar» (X), para descartar el diálogo
   * sin aplicar nada (UI-MDM-001 §5.2, G-1576). Las variantes con barra ya lo tienen al inicio.
   */
  readonly closeButton?: boolean;
}

const VARIANTS: Readonly<Record<DialogVariant, string>> = {
  basic: 'dialog-width field-container-high m-auto rounded-xl bg-surface-container-high p-6 shadow-level-3',
  'bottom-sheet': 'field-container-low m-0 mt-auto w-full max-w-none rounded-t-xl bg-surface-container-low p-6 shadow-level-1',
  rail: 'rail-width field-container-low m-0 mr-auto h-full max-h-none rounded-r-lg bg-surface-container-low p-3 shadow-level-1',
  /** Hoja lateral modal (especificación UI-SIL-001 §4.10, ADR-0147 §2.3): a la derecha, 400 dp como máximo, forma `large`. */
  'side-sheet':
    'sheet-width field-container-low m-0 ml-auto h-full max-h-none max-w-none overflow-hidden rounded-l-lg bg-surface-container-low shadow-level-1 open:flex open:flex-col',
  /** `compact`: el diálogo ocupa toda la pantalla, con «Cerrar» al inicio de la barra. */
  'full-screen': 'm-0 h-full max-h-none w-full max-w-none overflow-hidden rounded-none bg-surface open:flex open:flex-col',
};

const OVERLAPPING: readonly DialogVariant[] = ['side-sheet', 'full-screen'];

/** Cuántos diálogos abiertos piden fijar la página de fondo: con uno o más, no se desplaza detrás del modal. */
let openDialogs = 0;
function lockPageScroll(): () => void {
  openDialogs += 1;
  document.documentElement.style.overflow = 'hidden';
  return () => {
    openDialogs -= 1;
    if (openDialogs === 0) document.documentElement.style.overflow = '';
  };
}

/**
 * El título visible nombra al diálogo (`aria-labelledby`). Las variantes sin ese encabezado (hoja inferior, riel y la básica
 * con cabecera propia) se nombran con `aria-label`.
 */
function namedByHeading(variant: DialogVariant, header: ReactNode, closeButton: boolean): boolean {
  return (variant === 'basic' && header === undefined) || (variant === 'bottom-sheet' && closeButton) || OVERLAPPING.includes(variant);
}

/** El título de `basic` y `bottom-sheet` con el botón «Cerrar» al final (M3: el icono de cierre va en la cabecera). */
function TitleWithClose({ id, title, onClose }: { readonly id: string; readonly title: string; readonly onClose: () => void }) {
  return (
    <div className="mb-4 flex items-start gap-2">
      <h2 id={id} className="min-w-0 flex-1 pt-2 text-headline-small text-balance">
        <KeepHyphenated text={title} />
      </h2>
      <IconButton aria-label={UI_TEXTS.close} onClick={onClose} className="-me-3 -mt-1">
        <Icon name="close" />
      </IconButton>
    </div>
  );
}

interface DialogTitleProps {
  readonly variant: DialogVariant;
  readonly title: string;
  readonly titleId: string;
  readonly header: ReactNode;
  readonly closeButton: boolean;
  readonly onClose: () => void;
}

/** El título de `basic` (o su cabecera propia) y, con `closeButton`, el de `basic` y `bottom-sheet` con la X. */
function DialogTitle({ variant, title, titleId, header, closeButton, onClose }: DialogTitleProps) {
  if (closeButton && header === undefined && (variant === 'basic' || variant === 'bottom-sheet')) return <TitleWithClose id={titleId} title={title} onClose={onClose} />;
  if (variant !== 'basic') return null;
  return (
    header ?? (
      <h2 id={titleId} className="mb-4 text-headline-small text-balance">
        <KeepHyphenated text={title} />
      </h2>
    )
  );
}

/** El navegador abre el `<dialog>` como modal: atrapa el foco y convierte `Escape` en `cancel` por sí mismo. */
function hasNativeModal(element: HTMLDialogElement): boolean {
  return typeof element.showModal === 'function';
}

/**
 * Sin `showModal` (entornos sin el modal nativo), `Escape` no llega como `cancel`: se atiende aquí igual que lo haría la
 * plataforma —solo el del propio diálogo y si ningún control interior lo consumió—.
 */
function escapeWithoutNativeModal(event: KeyboardEvent<HTMLDialogElement>, closable: boolean, onClose: () => void, onEscape: (() => void) | undefined): void {
  const element = event.currentTarget;
  if (event.key !== 'Escape' || event.defaultPrevented || hasNativeModal(element)) return;
  if (!(event.target instanceof Element) || event.target.closest('dialog') !== element) return;
  event.preventDefault();
  if (closable) onClose();
  else onEscape?.();
}

/** El elemento con el foco, si es un control de la página (no el cuerpo). */
function focusedElement(): HTMLElement | null {
  const active = document.activeElement;
  return active instanceof HTMLElement && active !== document.body ? active : null;
}

/**
 * Al cerrar, el foco vuelve al disparador si quedó perdido (en el cuerpo o dentro del diálogo ya cerrado): la plataforma
 * lo hace en los navegadores actuales, y esto lo garantiza donde no (ADR-0110 P-UX-08). Si la pantalla ya lo llevó a otro
 * control, se respeta.
 */
function returnFocus(opener: HTMLElement | null, dialog: HTMLDialogElement): void {
  if (opener?.isConnected !== true) return;
  const active = focusedElement();
  if (active === null || dialog.contains(active)) opener.focus();
}

/**
 * Abre y cierra el `<dialog>` según `open`: como modal nativo si el navegador lo tiene; el foco va al control marcado con
 * `data-autofocus` y, al cerrar, vuelve al disparador.
 */
function useModalOpening(dialog: RefObject<HTMLDialogElement | null>, open: boolean): void {
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element === null) return;
    if (open && !element.open) {
      opener.current = focusedElement();
      if (hasNativeModal(element)) element.showModal();
      else element.setAttribute('open', '');
      // La plataforma enfoca el primer control; si el contenido marca uno con `data-autofocus`
      // (el campo principal), el foco va ahí.
      element.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
    if (!open && element.open) {
      if (typeof element.close === 'function') element.close();
      else element.removeAttribute('open');
    }
    if (!open) {
      returnFocus(opener.current, element);
      opener.current = null;
    }
  }, [dialog, open]);
}

/**
 * Superposición modal con `<dialog>`: la plataforma atrapa el foco, vuelve a dejar inerte el
 * resto de la página, cierra con `Escape` y devuelve el foco al disparador (ADR-0110 P-UX-08).
 */
export function ModalDialog({ open, onClose, variant = 'basic', title, children, actions, className, closable = true, onEscape, subtitle, focusTitle = false, header, closeButton = false }: ModalDialogProps) {
  const titleId = useId();
  // Solo cierra por el fondo si el gesto entero (pulsar y soltar) ocurrió sobre él: arrastrar desde dentro del
  // diálogo y soltar fuera, por ejemplo al seleccionar texto, no lo cierra.
  const pressedOnBackdrop = useRef(false);
  const hasHeading = namedByHeading(variant, header, closeButton);
  const dialog = useRef<HTMLDialogElement>(null);

  useModalOpening(dialog, open);

  // Con el modal abierto la página de fondo no se desplaza: solo el contenido del diálogo tiene barra.
  useEffect(() => (open ? lockPageScroll() : undefined), [open]);

  return (
    // El clic sobre el fondo (el propio <dialog>) cierra; el teclado cierra con `Escape`, que resuelve
    // la plataforma, así que el clic no necesita un equivalente de teclado.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialog}
      {...(hasHeading ? { 'aria-labelledby': titleId } : { 'aria-label': title })}
      // Un diálogo anidado (la búsqueda ampliada dentro de una hoja) emite `close` y `cancel` que React propaga al
      // contenedor: solo cuentan los del propio diálogo.
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        if (!closable) {
          event.preventDefault();
          onEscape?.();
        }
      }}
      // Sin `showModal` (entornos sin el modal nativo), `Escape` no llega como `cancel`: se atiende aquí, igual que lo haría
      // la plataforma —solo el del propio diálogo y si ningún control interior lo consumió—.
      onKeyDown={(event) => escapeWithoutNativeModal(event, closable, onClose, onEscape)}
      onPointerDown={(event) => {
        pressedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const startedOnBackdrop = pressedOnBackdrop.current;
        pressedOnBackdrop.current = false;
        if (closable && startedOnBackdrop && event.target === event.currentTarget) onClose();
      }}
      className={joinClasses('enter-animation text-on-surface backdrop:bg-scrim/32', VARIANTS[variant], className)}
    >
      <DialogTitle variant={variant} title={title} titleId={titleId} header={header} closeButton={closeButton} onClose={onClose} />
      {OVERLAPPING.includes(variant) && (
        <header className="flex min-h-16 shrink-0 items-center gap-1 px-2 py-2">
          <IconButton aria-label={UI_TEXTS.close} onClick={onClose}>
            <Icon name="close" />
          </IconButton>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} tabIndex={focusTitle ? -1 : undefined} data-autofocus={focusTitle ? '' : undefined} className={joinClasses('text-title-large-emphasized text-balance', focusTitle && 'outline-none')}>
              <KeepHyphenated text={title} />
            </h2>
            {subtitle !== undefined && <p className="text-body-small text-on-surface-variant">{subtitle}</p>}
          </div>
        </header>
      )}
      <div className={OVERLAPPING.includes(variant) ? 'min-h-0 flex-1 overflow-y-auto px-6 pt-2 pb-4' : undefined}>{children}</div>
      {actions !== undefined && (
        <div className={joinClasses('flex justify-end gap-2', OVERLAPPING.includes(variant) ? 'shrink-0 px-6 pb-6' : 'mt-6')}>{actions}</div>
      )}
    </dialog>
  );
}
