import { MdmProblemError, parsePlaceEstablishmentPage, parsePlaceLinkReport, type MdmErrorCode, type PartyQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';

/*
 * O9 (P-23 y P-24), G-777, G-778, G-781 y O16 del mock: mismos casos y mismos códigos que mdm-api.
 */

function gateway(store = new MdmMockStore()) {
  return { api: new MockMdmGateway({ store, clock: fixedClock('2026-10-24'), actor: 'prueba' }), store };
}

async function codeOf(promise: Promise<unknown>): Promise<MdmErrorCode | null> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  return error instanceof MdmProblemError ? error.problem.code : null;
}

const QUERY: PartyQuery = { search: null, roleTypeCode: null, roleTypeCodes: [], asOf: null, status: null, type: null, identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 20 };

describe('P-23 y P-24: sedes sin lugar (O9)', () => {
  it('el informe separa lo enlazable de lo que va a revisión, cumple el contrato y cuenta todo aunque recorte las listas', async () => {
    const { api } = gateway();

    const report = await api.reportEstablishmentsWithoutPlace(1000);
    const trimmed = await api.reportEstablishmentsWithoutPlace(1);

    expect(parsePlaceLinkReport(report, '$').ok).toBe(true);
    expect(report.dryRun).toBe(true);
    expect(report.totalWithoutPlace).toBe(report.linkableCount + report.reviewCount);
    expect(report.linkable.map((item) => item.establishment.code)).toContain('TRUJILLO');
    expect(trimmed.linkable.length).toBeLessThanOrEqual(1);
    expect(trimmed.linkableCount).toBe(report.linkableCount);
    expect(await codeOf(api.reportEstablishmentsWithoutPlace(0))).toBe('validation.failed');
  });

  it('la simulación no escribe; aplicar exige confirmar lo revisado y enlaza solo lo enlazable', async () => {
    const { api, store } = gateway();
    const report = await api.reportEstablishmentsWithoutPlace(1000);
    const before = store.parties.get(report.linkable[0]?.establishment.partyId ?? '')?.version ?? 0;

    const dry = await api.linkEstablishmentPlaces({ apply: false, expectedLinkable: null }, 1000);
    const missing = await codeOf(api.linkEstablishmentPlaces({ apply: true, expectedLinkable: null }, 1000));
    const stale = await codeOf(api.linkEstablishmentPlaces({ apply: true, expectedLinkable: report.linkableCount + 1 }, 1000));
    const applied = await api.linkEstablishmentPlaces({ apply: true, expectedLinkable: report.linkableCount }, 1000);

    expect(dry.dryRun).toBe(true);
    expect(dry.linkedCount).toBe(0);
    expect(missing).toBe('validation.failed');
    expect(stale).toBe('establishment.place_link_report_changed');
    expect(applied).toMatchObject({ dryRun: false, linkedCount: report.linkableCount, skipped: [] });
    const first = report.linkable[0];
    expect(store.parties.get(first?.establishment.partyId ?? '')?.version).toBeGreaterThan(before);
    const after = await api.reportEstablishmentsWithoutPlace(1000);
    expect(after.linkableCount).toBe(0);
    expect(after.review.map((item) => item.establishment.establishmentId)).toEqual(report.review.map((item) => item.establishment.establishmentId));
  });
});

