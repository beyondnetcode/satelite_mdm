import { Icon, Tooltip, fabStyles, joinClasses, type IconName } from '@suite/ui';
import { activeDestinationPath, isDestinationActive, isNavGroup } from '@suite/contracts';
import { useId, type ReactElement } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useLeaveGuard } from '../LeaveGuardContext.tsx';
import { FRAME_TEXTS } from './frame-texts.ts';
import { railEntries, useActiveInView, useCollapsedGroups, useGuardedNavigation, type CollapsedGroup } from './navigation-state.ts';
import type { SystemEntry, SystemGroup, SystemGroupItem, SystemPrimaryAction } from './navigation-types.ts';

export type { SystemDestination, SystemEntry, SystemGroup, SystemGroupItem, SystemPrimaryAction } from './navigation-types.ts';

/**
 * Un destino del riel (UI-SIL-001 §4.2). Contraído (riel de 96 dp, plegado o en `medium`): de 80 dp de ancho y **solo
 * el icono** de 24 dp, sin etiqueta visible (D-080), dentro del indicador de 56 × 56 dp (`full`) que se rellena de
 * `primary-container` en el seleccionado (píldora del panel de Google Drive, D-055); el seleccionado se distingue por la forma del indicador, no solo por
 * color. Los estados del enlace (hover, foco, pulsado) y el anillo de foco del teclado se pintan en el indicador (G-601).
 * El nombre queda como nombre accesible y en el tooltip, como el FAB de icono. Expandido (menú de 256 dp, D-994,
 * al modo de Google Drive): píldora de 32 dp con forma `full`, icono de 20 dp y etiqueta en una sola línea; si no cabe,
 * se trunca y el nombre completo sigue siendo el nombre accesible y el `title`.
 */
function destinationStyles(expanded: boolean, active: boolean, withIcon = true): string {
  // Contraído, el enlace no lleva capa de estado ni anillo propios: los pinta su indicador (`state-layer-indicator`).
  if (!expanded) return 'flex w-20 cursor-pointer justify-center py-1';
  return joinClasses(
    'state-layer flex h-nav-item cursor-pointer items-center gap-3 rounded-full pr-3 text-label-large whitespace-nowrap',
    // Sin icono (un hijo de grupo), el texto se alinea con el de los destinos que lo llevan: 12 + 20 + 12 dp.
    withIcon ? 'pl-3' : 'pl-11',
    active ? 'bg-primary-container text-on-primary-container' : 'text-on-surface-variant',
  );
}

interface ContentProps {
  readonly expanded: boolean;
  readonly active: boolean;
  readonly icon: IconName | undefined;
  readonly label: string;
}

/** Sin icono en el riel contraído (un grupo sin `collapsedAs` mal declarado): la inicial, para no dejar el hueco vacío. */
function Glyph({ icon, label }: { readonly icon: IconName | undefined; readonly label: string }) {
  if (icon !== undefined) return <Icon name={icon} />;
  return (
    <span aria-hidden="true" className="flex size-6 items-center justify-center text-title-medium">
      {label.slice(0, 1)}
    </span>
  );
}

function DestinationContent({ expanded, active, icon, label }: ContentProps) {
  if (expanded) {
    return (
      <>
        {icon !== undefined && <Icon name={icon} className="size-nav-icon shrink-0" />}
        <span className="min-w-0 truncate" title={label}>
          {label}
        </span>
      </>
    );
  }
  return (
    <span
      className={joinClasses(
        'state-layer-indicator flex size-14 items-center justify-center rounded-full',
        active ? 'bg-primary-container text-on-primary-container' : 'text-on-surface-variant',
      )}
    >
      <Glyph icon={icon} label={label} />
    </span>
  );
}

/** En el riel contraído, un control de solo icono lleva su nombre en un tooltip, que aparece también con el foco. */
function withTooltip(expanded: boolean, label: string, control: ReactElement): ReactElement {
  return expanded ? control : <Tooltip text={label}>{control}</Tooltip>;
}

/**
 * FAB de la acción principal arriba del riel. En el riel contraído de 96 dp es de solo icono: conserva el nombre
 * accesible y un tooltip (que aparece también con el foco del teclado).
 */
