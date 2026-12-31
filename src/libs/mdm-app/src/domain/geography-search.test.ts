import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TYPE,
  EMPTY_GEOGRAPHY_SEARCH,
  PLACES_PER_PAGE,
  changeGeographySearch,
  geographySearchToParams,
  hasGeographyFilters,
  hasPlaceMinimumFilter,
  parseGeographySearch,
  placeQueryOf,
  type GeographySearch,
} from './geography-search.ts';

const parse = (query: string) => parseGeographySearch(new URLSearchParams(query));

describe('búsqueda de Geografía: dirección → búsqueda', () => {
  it('una dirección vacía es la búsqueda por omisión: divisiones administrativas, sin filtros', () => {
    expect(parse('')).toEqual(EMPTY_GEOGRAPHY_SEARCH);
    expect(DEFAULT_TYPE).toBe('AdministrativeDivision');
  });

  it('lee texto, código, país en mayúsculas, nivel, lugar superior, estado y tipo', () => {
    expect(parse('q=Lima&code=150101&country=pe&level=3&parent=abc&status=historical&type=locality')).toEqual({
      name: 'Lima',
      code: '150101',
      countryCode: 'PE',
      level: 3,
      parentId: 'abc',
      status: 'Historical',
      type: 'Locality',
    });
    expect(parse('type=all').type).toBe('all');
  });

  it('ignora lo que no vale: nombre de un carácter, nivel sin país o fuera de rango, estado y tipo desconocidos', () => {
    expect(parse('q=L').name).toBeNull();
    expect(parse('level=2').level).toBeNull();
    expect(parse('country=PE&level=0').level).toBeNull();
    expect(parse('country=PE&level=10').level).toBeNull();
    expect(parse('country=PE&level=x').level).toBeNull();
    expect(parse('status=borrado').status).toBeNull();
    expect(parse('type=pais').type).toBe(DEFAULT_TYPE);
  });
});

describe('búsqueda de Geografía: búsqueda → dirección', () => {
  const full: GeographySearch = { name: 'Lima', code: '150101', countryCode: 'PE', level: 3, parentId: 'abc', status: 'Inactive', type: 'all' };

  it('va y vuelve sin perder nada', () => {
    expect(parseGeographySearch(geographySearchToParams(full))).toEqual(full);
  });

  it('solo escribe lo que se aparta del valor por omisión', () => {
    expect(geographySearchToParams(EMPTY_GEOGRAPHY_SEARCH).toString()).toBe('');
    expect(geographySearchToParams({ ...EMPTY_GEOGRAPHY_SEARCH, countryCode: 'PE' }).toString()).toBe('country=PE');
    expect(geographySearchToParams({ ...EMPTY_GEOGRAPHY_SEARCH, level: 3 }).toString()).toBe('');
  });
});

describe('búsqueda de Geografía: cambios', () => {
  const peru: GeographySearch = { ...EMPTY_GEOGRAPHY_SEARCH, countryCode: 'PE', level: 2, parentId: 'lima', name: 'Mira' };

  it('cambiar o quitar el país suelta el nivel y el lugar superior, que son de ese país, y deja el resto', () => {
    expect(changeGeographySearch(peru, { countryCode: 'CL' })).toMatchObject({ countryCode: 'CL', level: null, parentId: null, name: 'Mira' });
    expect(changeGeographySearch(peru, { countryCode: null })).toMatchObject({ countryCode: null, level: null, parentId: null });
  });

  it('el mismo cambio puede traer país y lugar superior (el enlace de la ficha de un lugar)', () => {
    expect(changeGeographySearch(EMPTY_GEOGRAPHY_SEARCH, { countryCode: 'PE', parentId: 'lima' })).toMatchObject({ countryCode: 'PE', parentId: 'lima' });
  });

  it('elegir el mismo país no suelta nada', () => {
    expect(changeGeographySearch(peru, { countryCode: 'PE' })).toEqual(peru);
  });

  it('hay filtros cuando algo se aparta de lo que se muestra al abrir; el tipo por omisión no cuenta', () => {
    expect(hasGeographyFilters(EMPTY_GEOGRAPHY_SEARCH)).toBe(false);
    expect(hasGeographyFilters({ ...EMPTY_GEOGRAPHY_SEARCH, type: 'Locality' })).toBe(true);
    expect(hasGeographyFilters({ ...EMPTY_GEOGRAPHY_SEARCH, status: 'Active' })).toBe(true);
    expect(hasGeographyFilters({ ...EMPTY_GEOGRAPHY_SEARCH, name: 'Lima' })).toBe(true);
  });
});

describe('búsqueda de Geografía: filtro mínimo (ADR-0283 D2)', () => {
  it('nombre, código, país o lugar superior bastan para consultar', () => {
    expect(hasPlaceMinimumFilter({ ...EMPTY_GEOGRAPHY_SEARCH, name: 'Lima' })).toBe(true);
    expect(hasPlaceMinimumFilter({ ...EMPTY_GEOGRAPHY_SEARCH, code: '150101' })).toBe(true);
    expect(hasPlaceMinimumFilter({ ...EMPTY_GEOGRAPHY_SEARCH, countryCode: 'PE' })).toBe(true);
    expect(hasPlaceMinimumFilter({ ...EMPTY_GEOGRAPHY_SEARCH, parentId: 'e1000000-0000-4000-8000-000000000001' })).toBe(true);
  });

  it('el estado y el tipo SOLOS no bastan: la API respondería 422 validation.filter_required', () => {
    expect(hasPlaceMinimumFilter(EMPTY_GEOGRAPHY_SEARCH)).toBe(false);
    expect(hasPlaceMinimumFilter({ ...EMPTY_GEOGRAPHY_SEARCH, status: 'Active' })).toBe(false);
    expect(hasPlaceMinimumFilter({ ...EMPTY_GEOGRAPHY_SEARCH, type: 'Locality' })).toBe(false);
    // …pero sí cuentan para «Limpiar filtros».
    expect(hasGeographyFilters({ ...EMPTY_GEOGRAPHY_SEARCH, status: 'Active' })).toBe(true);
  });
});

describe('búsqueda de Geografía: consulta PL-01', () => {
  it('pide divisiones de 25 en 25 por omisión', () => {
    expect(placeQueryOf(EMPTY_GEOGRAPHY_SEARCH)).toMatchObject({ type: 'AdministrativeDivision', limit: PLACES_PER_PAGE, statuses: null, name: null });
  });

  it('«todos los tipos» no filtra por tipo, y un lugar superior tampoco: se ven todos sus dependientes', () => {
    expect(placeQueryOf({ ...EMPTY_GEOGRAPHY_SEARCH, type: 'all' }).type).toBeNull();
    expect(placeQueryOf({ ...EMPTY_GEOGRAPHY_SEARCH, type: 'Locality' }).type).toBe('Locality');
    expect(placeQueryOf({ ...EMPTY_GEOGRAPHY_SEARCH, type: 'Locality', parentId: 'lima' }).type).toBeNull();
  });

  it('lleva el país, el nivel, el estado y el código tal como están', () => {
    expect(placeQueryOf({ ...EMPTY_GEOGRAPHY_SEARCH, countryCode: 'PE', level: 3, status: 'Historical', code: '150101' })).toMatchObject({
      countryCode: 'PE',
      level: 3,
      statuses: ['Historical'],
      code: '150101',
    });
  });
});
