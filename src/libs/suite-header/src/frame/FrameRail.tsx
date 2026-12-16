import { Icon, IconButton, ModalDialog, fabStyles, joinClasses } from '@suite/ui';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { PortalBrandLink } from './FrameBar.tsx';
import { SystemNavigation, type SystemEntry, type SystemPrimaryAction } from './SystemNavigation.tsx';
import { FRAME_TEXTS } from './frame-texts.ts';

/* Navegación del marco (`SystemFrame.tsx`): riel permanente, cajón o riel modal y FAB de `compact`. */

const RAIL_ID = 'riel-navegacion';

/**
 * Ancho del riel permanente y la variable `--frame-rail` que lo publica al contenido, para que una columna de ancho
 * acotado (`window-column-*` de `ui-tokens`) se centre en la ventana y no en el hueco que deja el riel (G-803). Van
 * juntos para que no se separen: si el riel cambia de ancho, el contenido se recoloca en el mismo render. En
 * `compact` no hay riel permanente (el cajón es modal y no empuja nada): la variable queda sin definir, que vale 0.
 * Desplegado, el ancho es el del menú lateral de 256 dp (D-994), del token de componente que usa `drawer-width`.
 */
export const RAIL = {
  expanded: { width: 'drawer-width', published: '[--frame-rail:var(--md-comp-navigation-drawer-width)]' },
  collapsed: { width: 'w-24', published: '[--frame-rail:--spacing(24)]' },
} as const;

interface ModalNavigationProps {
  readonly systemName: string;
  readonly destinations: readonly SystemEntry[];
  readonly primaryAction: SystemPrimaryAction | undefined;
  readonly open: boolean;
  /**
   * La salida al portal dentro del cajón: `destination`, el destino «Ir al portal» (`compact`, ADR-0245 D4.5); `brand`,
   * la marca en la cabecera del cajón (`compact` sin «Ir al portal», D-081, G-821); `none`, ninguna (`medium`, donde la
   * cabecera de la suite está siempre a la vista).
   */
  readonly portal: 'destination' | 'brand' | 'none';
  readonly onClose: () => void;
}

/** La salida al portal del cajón: solo en `compact`, el destino «Ir al portal» o, sin él, la marca. */
export function drawerPortal(compact: boolean, portalLink = true): ModalNavigationProps['portal'] {
  if (!compact) return 'none';
  return portalLink ? 'destination' : 'brand';
}

/** El cajón de `compact` y el riel expandido modal de `medium`: el mismo `<dialog>`, que se cierra al elegir un destino. */
export function ModalNavigation({ systemName, destinations, primaryAction, open, portal, onClose }: ModalNavigationProps) {
  return (
    <ModalDialog variant="rail" title={FRAME_TEXTS.navigation(systemName)} open={open} onClose={onClose}>
      <div className="mb-1 flex items-center gap-1">
        <IconButton aria-label={FRAME_TEXTS.closeMenu} onClick={onClose}>
          <Icon name="close" />
        </IconButton>
        {portal === 'brand' && <PortalBrandLink withText onNavigate={onClose} />}
      </div>
      <SystemNavigation
        systemName={systemName}
        destinations={destinations}
        primaryAction={primaryAction}
        variant="expanded"
        withPortal={portal === 'destination'}
        onNavigate={onClose}
      />
    </ModalDialog>
  );
}

interface RailProps {
  readonly systemName: string;
  readonly destinations: readonly SystemEntry[];
  readonly primaryAction: SystemPrimaryAction | undefined;
  readonly desktop: boolean;
  /** Desde `expanded`, el riel desplegado (no plegado por el usuario); lo decide el marco, que publica su ancho. */
  readonly expanded: boolean;
  readonly onToggle: () => void;
  /** `medium`: el riel modal está abierto. */
  readonly menuOpen: boolean;
  readonly onMenu: () => void;
}

