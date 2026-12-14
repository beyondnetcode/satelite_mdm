import { isNavGroup } from '@suite/contracts';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { useLeaveGuard } from '../LeaveGuardContext.tsx';
import type { SystemDestination, SystemEntry, SystemGroup } from './navigation-types.ts';

/* Estado de la navegación local (`SystemNavigation.tsx`): salida protegida, grupos plegados y entradas del riel. */

/**
 * PROTOTIPO (pedido del SM, 2026-11-12): elegir un destino del riel respeta la salida protegida, como el logo e «Ir al
 * portal»: con cambios sin guardar pregunta «¿Salir sin guardar?» antes de navegar. Un clic con modificador (abrir en otra
 * pestaña) sigue siendo del navegador.
 */
export function useGuardedNavigation(onNavigate: (() => void) | undefined): (path: string) => (event: MouseEvent<HTMLAnchorElement>) => void {
  const navigate = useNavigate();
  const { request } = useLeaveGuard();
  return (path) => (event) => {
    onNavigate?.();
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    request(() => void navigate(path));
  };
}

/** Clave del navegador con los grupos que el usuario plegó, por sistema: `suite.nav.groups.mdm`. */
const groupsStorageKey = (systemName: string): string => `suite.nav.groups.${systemName.toLowerCase()}`;

/** Los grupos que arrancan plegados (`defaultCollapsed`) y la persona abrió: otra clave, para no cambiar la de siempre. */
const openedStorageKey = (systemName: string): string => `${groupsStorageKey(systemName)}.abiertos`;

function readIds(key: string): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(globalThis.localStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function writeIds(key: string, ids: ReadonlySet<string>): void {
  try {
    globalThis.localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    // Sin almacenamiento el estado vive solo en esta pantalla.
  }
}

function toggled(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(ids);
  if (!next.delete(id)) next.add(id);
  return next;
}

/**
 * Los grupos plegados se recuerdan por sistema; sin almacenamiento, arrancan abiertos salvo los `defaultCollapsed`, que
 * arrancan plegados hasta que la persona los abre.
 */
export function useCollapsedGroups(systemName: string): readonly [(group: SystemGroup) => boolean, (group: SystemGroup) => void] {
  const key = groupsStorageKey(systemName);
  const openedKey = openedStorageKey(systemName);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => readIds(key));
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => readIds(openedKey));
  const isCollapsed = (group: SystemGroup): boolean => (group.defaultCollapsed === true ? !opened.has(group.id) : collapsed.has(group.id));
  const toggle = (group: SystemGroup): void => {
    if (group.defaultCollapsed === true) {
      const next = toggled(opened, group.id);
      setOpened(next);
      writeIds(openedKey, next);
      return;
    }
    const next = toggled(collapsed, group.id);
    setCollapsed(next);
    writeIds(key, next);
  };
  return [isCollapsed, toggle];
}

/**
 * Lo que pinta el riel contraído en lugar de un grupo con `collapsedAs`: un solo destino, activo si lo está él o cualquiera
 * de los hijos de los grupos que representa (dos grupos seguidos con el mismo destino se pintan una vez).
 */
export interface CollapsedGroup {
  readonly kind: 'collapsed';
  readonly destination: SystemDestination;
  readonly childPaths: readonly string[];
}

type RailEntry = { readonly kind: 'entry'; readonly entry: SystemEntry } | CollapsedGroup;

/** Las entradas del riel: en el contraído, cada grupo con `collapsedAs` es un destino; los grupos vacíos no se pintan. */
export function railEntries(destinations: readonly SystemEntry[], expanded: boolean): RailEntry[] {
  const entries: RailEntry[] = [];
  for (const entry of destinations) {
    if (isNavGroup(entry) && entry.items.length === 0) continue;
    if (expanded || !isNavGroup(entry) || entry.collapsedAs === undefined) {
      entries.push({ kind: 'entry', entry });
      continue;
    }
    const previous = entries.at(-1);
    const paths = entry.items.map((item) => item.path);
    if (previous?.kind === 'collapsed' && previous.destination.path === entry.collapsedAs.path) {
      entries[entries.length - 1] = { ...previous, childPaths: [...previous.childPaths, ...paths] };
    } else {
      entries.push({ kind: 'collapsed', destination: entry.collapsedAs, childPaths: paths });
    }
  }
  return entries;
}

/** Lleva el destino activo a la vista del riel, que tiene desplazamiento propio (sin animación: no distrae). */
export function useActiveInView(activePath: string | null) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const current = nav.current?.querySelector<HTMLElement>('[aria-current]');
    // `scrollIntoView` no existe en todos los entornos (jsdom): sin él no hay nada que llevar a la vista.
    if (typeof current?.scrollIntoView === 'function') current.scrollIntoView({ block: 'nearest' });
  }, [activePath]);
  return nav;
}
