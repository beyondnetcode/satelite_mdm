import { useState } from 'react';
import { Button } from '../Button.tsx';
import { useRecentSearches } from '../recent-searches.ts';
import { SearchBar, type SearchOptionsTrigger, type SearchOutcome, type SearchSuggestion, type SearchSuggestions } from '../SearchBar.tsx';
import { localized } from '../i18n.tsx';

/** Lo que la pantalla encuentra para lo escrito: coincidencias que abren una ficha o aplican un filtro. */
export interface ListSearchMatches {
  /** `undefined` mientras no han llegado (la consulta tarda o aún no se lanzó). */
  readonly items: readonly SearchSuggestion[] | undefined;
  readonly loading?: boolean | undefined;
  /** La consulta de coincidencias falló: la búsqueda por texto sigue disponible. */
  readonly failed?: boolean | undefined;
  /** La primera coincidencia va delante de «Buscar «…»» y resaltada (p. ej. un identificador exacto). */
  readonly preferFirst?: boolean | undefined;
}

/** Textos de la search view; los de omisión sirven a cualquier lista de la suite. */
export const LIST_SEARCH_TEXTS = localized({
  es: {
    searchText: (text: string): string => `Buscar «${text}»`,
    recentTitle: 'Búsquedas recientes',
    noRecent: 'Aún no hay búsquedas recientes.',
    forgetRecent: 'Borrar recientes',
    loading: 'Buscando coincidencias…',
    failed: 'No pudimos traer coincidencias. Pulsa Intro para buscar el texto.',
  },
  en: {
    searchText: (text: string): string => `Search “${text}”`,
    recentTitle: 'Recent searches',
    noRecent: 'No recent searches yet.',
    forgetRecent: 'Clear recent',
    loading: 'Looking for matches…',
    failed: 'We could not fetch matches. Press Enter to search for the text.',
  },
});

interface Props {
  /** Nombre accesible de la barra y de la búsqueda («Buscar por código o nombre»). */
  readonly label: string;
  readonly placeholder?: string;
  /** Texto aplicado (el de la dirección o el del filtro local). */
  readonly value: string;
  /** Aplica el texto (`''` quita la búsqueda). Solo se llama con un texto que `validate` acepta. */
  readonly onSearch: (text: string) => void;
  /** Clave propia de la lista para sus búsquedas recientes (`mdm.recientes.puertos`). */
  readonly recentKey: string;
  /** Coincidencias de lo escrito (recortado, nunca vacío). Sin ella, solo «Buscar «…»» y las recientes. */
  readonly matches?: (text: string) => ListSearchMatches;
  /** Motivo por el que el texto no se puede buscar todavía («Escribe al menos 3 caracteres»), o `null`. */
  readonly validate?: (text: string) => string | null;
  /** Avisa de lo escrito (recortado), p. ej. para consultar coincidencias en el servidor. */
  readonly onType?: (text: string) => void;
  readonly maxLength?: number;
  readonly spellCheck?: boolean;
  /** Botón `tune` de búsqueda avanzada, si la lista lo tiene. */
  readonly options?: SearchOptionsTrigger;
  /** Texto de la sugerencia de búsqueda por texto, si la lista lo precisa («Buscar nombre «…»»). */
  readonly textLabel?: (text: string) => string;
}

/** Recientes como sugerencias: elegir una la vuelve a buscar. */
function recentItems(recents: readonly string[], run: (text: string) => void): SearchSuggestion[] {
  return recents.map((text) => ({ id: `reciente-${text}`, label: text, icon: 'history', barText: text, onSelect: () => run(text) }));
}

interface Note {
  readonly text?: string;
  readonly tone: 'default' | 'error';
}

function noteOf(found: ListSearchMatches | null, invalid: string | null, rejected: boolean): Note {
  if (invalid !== null) return { text: invalid, tone: rejected ? 'error' : 'default' };
  if (found?.failed === true) return { text: LIST_SEARCH_TEXTS.failed, tone: 'default' };
  if (found?.loading === true && (found.items?.length ?? 0) === 0) return { text: LIST_SEARCH_TEXTS.loading, tone: 'default' };
  return { tone: 'default' };
}