describe('G-778, G-781 y O16 en las sedes del mock', () => {
  it('G-781: el lugar es obligatorio donde la escalera del país tiene nivel de dirección, y no donde no la tiene', async () => {
    const { api } = gateway();
    const party = await api.getParty(ORG_PARTY_ID);
    const address = { line1: 'Av. 1', line2: null, geoPlaceId: null, ubigeo: null, department: 'Región Metropolitana', province: null, district: 'Santiago', postalCode: null, countryCode: 'CL', reference: null };

    const free = await api.openEstablishment(ORG_PARTY_ID, { code: 'SCL', kindCode: 'BRANCH', name: 'Sede Santiago', taxEstablishmentCode: null, isPrincipal: false, address }, party.version);
    const peru = await codeOf(api.openEstablishment(ORG_PARTY_ID, { code: 'LIM', kindCode: 'BRANCH', name: 'Sede Lima', taxEstablishmentCode: null, isPrincipal: false, address: { ...address, countryCode: 'PE' } }, free.version));

    expect((await api.listEstablishments(ORG_PARTY_ID, null)).find((item) => item.code === 'SCL')?.address).toMatchObject({ geoPlaceId: null, department: 'Región Metropolitana', district: 'Santiago' });
    expect(peru).toBe('address.geo_place.required');
  });

  it('G-778: editar sin cambiar el país ni el lugar desactivado no revalida su estado; cambiarlo sí', async () => {
    const { api, store } = gateway();
    const callao = (await api.listEstablishments(ORG_PARTY_ID, null)).find((item) => item.address.geoPlaceId !== null && item.address.countryCode === 'PE' && !item.isClosed);
    const linkedPlace = callao?.address.geoPlaceId ?? null;
    if (callao === undefined || linkedPlace === null) throw new Error('La semilla debe traer una sede enlazada');
    const place = store.geoPlaces.get(linkedPlace);
    if (place === undefined) throw new Error('Lugar de la sede inexistente');
    place.status = 'Inactive';
    const party = await api.getParty(ORG_PARTY_ID);
    const body = (line1: string, geoPlaceId: string | null) => ({
      kindCode: callao.kindCode === 'HEAD_OFFICE' ? 'HEAD_OFFICE' : callao.kindCode,
      name: callao.name,
      taxEstablishmentCode: callao.taxEstablishmentCode,
      isPrincipal: callao.isPrincipal,
      address: { ...callao.address, geoPlace: undefined, line1, geoPlaceId },
    });

    const kept = await api.changeEstablishment(ORG_PARTY_ID, callao.id, body('Calle corregida 99', callao.address.geoPlaceId), party.version);
    const moved = await codeOf(api.changeEstablishment(ORG_PARTY_ID, callao.id, body('Calle 1', null), kept.version));

    const stored = (await api.listEstablishments(ORG_PARTY_ID, null)).find((item) => item.id === callao.id);
    expect(stored?.address.line1).toBe('Calle corregida 99');
    expect(stored?.address.district).toBe(callao.address.district);
    expect(moved).toBe('address.geo_place.required');
  });

  it('O16: «Sede principal» está retirado: no se elige en un alta, pero se conserva al editar la sede que ya lo tiene', async () => {
    const { api, store } = gateway();
    const owner = [...store.parties.values()].find((candidate) => candidate.establishments.some((item) => item.kindCode === 'HEAD_OFFICE' && !item.isClosed));
    const legacyRecord = owner?.establishments.find((item) => item.kindCode === 'HEAD_OFFICE' && !item.isClosed);
    if (owner === undefined || legacyRecord === undefined) throw new Error('La semilla debe traer una sede HEAD_OFFICE');
    const legacy = (await api.listEstablishments(owner.id, null)).find((item) => item.id === legacyRecord.id);
    if (legacy === undefined) throw new Error('Sede no publicada');
    const kinds = await api.listEstablishmentKinds();
    const input = { kindCode: 'HEAD_OFFICE', name: 'Oficina principal editada', taxEstablishmentCode: legacy.taxEstablishmentCode, isPrincipal: legacy.isPrincipal, address: { ...legacy.address, geoPlace: undefined } };

    const creating = await codeOf(api.openEstablishment(owner.id, { ...input, code: 'NUEVA' }, owner.version));
    const kept = await api.changeEstablishment(owner.id, legacy.id, input, owner.version);

    expect(kinds.items.find((item) => item.code === 'HEAD_OFFICE')).toMatchObject({ isSupported: false, isActive: true });
    expect(creating).toBe('establishment.kind_not_supported');
    expect(kept.version).toBe(owner.version);
  });
});

