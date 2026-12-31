import { PLACE_STATUSES, normalizePlaceName, type CountrySummary, type PlaceCursorQuery, type PlaceStatus, type PlaceType } from '@mdm/contracts';
import type { ChoiceOption, ListSearchMatches, SearchSuggestion } from '@suite/ui';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { changeGeographySearch, geographySearchToParams, hasGeographyFilters, hasPlaceMinimumFilter, parseGeographySearch, placeQueryOf, type GeographySearch } from '../../../domain/geography-search.ts';
import { sortCountries } from '../../common/CountrySelect.tsx';
import { optionText, type FilterOptionField, type FilterOptionValues } from '../../common/FilterOptionsDialog.tsx';
import { GEOGRAPHY_LIST_TEXTS as T, PLACE_STATUS_TEXTS, PLACE_TYPE_TEXTS } from './texts.ts';

/*
 * Estado y datos de P-GEO-01 «Geografía»: los filtros viven en la dirección y de ellos salen los países, la escalera del país y los
 * lugares por cursor; también las sugerencias de la barra y las «Opciones de búsqueda». Sin presentación (G-1867).
 */

/** Países que la barra sugiere junto a las búsquedas por nombre y por código. */
const COUNTRY_SUGGESTIONS = 5;

/** Sin tildes ni mayúsculas, para buscar «peru» y encontrar «Perú». */
function fold(value: string): string {
  return normalizePlaceName(value);
}

/** Países que coinciden con el texto por nombre, nombre en inglés o código ISO. */
export function matchingCountries(countries: readonly CountrySummary[], text: string): readonly CountrySummary[] {
  const needle = fold(text.trim());
  if (needle.length === 0) return countries;
  return countries.filter((country) => fold(`${country.officialName} ${country.englishName ?? ''} ${country.alpha2} ${country.alpha3}`).includes(needle));
}

/** Niveles del país elegido (nombre local: «Departamento»), si ya declaró su escalera. */
function useCountryLevels(countryCode: string | null) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  return useQuery({
    queryKey: ['mdm', role, 'geo', 'territorial-schema', countryCode],
    queryFn: ({ signal }) => gateway.getTerritorialSchema(countryCode ?? '', { signal }),
    enabled: countryCode !== null,
    // `404` es «sin escalera declarada»: no se reintenta.
    retry: false,
    staleTime: 5 * 60_000,
  });
}

// Funciones y no constantes: los nombres se leen al pintar, en el idioma actual.
export const typeOptions = (): readonly ChoiceOption[] => [
  { id: 'AdministrativeDivision', name: PLACE_TYPE_TEXTS.AdministrativeDivision },
  { id: 'Locality', name: PLACE_TYPE_TEXTS.Locality },
];

export const statusOptions = (): readonly ChoiceOption[] => [
  { id: 'Active', name: PLACE_STATUS_TEXTS.active },
  { id: 'Inactive', name: PLACE_STATUS_TEXTS.inactive },
  { id: 'Historical', name: PLACE_STATUS_TEXTS.historical },
];

/** La búsqueda por nombre pide al menos dos caracteres (ADR-0261, PL-01). */
export const MIN_NAME = 2;

/** Un código oficial: sin espacios, con algún dígito (ubigeo `150122`, ISO `PE`… se escriben como código). */
const CODE_LIKE = /^(?=.*\d)[0-9A-Za-z-]{2,35}$/;

type GeoTextQuery = Pick<PlaceCursorQuery, 'name' | 'code'>;

interface SuggestionContext {
  readonly apply: (changes: GeoTextQuery) => void;
  readonly pickCountry: (alpha2: string) => void;
  readonly countries: readonly CountrySummary[];
  readonly tenantCountry: string;
}

/**
 * Coincidencias de la barra de Geografía (patrón de D-050 y D-051): además de buscar lo escrito como nombre, buscarlo
 * como código oficial y, tras un divisor, hasta cinco países que coinciden (elegir uno lo fija como filtro y vacía la
 * barra). Si lo escrito parece un código, esa búsqueda va primero y resaltada; si no, Intro busca por nombre.
 */
export function geographyMatches(text: string, { apply, pickCountry, countries, tenantCountry }: SuggestionContext): ListSearchMatches {
  const byCode: SearchSuggestion = { id: 'codigo', label: T.searchCode(text.toUpperCase()), icon: 'tag', barText: '', onSelect: () => apply({ name: null, code: text }) };
  const byCountry = sortCountries(matchingCountries(countries, text), tenantCountry)
    .slice(0, COUNTRY_SUGGESTIONS)
    .map(
      (country): SearchSuggestion => ({
        id: `pais-${country.alpha2}`,
        label: `${country.officialName} (${country.alpha2})`,
        icon: 'public',
        barText: '',
        supportText: T.countrySupport(country.alpha3, country.levelCount),
        onSelect: () => pickCountry(country.alpha2),
      }),
    );
  return { items: [byCode, ...byCountry], preferFirst: CODE_LIKE.test(text) };
}

/**
 * Los filtros de la pantalla viven todos en la dirección (`?q=`, `?codigo=`, `?pais=`, `?nivel=`, `?padre=`, `?estado=`,
 * `?tipo=`): «Atrás» devuelve la búsqueda y se puede enlazar desde otras fichas. El tipo por omisión son las divisiones
 * administrativas y no se escribe; «Todos los tipos» es `?tipo=todos` (ver `domain/geography-search.ts`).
 */
