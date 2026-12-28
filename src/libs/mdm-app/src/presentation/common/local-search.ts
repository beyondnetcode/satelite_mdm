import { localized, matchesSearchText, type IconName, type ListSearchMatches, type SearchSuggestion } from '@suite/ui';

/** Coincidencias que ofrece la barra de un catálogo que se carga entero: pocas, para que la vista quepa sin desplazarse. */
const LOCAL_MATCHES = 5;

/** Lo que la barra muestra de un elemento del catálogo: su código y su nombre. */
export interface LocalSearchItem {
  readonly code: string;
  readonly name: string;
  /** Otros textos por los que también se encuentra (descripción, país…). */
  readonly extra?: ReadonlyArray<string | null | undefined>;
}

/** ¿El elemento coincide con el texto aplicado, por código, nombre o lo demás, sin distinguir tildes ni mayúsculas? */
export function matchesLocalSearch(text: string, item: LocalSearchItem): boolean {
  return matchesSearchText(text, item.code, item.name, ...(item.extra ?? []));
}

/**
 * Coincidencias de la `ListSearchBar` en un catálogo pequeño (D-090: se carga entero y se filtra en local, sin consultar
 * al servidor): los primeros elementos que coinciden; elegir uno filtra la lista por su código.
 */
export function localSearchMatches(text: string, items: readonly LocalSearchItem[], onPick: (code: string) => void, icon: IconName = 'list_alt'): ListSearchMatches {
  const found = items
    .filter((item) => matchesLocalSearch(text, item))
    .slice(0, LOCAL_MATCHES)
    .map((item): SearchSuggestion => ({ id: item.code, label: item.code, supportText: item.name, icon, barText: item.code, onSelect: () => onPick(item.code) }));
  return { items: found };
}

/**
 * Textos de la barra de los catálogos pequeños (UX-MDM-005 RC-01) y de su vacío tras filtrar con texto, distinto del vacío del
 * catálogo (ADR-0283: «sin resultados» no es «sin buscar»). Se leen al pintar (G-703).
 */
export const LOCAL_SEARCH_TEXTS = localized({
  es: {
    label: 'Buscar por código o nombre',
    none: (text: string): string => `Nada coincide con «${text}».`,
    noneHint: 'Revisa lo escrito o bórralo con la X de la barra para ver todo el catálogo.',
  },
  en: {
    label: 'Search by code or name',
    none: (text: string): string => `Nothing matches “${text}”.`,
    noneHint: 'Check what you typed or clear it with the X in the bar to see the whole catalog.',
  },
});