/**
 * Orden de las sugerencias con texto: «Buscar «…»» (si el texto vale) y, tras un divisor, las coincidencias; con
 * `preferFirst`, la primera coincidencia va delante y resaltada.
 */
function orderSuggestions(byText: readonly SearchSuggestion[], found: ListSearchMatches | null, text: string): { readonly items: SearchSuggestion[]; readonly preferred: boolean } {
  const [first, ...rest] = (found?.items ?? []).map((item) => ({ ...item, match: item.match ?? text }));
  if (found?.preferFirst === true && first !== undefined) {
    return { items: [first, ...byText, ...rest.map((item, index) => ({ ...item, separated: index === 0 }))], preferred: true };
  }
  const hits = first === undefined ? [] : [first, ...rest];
  return { items: [...byText, ...hits.map((item, index) => ({ ...item, separated: index === 0 && byText.length > 0 }))], preferred: false };
}

/**
 * La `SearchBar` de una lista de la suite, siempre con la misma interacción (UI-MDM-001 §3.2, UI-SIL-001 §4.6): barra de
 * 48 dp con search view —acoplada desde `medium` y a pantalla completa en `compact`—; sin texto ofrece las búsquedas
 * recientes de esa lista (con «Borrar recientes»); con texto, «Buscar «…»» y debajo las coincidencias que dé la
 * pantalla. Busca al pulsar Intro o al elegir, nunca al teclear (WCAG 3.2.2); un texto que `validate` rechaza no se
 * busca: la vista sigue abierta con el motivo como error.
 */
export function ListSearchBar({ label, placeholder, value, onSearch, recentKey, matches, validate, onType, maxLength = 200, spellCheck, options, textLabel = (text: string) => LIST_SEARCH_TEXTS.searchText(text) }: Props) {
  const recents = useRecentSearches(recentKey);
  const [rejected, setRejected] = useState<string | null>(null);

  function run(text: string): SearchOutcome | undefined {
    const reason = text === '' ? null : (validate?.(text) ?? null);
    if (reason !== null) {
      setRejected(text);
      return 'rejected';
    }
    setRejected(null);
    if (text !== '') recents.add(text);
    onSearch(text);
    return undefined;
  }

  function suggestRecent(): SearchSuggestions {
    const some = recents.items.length > 0;
    return {
      items: recentItems(recents.items, run),
      highlighted: null,
      title: LIST_SEARCH_TEXTS.recentTitle,
      note: some ? undefined : LIST_SEARCH_TEXTS.noRecent,
      action: some ? <Button onClick={recents.clear}>{LIST_SEARCH_TEXTS.forgetRecent}</Button> : undefined,
    };
  }

  function suggest(text: string): SearchSuggestions {
    if (text === '') return suggestRecent();
    const invalid = validate?.(text) ?? null;
    const found = matches?.(text) ?? null;
    const byText: SearchSuggestion[] = invalid === null ? [{ id: 'texto', label: textLabel(text), icon: 'search', barText: text, onSelect: () => run(text) }] : [];
    const { items, preferred } = orderSuggestions(byText, found, text);
    const note = noteOf(found, invalid, rejected === text);
    return { items, highlighted: preferred ? 0 : null, note: note.text, noteTone: note.tone, loading: found?.loading === true };
  }

  return (
    <SearchBar
      searchView
      height={48}
      label={label}
      {...(placeholder === undefined ? {} : { placeholder })}
      {...(spellCheck === undefined ? {} : { spellCheck })}
      {...(options === undefined ? {} : { options })}
      value={value}
      maxLength={maxLength}
      onSearch={run}
      onType={(text) => {
        if (text !== rejected) setRejected(null);
        onType?.(text);
      }}
      suggest={suggest}
    />
  );
}
