import {
  IconButton,
  Icon,
  KeepHyphenated,
  PageHelp,
  Tooltip,
  buttonStyles,
  fabStyles,
  iconButtonStyles,
  joinClasses,
  useWindowSizeClass,
  type IconName,
  type PageHelpContent,
} from '@suite/ui';
import { useEffect, useState, type MouseEvent, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavigationType, useNavigationType } from 'react-router';
import { useSystemFrame } from '../frame/SystemFrameContext.tsx';
import { PAGE_HEADER_TEXTS } from './page-header-texts.ts';

/**
 * La acción principal de la pantalla (UI-SUITE-001 §4.1): «Agregar expediente», «Nuevo paquete». Es un enlace a su pantalla de
 * alta. Desde `medium` es el botón relleno al final de la cabecera; en `compact` pasa a FAB extendido abajo a la derecha, para
 * que la barra superior conserve el título (PS-04).
 */
export interface PagePrimaryAction {
  readonly label: string;
  readonly to: string;
  /** Lo que viaja en el historial (p. ej. la búsqueda de la bandeja, para que «Volver» la conserve). */
  readonly state?: unknown;
  /** Por omisión, `add`. */
  readonly icon?: IconName;
}

interface Props {
  readonly title: string;
  /**
   * Qué es la pantalla, detrás del icono ⓘ al lado del título (`PageHelp` de `@suite/ui`, el estándar de MDM, D-1061). Sustituye a
   * los subtítulos y párrafos descriptivos bajo el título (pedido del propietario del 2026-11-26).
   */
  readonly help?: PageHelpContent | undefined;
  /**
   * Solo la IDENTIDAD de un registro en su ficha («EXPO · BK 7781150 · …», «Estado: Creado»): un dato, no una explicación. Lo que
   * explica la pantalla va en `help`.
   */
  readonly subtitle?: string;
  /**
   * Destino de «Volver» (M3 no tiene migas: navegación hacia arriba con un botón de icono). **Solo** en pantallas que NO son
   * destino del riel —fichas, formularios, subpantallas—: un destino del riel ya es la raíz de su navegación (UI-SUITE-001 §4.1).
   */
  readonly backTo?: string;
  /** Lo que «Volver» deja en el `state` del historial (p. ej. la búsqueda de la bandeja para el expediente, D-085). */
  readonly backState?: unknown;
  readonly backLabel?: string;
  /**
   * Si se da, un clic simple en «Volver» no navega: llama a esta función, p. ej. para confirmar el descarte de los cambios
   * sin guardar (D-085). «Volver» sigue siendo un enlace: un clic con tecla modificadora lo abre en otra pestaña.
   */
  readonly onBack?: (() => void) | undefined;
  /** La acción principal (UI-SUITE-001 §4.1): botón relleno desde `medium`, FAB en `compact`. */
  readonly primaryAction?: PagePrimaryAction | undefined;
  /** Acciones secundarias (máximo dos, de texto o de icono), antes de la principal. */
  readonly actions?: ReactNode;
  /**
   * Dónde van las acciones secundarias en `compact`. Por omisión, en una fila propia bajo la barra (`below`): un botón con texto
   * en la barra dejaba el título en 0 px (HP-08, lo detectó la E2E de PS-12). `bar` solo para botones de icono, que caben.
   */
  readonly compactActions?: 'bar' | 'below';
  /** Una pieza junto al título (p. ej. el aviso de los campos por corregir). */
  readonly adornment?: ReactNode | undefined;
  /** Tras llegar a la pantalla desde otra de la aplicación, el foco va al título (WCAG 2.4.3). */
  readonly focusTitle?: boolean;
  /** El `h1`, para la pantalla que gestiona el foco por su cuenta (p. ej. tras cerrar un diálogo); incompatible con `focusTitle`. */
  readonly titleRef?: Ref<HTMLHeadingElement> | undefined;
  readonly className?: string;
}

/** Más caracteres que estos no caben a `title-large` en la barra de `compact` (412 dp). */
const LONG_TITLE = 12;

/**
 * Un título largo (el ID de operación, «Servicios planificados») no cabe a 22 dp con tres iconos más el avatar:
 * baja a `title-medium` en hasta dos líneas y se lee completo (UI-SIL-001 §4.1, criterio 3).
 */
function compactTitleClass(title: string): string {
  return title.length > LONG_TITLE ? 'line-clamp-2 text-title-medium leading-5' : 'truncate text-title-large-emphasized';
}

/** Lo que una persona enfoca para operar: si el foco ya está en uno de estos, lo puso ella y no se le quita. */
const OPERABLE = 'input, select, textarea, button, a[href], [contenteditable], [tabindex]:not([tabindex="-1"])';