export function useGeographyFilters(beforeClear: () => void) {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = parseGeographySearch(searchParams);
  // Un solo cambio por gesto: `setSearchParams` no encola, así que dos llamadas seguidas se pisarían.
  const change = (changes: Partial<GeographySearch>): void => setSearchParams(geographySearchToParams(changeGeographySearch(search, changes)));
  return {
    search,
    /** Lo aplicado en «Opciones de búsqueda», de una vez. */
    applyOptions: (changes: Partial<GeographySearch>): void => change(changes),
    query: placeQueryOf(search),
    countryCode: search.countryCode,
    level: search.level,
    parentId: search.parentId,
    canClear: hasGeographyFilters(search),
    canSearch: hasPlaceMinimumFilter(search),
    applyText: (changes: Partial<GeoTextQuery>): void => change({ ...(changes.name === undefined ? {} : { name: changes.name }), ...(changes.code === undefined ? {} : { code: changes.code }) }),
    chooseCountry: (nextCountry: string | null): void => change({ countryCode: nextCountry }),
    // Elegir un país desde la barra vacía lo escrito: nombre y código ya cumplieron su papel.
    pickCountry: (alpha2: string): void => change({ countryCode: alpha2, name: null, code: null }),
    chooseLevel: (nextLevel: number | null): void => change({ level: nextLevel }),
    chooseStatus: (status: PlaceStatus | null): void => change({ status }),
    chooseType: (type: PlaceType | null): void => change({ type: type === null ? 'all' : type === 'Locality' ? 'Locality' : 'AdministrativeDivision' }),
    clearParent: (): void => change({ parentId: null }),
    clearAll: (): void => {
      beforeClear();
      setSearchParams(new URLSearchParams());
    },
  };
}

/** Lo que la pantalla lee con los filtros vigentes: los países, la escalera del país elegido y los lugares por cursor. */
export function useGeographyData({ query, countryCode, canSearch }: Pick<ReturnType<typeof useGeographyFilters>, 'query' | 'countryCode' | 'canSearch'>) {
  // El estado y el tipo solos no son un filtro que la API acepte (ADR-0283 D2): sin nombre, código, país o lugar superior no se consulta.
  const idle = !canSearch;
  const gateway = useMdmGateway();
  const session = useMdmSession();
  const countries = useQuery({
    queryKey: ['mdm', session.role, 'geo', 'countries'],
    queryFn: ({ signal }) => gateway.listCountries({ search: null, status: null }, { signal }),
  });
  const schema = useCountryLevels(countryCode);
  // Regla de listados vacíos (propuesta de ADR, G-165): sin filtros no se consulta; la lista invita a filtrar.
  const places = useInfiniteQuery({
    enabled: !idle,
    queryKey: ['mdm', session.role, 'geo', 'places', 'cursor', query],
    queryFn: ({ pageParam, signal }) => gateway.searchPlacesByCursor({ ...query, cursor: pageParam }, { signal }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => (last.hasMore ? last.nextCursor : undefined),
  });
  return {
    idle,
    countries,
    countryList: countries.data?.items ?? [],
    levels: schema.data?.levels ?? [],
    places,
  };
}

/** Campos de «Opciones de búsqueda»: el nivel solo con el país aplicado y su escalera declarada. */
export function optionFields(countries: readonly CountrySummary[], tenantCountry: string, countryCode: string | null, levels: ReadonlyArray<{ readonly order: number; readonly localLabel: string }>): readonly FilterOptionField[] {
  const countryOptions: ChoiceOption[] = sortCountries(countries, tenantCountry).map((country) => ({ id: country.alpha2, name: country.officialName }));
  if (countryCode !== null && !countryOptions.some((option) => option.id === countryCode)) countryOptions.push({ id: countryCode, name: countryCode });
  const fields: FilterOptionField[] = [
    { kind: 'text', id: 'code', label: T.codeField, help: T.codeFieldHelp, maxLength: 20 },
    { kind: 'select', id: 'country', label: T.countryFilter, options: countryOptions, emptyText: T.countryAny },
  ];
  if (countryCode !== null && levels.length > 0) {
    fields.push({ kind: 'select', id: 'level', label: T.levelFilter, options: levels.map((item) => ({ id: String(item.order), name: item.localLabel })), emptyText: T.levelAll, help: T.levelFieldHelp });
  }
  fields.push({ kind: 'select', id: 'type', label: T.typeFilter, options: typeOptions(), emptyText: T.typeAll }, { kind: 'select', id: 'status', label: T.statusFilter, options: statusOptions(), emptyText: T.statusAny });
  return fields;
}

/** Búsqueda aplicada → borrador. «Todos los tipos» es el valor vacío. */
export function optionValuesOf(search: GeographySearch): FilterOptionValues {
  return {
    text: search.name ?? '',
    code: search.code ?? '',
    country: search.countryCode ?? '',
    level: search.level === null ? '' : String(search.level),
    type: search.type === 'all' ? '' : search.type,
    status: search.status ?? '',
  };
}

/** Borrador → cambio de la búsqueda; el nivel es del país aplicado y se suelta si el país cambia. */
export function searchChangeOf(values: FilterOptionValues, current: GeographySearch): Partial<GeographySearch> {
  const name = optionText(values, 'text');
  const code = optionText(values, 'code').trim();
  const country = optionText(values, 'country');
  const countryCode = country === '' ? null : country;
  const level = Number.parseInt(optionText(values, 'level'), 10);
  const type = optionText(values, 'type');
  return {
    name: name === '' ? null : name,
    code: code === '' ? null : code,
    countryCode,
    level: countryCode !== null && countryCode === current.countryCode && !Number.isNaN(level) ? level : null,
    type: type === 'AdministrativeDivision' || type === 'Locality' ? type : 'all',
    status: PLACE_STATUSES.find((candidate) => candidate === optionText(values, 'status')) ?? null,
  };
}
