/**
 * Navegación local de un sistema bajo la cabecera común de la suite (ADR-0245 D4.1): cada sistema aporta sus
 * destinos de primer nivel y, si la tiene, su acción principal; el marco común (`SystemFrame` de `@suite/header`)
 * los pinta en el riel o en el cajón según la clase de tamaño de ventana. El contrato no conoce la librería de
 * componentes: el nombre del icono es un parámetro de tipo que el marco fija con los iconos de `@suite/ui`.
 */
export interface NavDestination<TIcon extends string = string> {
  /** Dirección del destino, absoluta y en inglés (p. ej. `/mdm/business-partners`). */
  readonly path: string;
  readonly label: string;
  readonly icon: TIcon;
  /**
   * Otras raíces de dirección en las que el destino también es el activo. Las subrutas de `path` ya cuentan:
   * `/mdm/business-partners` está activo en `/mdm/business-partners/new` sin declararlo.
   */
  readonly matchPrefixes?: readonly string[];
}

/*
 * Los grupos (`NavGroup` con `collapsedAs` y `defaultCollapsed`) y el icono opcional de `NavGroupItem` son de la 2.1.0 del
 * contrato (`SUITE_CONTRACT_VERSION`): un remote que los use no se monta sobre un anfitrión 2.0.0, que no sabría pintarlos.
 */

/**
 * Un destino dentro de un grupo: el icono es opcional. Sin él, el riel expandido lo pinta con sangría (el encabezado del
 * grupo da el contexto); solo vale en un grupo con `collapsedAs`, porque el riel contraído es de solo icono.
 */
export interface NavGroupItem<TIcon extends string = string> extends Omit<NavDestination<TIcon>, 'icon'> {
  readonly icon?: TIcon;
}

/**
 * Grupo de destinos con encabezado (ADR-0245 D4.1 deja la navegación local al sistema): «Ubicaciones» con
 * «Geografía» y «Puertos». Un sistema con pocos destinos no lo necesita: la lista plana sigue siendo válida.
 */
export interface NavGroup<TIcon extends string = string> {
  /** Identificador estable del grupo: guarda su estado plegado en el navegador. */
  readonly id: string;
  readonly label: string;
  readonly items: ReadonlyArray<NavGroupItem<TIcon>>;
  /**
   * En el riel CONTRAÍDO (solo icono, M3: de 3 a 7 destinos) el grupo se pinta como este único destino, activo si lo está
   * cualquiera de sus hijos; dos grupos seguidos con el mismo `collapsedAs.path` se pintan una sola vez. Sin él, el riel
   * contraído pinta todos los hijos. En el riel expandido y en el modal no cambia nada.
   */
  readonly collapsedAs?: NavDestination<TIcon>;
  /**
   * El grupo arranca plegado en el riel expandido mientras la persona no lo abra (lo recuerda el navegador). El que
   * contiene la pantalla activa siempre se ve abierto.
   */
  readonly defaultCollapsed?: boolean;
}

/** Entrada de la navegación local: un destino suelto o un grupo de destinos. */
export type NavEntry<TIcon extends string = string> = NavDestination<TIcon> | NavGroup<TIcon>;

export function isNavGroup<TIcon extends string>(entry: NavEntry<TIcon>): entry is NavGroup<TIcon> {
  return 'items' in entry;
}

/** Los destinos de una navegación, con los de cada grupo en su orden. */
export function flattenEntries<TIcon extends string>(entries: ReadonlyArray<NavEntry<TIcon>>): ReadonlyArray<NavGroupItem<TIcon>> {
  return entries.flatMap((entry) => (isNavGroup(entry) ? entry.items : [entry]));
}

/** Acción principal del sistema (FAB de M3): arriba del riel desde `medium` y flotante en `compact` (R-18). */
export interface PrimaryAction<TIcon extends string = string> {
  readonly path: string;
  readonly label: string;
  readonly icon: TIcon;
}

/** ¿`pathname` es `prefix` o una de sus subrutas? Compara por segmentos: `/mdm/org` no cubre `/mdm/business-partners`. */
function underPrefix(pathname: string, prefix: string): boolean {
  const root = prefix.length > 1 && prefix.endsWith('/') ? prefix.slice(0, -1) : prefix;
  return pathname === root || pathname.startsWith(root === '/' ? '/' : `${root}/`);
}

/** El destino está activo en `pathname` si es su dirección, una subruta de ella o de alguno de sus `matchPrefixes`. */
export function isDestinationActive(destination: Pick<NavDestination, 'path' | 'matchPrefixes'>, pathname: string): boolean {
  return [destination.path, ...(destination.matchPrefixes ?? [])].some((prefix) => underPrefix(pathname, prefix));
}

/** Longitud de la raíz más larga del destino que contiene `pathname`, o -1 si ninguna lo contiene. */
function matchLength(destination: Pick<NavDestination, 'path' | 'matchPrefixes'>, pathname: string): number {
  return Math.max(-1, ...[destination.path, ...(destination.matchPrefixes ?? [])].filter((prefix) => underPrefix(pathname, prefix)).map((prefix) => prefix.length));
}

/**
 * Dirección del destino activo: el que contiene `pathname` con la raíz MÁS ESPECÍFICA (la más larga). Así un destino
 * que vive bajo otro (`/mdm/geography/sources` bajo `/mdm/geography`) es el único activo en su pantalla y el riel no
 * lleva dos `aria-current="page"`; sin anidamiento, coincide con `isDestinationActive`. A igual raíz gana el primero.
 */
export function activeDestinationPath(entries: readonly NavEntry[], pathname: string): string | null {
  let best: { readonly path: string; readonly length: number } | null = null;
  for (const destination of flattenEntries(entries)) {
    const length = matchLength(destination, pathname);
    if (length >= 0 && (best === null || length > best.length)) best = { path: destination.path, length };
  }
  return best?.path ?? null;
}

/**
 * ¿`pathname` es exactamente la dirección de un destino, suelto o de un grupo, o la del destino que representa a un grupo
 * en el riel contraído (`collapsedAs`)? Es una pantalla de primer nivel.
 */
export function isDestinationRoot(entries: readonly NavEntry[], pathname: string): boolean {
  const normalized = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  const collapsed = entries.flatMap((entry) => (isNavGroup(entry) && entry.collapsedAs !== undefined ? [entry.collapsedAs.path] : []));
  return flattenEntries(entries).some((destination) => destination.path === normalized) || collapsed.includes(normalized);
}