function PrimaryActionLink({ action, expanded, onNavigate }: { readonly action: SystemPrimaryAction; readonly expanded: boolean; readonly onNavigate: (() => void) | undefined }) {
  const guarded = useGuardedNavigation(onNavigate);
  const link = (
    <Link
      to={action.path}
      onClick={guarded(action.path)}
      {...(expanded ? {} : { 'aria-label': action.label })}
      className={fabStyles(expanded ? 'mb-3 self-start' : 'mb-3 w-14 px-0')}
    >
      <Icon name={action.icon} />
      {expanded && action.label}
    </Link>
  );
  return withTooltip(expanded, action.label, link);
}

interface DestinationItemProps {
  readonly destination: SystemGroupItem;
  readonly expanded: boolean;
  /** Dirección del destino activo (el más específico, `activeDestinationPath`), o `null`. */
  readonly activePath: string | null;
  readonly onNavigate: (() => void) | undefined;
}

function DestinationItem({ destination, expanded, activePath, onNavigate }: DestinationItemProps) {
  const active = destination.path === activePath;
  const guarded = useGuardedNavigation(onNavigate);
  return (
    <li>
      {withTooltip(
        expanded,
        destination.label,
        <Link
          to={destination.path}
          {...(active ? { 'aria-current': 'page' as const } : {})}
          onClick={guarded(destination.path)}
          {...(expanded ? {} : { 'aria-label': destination.label })}
          className={destinationStyles(expanded, active, destination.icon !== undefined)}
        >
          <DestinationContent expanded={expanded} active={active} icon={destination.icon} label={destination.label} />
        </Link>,
      )}
    </li>
  );
}

interface GroupItemProps {
  readonly group: SystemGroup;
  readonly expanded: boolean;
  readonly activePath: string | null;
  readonly first: boolean;
  readonly collapsed: boolean;
  readonly onToggle: () => void;
  readonly onNavigate: (() => void) | undefined;
}

/**
 * Grupo del riel. Expandido: encabezado en `title-small` que pliega la lista (disclosure nativo, `aria-expanded`);
 * el grupo que contiene la pantalla activa queda siempre abierto y su encabezado no se pliega, para no esconder el
 * destino activo. Contraído (96 dp): sin encabezado, con un divisor entre grupos; la lista conserva el nombre del
 * grupo como nombre accesible. Los ids son de cada riel: en `medium` el riel contraído y el riel modal están a la vez
 * en la página.
 */
function GroupItem({ group, expanded, activePath, first, collapsed, onToggle, onNavigate }: GroupItemProps) {
  const listId = useId();
  const headerId = `${listId}-titulo`;
  const containsActive = group.items.some((destination) => destination.path === activePath);
  const open = !expanded || containsActive || !collapsed;
  const headerStyles = 'flex h-10 w-full items-center justify-between rounded-full px-3 text-title-small text-on-surface-variant';
  return (
    <li className={joinClasses(!first && 'mt-2 border-t border-outline-variant pt-2', !expanded && 'w-full')}>
      {expanded &&
        (containsActive ? (
          <span id={headerId} className={headerStyles}>
            {group.label}
          </span>
        ) : (
          <button type="button" id={headerId} aria-expanded={open} aria-controls={listId} onClick={onToggle} className={joinClasses('state-layer cursor-pointer', headerStyles)}>
            {group.label}
            <Icon name={open ? 'expand_less' : 'expand_more'} />
          </button>
        ))}
      <ul
        id={listId}
        {...(expanded ? { 'aria-labelledby': headerId } : { 'aria-label': group.label })}
        hidden={!open}
        className={joinClasses('flex flex-col', !expanded && 'items-center gap-1')}
      >
        {group.items.map((destination) => (
          <DestinationItem key={destination.path} destination={destination} expanded={expanded} activePath={activePath} onNavigate={onNavigate} />
        ))}
      </ul>
    </li>
  );
}

