import { EMPTY_PLACE_CURSOR_QUERY, EMPTY_PLACE_QUERY, MdmProblemError, type MdmGateway, type PartyQuery, type ServiceQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { EXEMPT_CATALOGS, LISTING_FILTERS } from './listing-rules.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** ADR-0283 D2, D-090 y G-229: el mock responde `422` sin filtro mínimo igual que `mdm-api`, y los catálogos exentos no. */

const api: MdmGateway = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-30'), actor: 'prueba', role: null });

const PARTIES: PartyQuery = { search: null, roleTypeCode: null, roleTypeCodes: [], asOf: null, status: null, type: null, identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 20 };
const SERVICES: ServiceQuery = { search: null, usageKind: null, usableOnly: false, status: null, activationPending: null, categoryCode: null, unitOfMeasureCode: null, isIntegratedLogisticsService: null, includeTaxTreatments: false, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 20 };

async function failure(promise: Promise<unknown>): Promise<MdmProblemError> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  if (error instanceof MdmProblemError) return error;
  throw new Error('Se esperaba un error del contrato');
}

describe('filtro mínimo en el mock (422 validation.filter_required)', () => {
  it.each([
    ['parties', () => api.listParties(PARTIES), LISTING_FILTERS.parties],
    ['places', () => api.searchPlaces(EMPTY_PLACE_QUERY), LISTING_FILTERS.places],
    ['places por cursor', () => api.searchPlacesByCursor(EMPTY_PLACE_CURSOR_QUERY), LISTING_FILTERS.places],
    ['services', () => api.listServices(SERVICES), LISTING_FILTERS.services],
  ])('%s sin filtro: 422 con los filtros aceptados', async (_name, call, accepted) => {
    const error = await failure(call());
    expect(error.problem).toMatchObject({ status: 422, code: 'validation.filter_required', errors: { filter: ['validation.filter_required'] } });
    expect(error.problem.query?.requiredFilters).toEqual(accepted);
  });

  it('solo orden, vigencia o banderas no cuentan como filtro', async () => {
    expect((await failure(api.listParties({ ...PARTIES, asOf: '2026-10-30' }))).problem.code).toBe('validation.filter_required');
    expect((await failure(api.searchPlaces({ ...EMPTY_PLACE_QUERY, statuses: ['Active'], usableForAddresses: true }))).problem.code).toBe('validation.filter_required');
    expect((await failure(api.listServices({ ...SERVICES, usableOnly: true }))).problem.code).toBe('validation.filter_required');
  });

  it('con un filtro válido responde', async () => {
    await expect(api.listParties({ ...PARTIES, search: 'organizacion' })).resolves.toMatchObject({ page: 1 });
    // PROP-MDM-006 §5.1: la unidad de negocio cuenta como filtro mínimo.
    await expect(api.listParties({ ...PARTIES, businessUnitCodes: ['DEPOT'] })).resolves.toMatchObject({ page: 1 });
    await expect(api.searchPlaces({ ...EMPTY_PLACE_QUERY, countryCode: 'PE' })).resolves.toMatchObject({ page: 1 });
    await expect(api.listServices({ ...SERVICES, status: 'Active' })).resolves.toMatchObject({ page: 1 });
  });

  it('un 400 de forma gana al 422 de filtro', async () => {
    expect((await failure(api.listParties({ ...PARTIES, page: 0 }))).problem.status).toBe(400);
  });

  it('el 422 no depende del volumen: en modo vacío (sin filas) también se da', async () => {
    const empty = new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-30'), actor: 'prueba', role: null, mode: 'empty' });
    expect((await failure(empty.listParties(PARTIES))).problem.code).toBe('validation.filter_required');
    expect((await failure(empty.listServices(SERVICES))).problem.code).toBe('validation.filter_required');
    await expect(empty.listParties({ ...PARTIES, search: 'x' })).resolves.toMatchObject({ totalCount: 0 });
  });
});

describe('catálogos exentos por D-090 (sin filtro)', () => {
  it('los trece responden sin filtro', async () => {
    expect(EXEMPT_CATALOGS).toHaveLength(13);
    await expect(api.listBusinessUnits({ includeInactive: true })).resolves.toBeDefined();
    await expect(api.listCountries({ search: null, status: null })).resolves.toBeDefined();
    await expect(api.listRoleTypes({ partyType: null, includeInactive: false })).resolves.toBeDefined();
    await expect(api.listIdentifierSchemes({ countryCode: null, partyType: null, includeInactive: false })).resolves.toBeDefined();
    await expect(api.listExternalSystems({ includeInactive: false })).resolves.toBeDefined();
    await expect(api.listOperationTypes({ includeInactive: true, asOf: null })).resolves.toBeDefined();
    await expect(api.listOperationRegimes({ includeInactive: true, countryCode: null })).resolves.toBeDefined();
    await expect(api.listContainerTypes({ includeInactive: true })).resolves.toBeDefined();
    await expect(api.listContainerSizes({ includeInactive: true })).resolves.toBeDefined();
    await expect(api.listContainerTechnologies({ includeInactive: true })).resolves.toBeDefined();
    await expect(api.listProductTypes({ includeInactive: true })).resolves.toBeDefined();
    await expect(api.listShipmentTypes({ includeInactive: true })).resolves.toBeDefined();
  });
});