/**
 * Si, entre el montaje y el cuadro en que el título toma el foco, la persona ya llevó el foco a un control de la pantalla
 * nueva (un clic o un Tab rápidos nada más verla), el título no se lo quita: lo escrito se perdería, porque un combobox
 * restaura su texto al perder el foco (G-1490). El foco que el marco deja en `main` (`tabindex="-1"`) o en `body` no lo
 * puso la persona, y un control de la pantalla anterior que sigue montado (el riel) ya estaba enfocado antes.
 */
function focusWasTaken(before: Element | null, node: HTMLHeadingElement): boolean {
  const active = document.activeElement;
  return active !== null && active !== before && active !== node && active.matches(OPERABLE);
}

/** El `h1` de la pantalla; con `focus`, recibe el foco al llegar desde otra pantalla de la aplicación (WCAG 2.4.3). */
function Title({
  focus,
  titleRef,
  className,
  children,
}: {
  readonly focus: boolean;
  readonly titleRef: Ref<HTMLHeadingElement> | undefined;
  readonly className: string;
  readonly children: ReactNode;
}) {
  const navigationType = useNavigationType();
  // El elemento en estado, no en un ref: si el título se vuelve a montar en otro lugar, el foco lo sigue.
  const [node, setNode] = useState<HTMLHeadingElement | null>(null);
  // En `compact` el título se reubica en el top app bar, que se hace visible un instante después de montarse:
  // el foco espera al siguiente cuadro para no caer en un elemento oculto.
  useEffect(() => {
    if (!focus || node === null || navigationType === NavigationType.Pop) return;
    const before = document.activeElement;
    const frame = requestAnimationFrame(() => {
      if (!focusWasTaken(before, node)) node.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, node, navigationType]);
  return (
    <h1 ref={focus ? setNode : titleRef} tabIndex={focus || titleRef !== undefined ? -1 : undefined} className={joinClasses(className, 'outline-none')}>
      {children}
    </h1>
  );
}

interface TitleRowProps {
  readonly title: string;
  readonly help: PageHelpContent | undefined;
  readonly focus: boolean;
  readonly titleRef: Ref<HTMLHeadingElement> | undefined;
  readonly className: string;
  readonly rowClassName: string;
}

/** El título y, si la pantalla la tiene, su ayuda ⓘ FUERA del `h1`: el nombre del encabezado sigue siendo solo el título (como `PageTitle`). */
function TitleRow({ title, help, focus, titleRef, className, rowClassName }: TitleRowProps) {
  return (
    <div className={rowClassName}>
      <Title focus={focus} titleRef={titleRef} className={className}>
        <KeepHyphenated text={title} />
      </Title>
      {help !== undefined && <PageHelp help={help} />}
    </div>
  );
}

/** Un clic simple (botón principal, sin teclas modificadoras) se queda en la pantalla y llama a `onBack`. */
function interceptBack(event: MouseEvent<HTMLAnchorElement>, onBack: () => void): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  onBack();
}

interface BackLinkProps {
  readonly destination: string;
  readonly state: unknown;
  readonly label: string;
  readonly onBack: (() => void) | undefined;
}

function BackLink({ destination, state, label, onBack }: BackLinkProps) {
  return (
    <Tooltip text={label}>
      <Link
        to={destination}
        state={state}
        aria-label={label}
        onClick={onBack === undefined ? undefined : (event) => interceptBack(event, onBack)}
        className={iconButtonStyles('-ml-3 text-on-surface')}
      >
        <Icon name="arrow_back" />
      </Link>
    </Tooltip>
  );
}

/** La acción principal desde `medium`: botón relleno de M3 con icono, al final de la cabecera. */
function PrimaryButton({ action }: { readonly action: PagePrimaryAction }) {
  return (
    <Link to={action.to} state={action.state} className={buttonStyles('filled', 'pr-6 pl-4')}>
      <Icon name={action.icon ?? 'add'} className="size-4.5" />
      {action.label}
    </Link>
  );
}

/** La acción principal en `compact`: FAB extendido fijo abajo a la derecha (M3), fuera de la barra superior. */
function PrimaryFab({ action }: { readonly action: PagePrimaryAction }) {
  return createPortal(
    <Link to={action.to} state={action.state} data-page-fab="" className={fabStyles('fixed right-4 bottom-4 z-30')}>
      <Icon name={action.icon ?? 'add'} />
      {action.label}
    </Link>,
    document.body,
  );
}

/** Las props ya resueltas que comparten las dos formas de la cabecera. */
type HeaderProps = Omit<Props, 'backLabel' | 'focusTitle'> & { readonly backLabel: string; readonly focusTitle: boolean };

/** El extremo izquierdo de `compact`: «Volver» en una subpantalla, el menú en un destino del riel. */
function CompactLead({ backTo, backState, backLabel, onBack, openMenu }: HeaderProps & { readonly openMenu: () => void }) {
  if (backTo !== undefined) return <BackLink destination={backTo} state={backState} label={backLabel} onBack={onBack} />;
  return (
    <IconButton aria-label={PAGE_HEADER_TEXTS.openMenu} onClick={openMenu} className="-ml-1">
      <Icon name="menu" />
    </IconButton>
  );
}

/** `compact`: la cabecera va en el hueco de la barra superior del marco y la acción principal baja a FAB (PS-04). */
function CompactHeader(props: HeaderProps & { readonly slot: HTMLElement; readonly openMenu: () => void }) {
  const { title, help, subtitle, primaryAction, actions, compactActions = 'below', adornment, focusTitle, titleRef, slot } = props;
  const inBar = compactActions === 'bar';
  return (
    <>
      {!inBar && actions !== undefined && (
        <div data-pattern="page-header-actions" className="flex flex-wrap items-center justify-end gap-2 pt-2">
          {actions}
        </div>
      )}
      {createPortal(
        <>
          <CompactLead {...props} />
          <div className="min-w-0 flex-1">
            <TitleRow
              title={title}
              help={help}
              focus={focusTitle}
              titleRef={titleRef}
              className={joinClasses('min-w-0', compactTitleClass(title))}
              rowClassName="flex min-w-0 items-center gap-x-1"
            />
            {subtitle !== undefined && <p className="truncate text-body-small text-on-surface-variant">{subtitle}</p>}
          </div>
          {adornment}
          {inBar && actions !== undefined && <div className="flex shrink-0 items-center">{actions}</div>}
        </>,
        slot,
      )}
      {primaryAction !== undefined && <PrimaryFab action={primaryAction} />}
    </>
  );
}

/** Desde `medium` (o fuera del marco): la cabecera en la página, con las acciones a la derecha. */
function InlineHeader(props: HeaderProps & { readonly compact: boolean }) {
  const { title, help, subtitle, backTo, backState, backLabel, onBack, primaryAction, actions, adornment, focusTitle, titleRef, className, compact } = props;
  const primary = primaryAction === undefined ? null : compact ? <PrimaryFab action={primaryAction} /> : <PrimaryButton action={primaryAction} />;
  return (
    <header data-pattern="page-header" className={joinClasses('flex min-h-16 flex-wrap items-center gap-x-2 gap-y-2 pt-6', className)}>
      {backTo !== undefined && <BackLink destination={backTo} state={backState} label={backLabel} onBack={onBack} />}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0">
          <TitleRow
            title={title}
            help={help}
            focus={focusTitle}
            titleRef={titleRef}
            className="truncate text-title-large-emphasized medium:text-headline-small-emphasized"
            rowClassName="flex min-w-0 flex-wrap items-center gap-x-1"
          />
          {subtitle !== undefined && <p className="text-body-medium text-on-surface-variant">{subtitle}</p>}
        </div>
        {adornment}
      </div>
      {(actions !== undefined || primary !== null) && (
        <div className="flex items-center gap-2">
          {actions}
          {primary}
        </div>
      )}
    </header>
  );
}

/**
 * Cabecera de pantalla común de la suite (UI-SUITE-001 §4.1, PS-01): «Volver» solo fuera de los destinos del riel, título (`h1`)
 * con su ayuda ⓘ (D-1061) y, en una ficha, la identidad del registro; a la derecha, las acciones secundarias y la principal.
 * En `compact` se fusiona con la barra superior del marco común (UX-SIL-001 §3.1): el título pasa a `title-large-emphasized`,
 * el contexto a `body-small`, quedan solo las acciones secundarias y la principal baja a FAB (PS-04), de modo que el título
 * siempre se lee. Fuera de un `SystemFrame` (pruebas aisladas) se pinta en la página.
 */
export function PageHeader({ backLabel = PAGE_HEADER_TEXTS.back, focusTitle = false, ...rest }: Props) {
  const frame = useSystemFrame();
  const slot = frame?.compactSlot ?? null;
  const compact = useWindowSizeClass() === 'compact';
  const merged = compact && slot !== null;
  const register = frame?.registerCompactHeader;
  useEffect(() => {
    if (!merged) return;
    register?.(true);
    return () => register?.(false);
  }, [register, merged]);

  const props: HeaderProps = { ...rest, backLabel, focusTitle };
  if (merged && frame !== null) return <CompactHeader {...props} slot={slot} openMenu={frame.openMenu} />;
  return <InlineHeader {...props} compact={compact} />;
}