describe('P-25: sedes que usan un lugar (0.12.0, observación 16)', () => {
  function placed(store: MdmMockStore) {
    for (const party of store.parties.values()) {
      for (const establishment of party.establishments) {
        const place = establishment.address.geoPlaceId === null ? undefined : store.geoPlaces.get(establishment.address.geoPlaceId);
        if (place !== undefined) return { party, establishment, place };
      }
    }
    throw new Error('La semilla debe traer una sede con lugar');
  }

  function ancestors(store: MdmMockStore, placeId: string): readonly string[] {
    const chain: string[] = [];
    for (let current = store.geoPlaces.get(placeId); current !== undefined; current = current.parentId === null ? undefined : store.geoPlaces.get(current.parentId)) chain.push(current.id);
    return chain;
  }

  it('devuelve la sede en su lugar y en todos sus antecesores, con la forma del contrato', async () => {
    const { api, store } = gateway();
    const { establishment, place } = placed(store);

    for (const id of ancestors(store, place.id)) {
      const page = await api.listEstablishmentsByPlace(id, { limit: 200, cursor: null });
      expect(parsePlaceEstablishmentPage(page, '$').ok).toBe(true);
      expect(page.items.map((item) => item.establishmentId)).toContain(establishment.id);
    }
    const own = await api.listEstablishmentsByPlace(place.id, { limit: 200, cursor: null });
    expect(own.items.find((item) => item.establishmentId === establishment.id)).toMatchObject({ placeId: place.id, placeName: place.officialName, status: 'active' });
  });

  it('pagina por cursor sin repetir ni saltar filas, y el cursor no sirve para otro lugar', async () => {
    const { api, store } = gateway();
    const { place } = placed(store);
    const root = ancestors(store, place.id).at(-1) ?? place.id;
    const all = await api.listEstablishmentsByPlace(root, { limit: 200, cursor: null });
    expect(all.items.length).toBeGreaterThan(1);

    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page: Awaited<ReturnType<typeof api.listEstablishmentsByPlace>> = await api.listEstablishmentsByPlace(root, { limit: 1, cursor });
      seen.push(...page.items.map((item) => item.establishmentId));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor !== null && pages <= all.items.length);

    expect(seen).toEqual(all.items.map((item) => item.establishmentId));
    const first = await api.listEstablishmentsByPlace(root, { limit: 1, cursor: null });
    expect(first.hasMore).toBe(true);
    expect(await codeOf(api.listEstablishmentsByPlace(place.id, { limit: 1, cursor: first.nextCursor }))).toBe('validation.cursor_invalid');
  });

  it('valida el lugar, el límite y el cursor con los códigos de la API', async () => {
    const { api, store } = gateway();
    const { place } = placed(store);

    expect(await codeOf(api.listEstablishmentsByPlace('00000000-0000-4000-8000-000000000000', { limit: 50, cursor: null }))).toBe('common.not_found');
    expect(await codeOf(api.listEstablishmentsByPlace(place.id, { limit: 0, cursor: null }))).toBe('validation.limit_out_of_range');
    expect(await codeOf(api.listEstablishmentsByPlace(place.id, { limit: 201, cursor: null }))).toBe('validation.limit_out_of_range');
    expect(await codeOf(api.listEstablishmentsByPlace(place.id, { limit: 50, cursor: 'roto' }))).toBe('validation.cursor_invalid');
  });
});

describe('G-777: P-01 busca por el valor de cualquier identificador', () => {
  it('sin imponer esquema ni país, y no con menos de 4 caracteres', async () => {
    const { api } = gateway();
    const ruc = await api.listParties({ ...QUERY, search: '20601234565' });
    const spaced = await api.listParties({ ...QUERY, search: ' 20-6012 34565 ' });
    const short = await api.listParties({ ...QUERY, search: '206' });

    expect(ruc.items.map((item) => item.code)).toContain('ACME');
    expect(spaced.items.map((item) => item.code)).toContain('ACME');
    expect(short.items.map((item) => item.code)).not.toContain('ACME');
  });
});