export interface SystemNavigationProps {
  readonly systemName: string;
  /** Destinos sueltos, grupos de destinos o ambos (un sistema con pocos destinos los pasa sueltos). */
  readonly destinations: readonly SystemEntry[];
  readonly primaryAction?: SystemPrimaryAction | undefined;
  /** `expanded`: menú de 256 dp con FAB extendido (D-994, enmienda de D-036); `collapsed`: riel de 96 dp con FAB de icono. */
  readonly variant: 'expanded' | 'collapsed';
  /** Se llama al elegir un destino o la acción (p. ej. para cerrar el cajón de `compact`). */
  readonly onNavigate?: () => void;
  /**
   * «Ir al portal» como destino: en el cajón de `compact`, donde la cabecera no lleva el conmutador de sistemas
   * (ADR-0245 D4.1, anexo A1 §4). Desde `medium` el conmutador está en la cabecera. Respeta la salida protegida.
   */
  readonly withPortal?: boolean;
}

interface CollapsedItemProps {
  readonly item: CollapsedGroup;
  readonly pathname: string;
  readonly activePath: string | null;
  readonly onNavigate: (() => void) | undefined;
}

/**
 * El destino que representa a uno o varios grupos en el riel contraído. Activo (indicador y `aria-current`) en su propia
 * pantalla, `page`, y en la de cualquiera de sus hijos, `true`: la sección actual, no la página.
 */
function CollapsedGroupItem({ item, pathname, activePath, onNavigate }: CollapsedItemProps) {
  const { destination } = item;
  const own = activePath === null && isDestinationActive(destination, pathname);
  const active = own || (activePath !== null && item.childPaths.includes(activePath));
  const current = own ? ('page' as const) : active ? ('true' as const) : undefined;
  const guarded = useGuardedNavigation(onNavigate);
  return (
    <li>
      {withTooltip(
        false,
        destination.label,
        <Link
          to={destination.path}
          {...(current === undefined ? {} : { 'aria-current': current })}
          onClick={guarded(destination.path)}
          aria-label={destination.label}
          className={destinationStyles(false, active)}
        >
          <DestinationContent expanded={false} active={active} icon={destination.icon} label={destination.label} />
        </Link>,
      )}
    </li>
  );
}

/**
 * Navegación local de un sistema (ADR-0245 D4.1): el FAB de la acción principal, si la hay, y los destinos. El
 * destino activo lleva indicador `primary-container` y `aria-current="page"`; no se comunica solo con color.
 */
export function SystemNavigation({ systemName, destinations, primaryAction, variant, onNavigate, withPortal = false }: SystemNavigationProps) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { request } = useLeaveGuard();
  const [isCollapsed, toggleGroup] = useCollapsedGroups(systemName);
  const isExpanded = variant === 'expanded';
  const activePath = activeDestinationPath(destinations, pathname);
  const nav = useActiveInView(activePath);
  const entries = railEntries(destinations, isExpanded);

  return (
    <nav ref={nav} aria-label={FRAME_TEXTS.navigation(systemName)} className={joinClasses('flex flex-col gap-3', isExpanded ? 'p-2' : 'items-center py-3')}>
      {primaryAction !== undefined && <PrimaryActionLink action={primaryAction} expanded={isExpanded} onNavigate={onNavigate} />}
      <ul className={joinClasses('flex flex-col gap-1', !isExpanded && 'items-center')}>
        {entries.map((item, index) => {
          if (item.kind === 'collapsed') return <CollapsedGroupItem key={item.destination.path} item={item} pathname={pathname} activePath={activePath} onNavigate={onNavigate} />;
          const { entry } = item;
          return isNavGroup(entry) ? (
            <GroupItem
              key={entry.id}
              group={entry}
              expanded={isExpanded}
              activePath={activePath}
              first={index === 0}
              collapsed={isCollapsed(entry)}
              onToggle={() => toggleGroup(entry)}
              onNavigate={onNavigate}
            />
          ) : (
            <DestinationItem key={entry.path} destination={entry} expanded={isExpanded} activePath={activePath} onNavigate={onNavigate} />
          );
        })}
        {withPortal && (
          <li>
            {withTooltip(
              isExpanded,
              FRAME_TEXTS.portal,
              <Link
                to="/"
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate?.();
                  request(() => void navigate('/'));
                }}
                {...(isExpanded ? {} : { 'aria-label': FRAME_TEXTS.portal })}
                className={destinationStyles(isExpanded, false)}
              >
                <DestinationContent expanded={isExpanded} active={false} icon="apps" label={FRAME_TEXTS.portal} />
              </Link>,
            )}
          </li>
        )}
      </ul>
    </nav>
  );
}
