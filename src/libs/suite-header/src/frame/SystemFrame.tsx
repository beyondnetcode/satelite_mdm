import { joinClasses, useScrolled, useWindowSizeClass } from '@suite/ui';
import { isDesktop } from '@sil/ui-tokens';
import { isDestinationRoot } from '@suite/contracts';
import { useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { HEADER_TEXTS } from '../header-texts.ts';
import { SystemFrameContext, type SystemFrameControls } from './SystemFrameContext.tsx';
import { BarActions, FrameChip, TopBar } from './FrameBar.tsx';
import { CompactFab, ModalNavigation, RAIL, Rail, drawerPortal } from './FrameRail.tsx';
import { useFocusOnScreenChange, useMenuOpen, useRailCollapsed } from './frame-state.ts';
import type { SystemFrameProps } from './system-frame-types.ts';

export type { SignInDetails, SystemFrameProps } from './system-frame-types.ts';

const NEVER = (): boolean => false;
const WHOLE_PATH = (pathname: string): string => pathname;

/**
 * Lienzo y hoja de contenido por anchura (D-055). En compact, el contenido va a sangre sobre `surface`. Desde medium, el
 * lienzo de Google Drive: barra y riel sobre `surface-container` (la «Superficie suave» de la guía Doukast) y el contenido
 * en una hoja `surface` (el «Fondo») de esquina grande. La hoja conserva `surface` para que los campos, las cabeceras
 * fijas y las barras de acción, que se pintan sobre `surface`, sigan encajando sin cambios.
 */
const MAIN = 'min-w-0 flex-1 px-4 pb-24 outline-none medium:px-6 expanded:pb-6';
const COMPACT_SHEET = `${MAIN} pt-2`;
const WIDE_SHEET = `${MAIN} mr-4 mb-4 min-h-dvh rounded-xl bg-surface pt-4`;
const layoutOf = (compact: boolean) =>
  compact ? { canvas: 'relative min-h-dvh bg-surface text-on-surface', sheet: COMPACT_SHEET } : { canvas: 'relative min-h-dvh bg-surface-container text-on-surface', sheet: WIDE_SHEET };

/**
 * Marco común de un sistema de la suite (ADR-0245 D4.1, ADR-0110 §2.7, D-021, D-036, D-080): la cabecera común y la
 * navegación local que aporta cada sistema, adaptadas a la clase de tamaño de ventana de M3:
 * - `expanded` o mayor: cabecera de la suite + menú de 256 dp (D-994) con el FAB extendido, plegable a 96 dp con el botón
 *   del pie del riel (se recuerda);
 * - `medium`: cabecera de la suite + riel contraído PERMANENTE de 96 dp con el FAB de icono; el botón de menú de su
 *   cabecera abre el riel expandido modal (el mismo `<dialog>` que el cajón de `compact`);
 * - `compact`: barra con el menú, la marca y el sistema (o la cabecera de la pantalla); el riel abre como cajón
 *   modal (`<dialog>`: el resto queda inerte y el foco atrapado) y el FAB extendido va abajo a la derecha y se
 *   contrae a icono al desplazar (R-18). La barra pasa de `surface` a `surface-container` al desplazar (UI-04).
 * La barra de navegación inferior no se usa: M3 la reserva para tres a cinco destinos. El primer foco es el enlace
 * para saltar al contenido (WCAG 2.4.1). El contenido de ancho acotado se centra en la ventana, no en el hueco que
 * deja el riel, con el ancho que el marco publica en `--frame-rail` (G-803).
 */
export function SystemFrame(props: SystemFrameProps) {
  const { systemName, destinations, primaryAction, footer, children } = props;
  const sizeClass = useWindowSizeClass();
  const compact = sizeClass === 'compact';
  const desktop = isDesktop(sizeClass);
  // El riel plegado por el usuario (D-080) también cambia el ancho que se publica para centrar el contenido (G-803).
  const [railCollapsed, toggleRail] = useRailCollapsed();
  const railExpanded = desktop && !railCollapsed;
  const rail = RAIL[railExpanded ? 'expanded' : 'collapsed'];
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useMenuOpen(sizeClass);
  // La hoja «Tu sesión» de `compact` la abren el avatar y el chip de contexto (UX-SIL-001-A2 §3.4).
  const [sessionSheet, setSessionSheet] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [pageHeader, setPageHeader] = useState(false);
  const { scrolled, sentinel } = useScrolled();
  const main = useFocusOnScreenChange((props.screenKey ?? WHOLE_PATH)(pathname));
  const { hidesBar, showFab } = compactChrome(props, compact, pathname);

  const controls = useMemo<SystemFrameControls>(
    () => ({ compactSlot: slot, registerCompactHeader: setPageHeader, openMenu: () => setMenuOpen(true), sessionSheetOpen: sessionSheet, setSessionSheetOpen: setSessionSheet }),
    [slot, setMenuOpen, sessionSheet],
  );

  return (
    <SystemFrameContext value={controls}>
      <div className={layoutOf(compact).canvas}>
        <div ref={sentinel} aria-hidden="true" className="pointer-events-none absolute top-0 left-0 h-px w-px" />
        <a
          href="#contenido"
          className="sr-only z-50 rounded-full bg-primary px-4 py-2 text-label-large text-on-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          {HEADER_TEXTS.skipLink}
        </a>

        {!hidesBar && (
          <TopBar
            systemName={systemName}
            portalLink={props.portalLink ?? true}
            systemSwitcher={props.systemSwitcher}
            compact={compact}
            withPageHeader={pageHeader}
            onSlot={setSlot}
            onMenu={() => setMenuOpen(true)}
            menuOpen={menuOpen}
            scrolled={scrolled}
          >
            <BarActions systemName={systemName} signIn={props.signIn} accountExtras={props.accountExtras} settingsLink={props.settingsLink} notifications={props.notifications ?? true} />
          </TopBar>
        )}
        {!hidesBar && compact && <FrameChip signIn={props.signIn} />}

        <div className={joinClasses('flex items-start', !compact && rail.published)}>
          {!compact && (
            <Rail
              systemName={systemName}
              destinations={destinations}
              primaryAction={primaryAction}
              desktop={desktop}
              expanded={railExpanded}
              onToggle={toggleRail}
              menuOpen={menuOpen}
              onMenu={() => setMenuOpen(true)}
            />
          )}
          {/* Desde medium, el lienzo de Google Drive con los colores Doukast (D-055): la «Superficie suave» (`surface-container`)
              compartida por la barra y el riel, y el contenido en una hoja «Fondo» (`surface`) de esquina grande. */}
          <main ref={main} id="contenido" tabIndex={-1} className={layoutOf(compact).sheet}>
            {children}
            {footer !== undefined && <footer className="mt-10 text-body-small text-on-surface-variant">{footer}</footer>}
          </main>
        </div>

        {!desktop && (
          <ModalNavigation
            systemName={systemName}
            destinations={destinations}
            primaryAction={primaryAction}
            open={menuOpen}
            portal={drawerPortal(compact, props.portalLink)}
            onClose={() => setMenuOpen(false)}
          />
        )}

        {showFab && primaryAction !== undefined && <CompactFab action={primaryAction} scrolled={scrolled} />}
      </div>
    </SystemFrameContext>
  );
}

/**
 * Qué piezas propias de `compact` se ven en esta ruta: la barra superior (una pantalla puede ocultarla) y el FAB de la acción
 * principal (por omisión, solo en la raíz de un destino). Fuera de `compact`, ninguna de las dos decisiones aplica.
 */
function compactChrome(props: SystemFrameProps, compact: boolean, pathname: string): { readonly hidesBar: boolean; readonly showFab: boolean } {
  if (!compact) return { hidesBar: false, showFab: false };
  const showsFabOn = props.showCompactFab ?? ((path: string) => isDestinationRoot(props.destinations, path));
  return {
    hidesBar: (props.hidesBarInCompact ?? NEVER)(pathname),
    showFab: props.primaryAction !== undefined && showsFabOn(pathname),
  };
}