/**
 * Riel permanente (`medium` o más). Desde `expanded` el usuario lo pliega a 96 dp y lo despliega con el botón del pie
 * del riel (D-994), no arriba: arriba a la izquierda queda solo el conmutador de sistemas de la cabecera (ADR-0245
 * D4.1), que se confundía con un icono de menú pegado a él. En `medium`, el botón de menú de su cabecera (D-080) abre el
 * riel expandido modal, que no empuja el contenido. Tiene alto máximo y desplazamiento propio: con muchos destinos los
 * últimos no quedan fuera de la pantalla.
 */
export function Rail({ systemName, destinations, primaryAction, desktop, expanded, onToggle, menuOpen, onMenu }: RailProps) {
  return (
    <div id={RAIL_ID} className={joinClasses('rail-viewport sticky top-16 flex shrink-0 flex-col overflow-y-auto', RAIL[expanded ? 'expanded' : 'collapsed'].width)}>
      {!desktop && (
        <div className="flex justify-center px-2 pt-2">
          <IconButton aria-label={FRAME_TEXTS.openMenu} aria-haspopup="dialog" aria-expanded={menuOpen} onClick={onMenu}>
            <Icon name="menu" />
          </IconButton>
        </div>
      )}
      <SystemNavigation
        systemName={systemName}
        destinations={destinations}
        primaryAction={primaryAction}
        variant={expanded ? 'expanded' : 'collapsed'}
      />
      {desktop && <RailToggle expanded={expanded} onToggle={onToggle} />}
    </div>
  );
}

/**
 * Pie del riel: «Contraer menú» (expandido, con texto, como un destino de 32 dp) o el botón de icono «Expandir menú»
 * (contraído, con tooltip). Fijo abajo dentro del riel desplazable, con el fondo de la superficie para no transparentar.
 * Son dos botones distintos: al pulsar uno, el foco pasa al que lo sustituye (WCAG 2.4.3), para que el teclado no lo
 * pierda en `<body>`.
 */
function RailToggle({ expanded, onToggle }: { readonly expanded: boolean; readonly onToggle: () => void }) {
  const label = expanded ? FRAME_TEXTS.collapseMenu : FRAME_TEXTS.expandMenu;
  const container = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  // Llevar el foco es sincronizar con el DOM, un sistema externo: va en un efecto, tras pintar el botón nuevo.
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    container.current?.querySelector('button')?.focus();
  }, [expanded]);
  const toggle = (): void => {
    refocus.current = true;
    onToggle();
  };
  return (
    <div ref={container} className={joinClasses('sticky bottom-0 mt-auto flex bg-surface-container p-2', expanded ? 'justify-start' : 'justify-center')}>
      {expanded ? (
        <button
          type="button"
          aria-label={label}
          aria-expanded={expanded}
          aria-controls={RAIL_ID}
          onClick={toggle}
          className="state-layer flex h-nav-item w-full cursor-pointer items-center gap-3 rounded-full px-3 text-label-large whitespace-nowrap text-on-surface-variant"
        >
          <Icon name="navigate_before" className="size-nav-icon shrink-0" />
          {/* Visible corto; el nombre accesible completo lo contiene (WCAG 2.5.3). */}
          {FRAME_TEXTS.collapseMenuShort}
        </button>
      ) : (
        <IconButton aria-label={label} aria-expanded={expanded} aria-controls={RAIL_ID} onClick={toggle}>
          <Icon name="navigate_next" />
        </IconButton>
      )}
    </div>
  );
}

/** R-18: el FAB extendido de `compact` se contrae a icono al desplazar; el nombre accesible no cambia. */
export function CompactFab({ action, scrolled }: { readonly action: SystemPrimaryAction; readonly scrolled: boolean }) {
  return (
    <Link to={action.path} className={fabStyles(joinClasses('fixed right-4 bottom-4 z-30', scrolled && 'w-14 px-0'))}>
      <Icon name={action.icon} />
      <span className={scrolled ? 'sr-only' : undefined}>{action.label}</span>
    </Link>
  );
}
