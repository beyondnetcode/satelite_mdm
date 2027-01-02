import { describe, expect, it } from 'vitest';
import { MDM_DESCRIPTOR } from './mdm-descriptor.ts';
import { IDENTIFIER_SCHEMES } from '@mdm/mock';
import {
  EMPTY_SEARCH,
  appliedOptionsCount,
  checkIdentifierDraft,
  identifierCandidates,
  hasFilters,
  nextSort,
  parseOrganizationSearch,
  toPartyQuery,
  toSearchParams,
} from './organization-search.ts';
import { can } from './permissions.ts';

describe('búsqueda de P-MDM-01 en la dirección', () => {
  it('ida y vuelta: lo que se escribe en la URL se lee igual', () => {
    const search = {
      ...EMPTY_SEARCH,
      text: 'acme',
      roleTypeCodes: ['CARRIER', 'CUSTOMER'],
      status: 'Suspended' as const,
      identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20601234565' },
      sort: { field: 'legalName' as const, order: 'desc' as const },
      page: 3,
      pageSize: 50 as const,
    };
    const params = toSearchParams(search);
    expect(params.toString()).toBe('q=acme&role=CARRIER&role=CUSTOMER&status=suspended&country=PE&scheme=PE-RUC&value=20601234565&sort=legal-name&dir=desc&page=3&page-size=50');
    expect(parseOrganizationSearch(params)).toEqual(search);
  });

  it('el país solo (0.13.0, G-764): va a la URL como pais y a la consulta; con un identificador exacto no coexiste', () => {
    const byCountry = { ...EMPTY_SEARCH, countryCode: 'PE' };
    const params = toSearchParams(byCountry);
    expect(params.toString()).toBe('country=PE');
    expect(parseOrganizationSearch(params)).toEqual(byCountry);
    expect(toPartyQuery(byCountry)).toMatchObject({ countryCode: 'PE', identifier: null });
    // Con los tres parámetros `pais` es parte del identificador y no un filtro aparte.
    const exact = parseOrganizationSearch(new URLSearchParams('country=PE&scheme=PE-RUC&value=20601234565'));
    expect(exact).toMatchObject({ identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20601234565' }, countryCode: null });
    // Entrada no confiable: un país que no son dos letras mayúsculas se descarta.
    expect(parseOrganizationSearch(new URLSearchParams('country=peru')).countryCode).toBeNull();
    expect(parseOrganizationSearch(new URLSearchParams('country=pe')).countryCode).toBeNull();
  });

  it('varios roles: sin repetidos, ordenados, sin códigos inválidos y hasta 10; la consulta los envía todos (O25)', () => {
    const many = Array.from({ length: 14 }, (_, index) => `ROL_${String(index).padStart(2, '0')}`);
    const params = new URLSearchParams([...many.toReversed().map((code) => ['role', code]), ['role', 'ROL_00'], ['role', 'a b']]);
    const search = parseOrganizationSearch(params);
    expect(search.roleTypeCodes).toEqual(many.slice(0, 10));
    expect(toSearchParams(search).getAll('role')).toEqual(many.slice(0, 10));
    expect(toPartyQuery(search)).toMatchObject({ roleTypeCode: null, roleTypeCodes: many.slice(0, 10) });
    expect(parseOrganizationSearch(new URLSearchParams('role=CARRIER,CUSTOMER')).roleTypeCodes).toEqual([]);
  });

  it('unidad de negocio (PROP-MDM-006 §9.3): va a la URL como business-unit, cuenta como filtro y la consulta envía businessUnitCodes', () => {
    const search = parseOrganizationSearch(new URLSearchParams('business-unit=TRANSPORT&business-unit=DEPOT&business-unit=DEPOT&business-unit=a b'));
    expect(search.businessUnitCodes).toEqual(['DEPOT', 'TRANSPORT']);
    expect(toSearchParams(search).getAll('business-unit')).toEqual(['DEPOT', 'TRANSPORT']);
    expect(hasFilters(search)).toBe(true);
    expect(appliedOptionsCount(search)).toBe(1);
    expect(toPartyQuery(search)).toMatchObject({ businessUnitCodes: ['DEPOT', 'TRANSPORT'] });
    expect(toPartyQuery(EMPTY_SEARCH)).not.toHaveProperty('businessUnitCodes');
  });

  it('los valores por defecto no ensucian la URL', () => {
    expect(toSearchParams(EMPTY_SEARCH).toString()).toBe('');
  });

  it('lo que llega por la URL es entrada no confiable: lo inválido vuelve al valor por defecto', () => {
    const search = parseOrganizationSearch(new URLSearchParams('role=<script>&status=borrada&page=-2&page-size=7&sort=x&country=peru&scheme=PE-RUC&value=1'));
    expect(search).toEqual(EMPTY_SEARCH);
  });

  it('a la consulta de P-01: sin texto es null y la paginación se puede forzar', () => {
    const query = toPartyQuery({ ...EMPTY_SEARCH, page: 4 }, { page: 1, pageSize: 60 });
    expect(query).toMatchObject({ search: null, status: null, identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 60 });
  });

  it('ordenar por la misma columna invierte el sentido; por otra, empieza ascendente', () => {
    expect(nextSort({ field: 'code', order: 'asc' }, 'code')).toEqual({ field: 'code', order: 'desc' });
    expect(nextSort({ field: 'code', order: 'desc' }, 'updatedAt')).toEqual({ field: 'updatedAt', order: 'asc' });
  });

  it('«Limpiar filtros» solo aparece con texto, rol, estado o identificador', () => {
    expect(hasFilters(EMPTY_SEARCH)).toBe(false);
    expect(hasFilters({ ...EMPTY_SEARCH, page: 2 })).toBe(false);
    expect(hasFilters({ ...EMPTY_SEARCH, roleTypeCodes: ['CARRIER'] })).toBe(true);
    expect(hasFilters({ ...EMPTY_SEARCH, countryCode: 'PE' })).toBe(true);
  });
});

describe('búsqueda por identificador: los tres datos o ninguno', () => {
  it('con los tres, normaliza el valor; sin ninguno, no hay filtro; con uno o dos, dice qué falta', () => {
    expect(checkIdentifierDraft({ countryCode: 'PE', schemeCode: 'PE-RUC', value: ' 20-100412447 ' })).toEqual({
      kind: 'complete',
      filter: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20100412447' },
    });
    expect(checkIdentifierDraft({ countryCode: '', schemeCode: '', value: '  ' })).toEqual({ kind: 'empty' });
    expect(checkIdentifierDraft({ countryCode: 'PE', schemeCode: '', value: '' })).toEqual({ kind: 'incomplete', missing: ['schemeCode', 'value'] });
  });
});

describe('MDM ante la suite', () => {
  it('reconoce solo sus roles y los nombra', () => {
    expect(MDM_DESCRIPTOR.code).toBe('MDM');
    expect(MDM_DESCRIPTOR.roleLabel('ANALISTA_DATOS_MAESTROS')).toBe('Analista de datos maestros');
    expect(MDM_DESCRIPTOR.roleLabel('Consulta')).toBeNull();
  });

  it('matriz rol × acción (supuesto SU-MDM-02): registrar es de analista y responsable; vincular el ERP, del integrador y de ambos', () => {
    expect(can('ANALISTA_DATOS_MAESTROS', 'organization.register')).toBe(true);
    expect(can('CONSULTOR', 'organization.register')).toBe(false);
    expect(can('ANALISTA_DATOS_MAESTROS', 'organization.archive')).toBe(false);
    expect(can('INTEGRADOR_ERP', 'externalReference.maintain')).toBe(true);
    expect(can('RESPONSABLE_MDM', 'externalReference.maintain')).toBe(true);
    expect(can('ANALISTA_DATOS_MAESTROS', 'externalReference.maintain')).toBe(true);
    expect(can('CONSULTOR', 'externalReference.maintain')).toBe(false);
  });

  it('mantenimiento geográfico sigue los roles provisionales del mock (G-622)', () => {
    expect(can('RESPONSABLE_MDM', 'geography.maintain')).toBe(true);
    expect(can('RESPONSABLE_GEOGRAFIA', 'geography.maintain')).toBe(true);
    expect(can('ANALISTA_DATOS_MAESTROS', 'geography.maintain')).toBe(true);
    expect(can('CONSULTOR', 'geography.maintain')).toBe(false);
    expect(can('RESPONSABLE_MDM', 'geography.approve')).toBe(true);
    expect(can('RESPONSABLE_GEOGRAFIA', 'geography.approve')).toBe(true);
    expect(can('ANALISTA_DATOS_MAESTROS', 'geography.approve')).toBe(false);
  });
});

describe('detección de identificador en la barra (UX-MDM-001 §5.3)', () => {
  it('un RUC con dígito verificador válido es un único candidato, normalizado', () => {
    expect(identifierCandidates(' 20100412447 ', IDENTIFIER_SCHEMES)).toEqual([{ countryCode: 'PE', schemeCode: 'PE-RUC', value: '20100412447' }]);
  });

  it('un RUC con dígito verificador incorrecto no es candidato', () => {
    expect(identifierCandidates('20100412448', IDENTIFIER_SCHEMES)).toEqual([]);
  });

  it('ocho dígitos encajan en varios esquemas, también de otros países (G-777); un texto, en ninguno', () => {
    expect(identifierCandidates('12345678', IDENTIFIER_SCHEMES).map((filter) => filter.schemeCode)).toEqual(['PE-DNI', 'PE-PARTIDA', 'CL-RUT']);
    expect(identifierCandidates('12345678', IDENTIFIER_SCHEMES)[2]).toEqual({ countryCode: 'CL', schemeCode: 'CL-RUT', value: '12345678' });
    expect(identifierCandidates('acme', IDENTIFIER_SCHEMES)).toEqual([]);
  });

  it('un esquema sin patrón (catálogo 06 de SUNAT: CE, cédula diplomática) no se sugiere, porque casaría con cualquier texto', () => {
    expect(IDENTIFIER_SCHEMES.filter((scheme) => scheme.pattern === null).map((scheme) => scheme.code)).toEqual(['PE-CE', 'PE-CDI']);
    expect(identifierCandidates('X1234567', IDENTIFIER_SCHEMES)).toEqual([]);
  });

  it('la insignia cuenta identificador, rol y estado, no el texto', () => {
    expect(appliedOptionsCount({ ...EMPTY_SEARCH, text: 'acme' })).toBe(0);
    expect(appliedOptionsCount({ ...EMPTY_SEARCH, roleTypeCodes: ['CARRIER', 'CUSTOMER'], status: 'Archived' })).toBe(2);
    expect(appliedOptionsCount({ ...EMPTY_SEARCH, countryCode: 'PE' })).toBe(1);
  });
});
