import { withResponseValidation, type ParticipantInput, type SuccessionQuery } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/*
 * Sucesiones, nombres y zonas postales (API-MDM-003 0.20.0, D-079). El simulador sigue las reglas del dominio .NET y sus respuestas pasan
 * por el mismo validador que las de la API.
 */

const TODAY = '2026-12-26';
const NONE = { continues: null, newParentId: null, newCode: null, newOfficialName: null } as const;
const EVERY: SuccessionQuery = { status: null, type: null, placeId: null, effectiveFrom: null, effectiveTo: null, limit: 50, cursor: null };

function setup() {
  const store = new MdmMockStore();
  const as = (actor: string, today = TODAY) => withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(today), actor, role: 'RESPONSABLE_MDM' }));
  const byCode = (code: string) => {
    const found = [...store.geoPlaces.values()].find((place) => place.canonicalCode?.value === code);
    if (found === undefined) throw new Error(`La semilla debe traer ${code}`);
    return found;
  };
  return { store, as, byCode, ana: as('ana'), bruno: as('bruno') };
}

const rejected = (status: number, code: string) => ({ problem: { status, code } });

/** Ate termina y Santiago de Surco se queda con su territorio. Ate tiene sedes y una ubicación. */
function merge({ byCode }: ReturnType<typeof setup>, effectiveOn = TODAY) {
  const participants: readonly ParticipantInput[] = [
    { ...NONE, placeId: byCode('150103').id, role: 'Predecessor', continues: false },
    { ...NONE, placeId: byCode('150140').id, role: 'Predecessor', continues: true },
  ];
  return { type: 'Merge', legalAct: 'Ley de prueba', effectiveOn, participants, note: null } as const;
}

describe('sucesiones', () => {
  it('una fusión de distritos lista las direcciones afectadas y no cambia ninguna', async () => {
    const kit = setup();
    const { ana, bruno, store, byCode } = kit;
    const [ate, surco] = [byCode('150103').id, byCode('150140').id];
    const addresses = (): string => JSON.stringify([[...store.parties.values()].map((party) => party.establishments), [...store.siteLocations.values()]]);
    const before = addresses();
    const { id } = await ana.proposeSuccession(merge(kit));

    const result = await bruno.approveSuccession(id, { reason: null }, 1);
    expect(result.affectedAddresses.items.map((item) => item.ownerType)).toEqual(expect.arrayContaining(['Establishment', 'Location']));
    expect(result.affectedAddresses.items.every((item) => item.currentPlaceId === ate && item.candidatePlaceIds.join() === surco)).toBe(true);

    await expect(ana.getSuccession(id)).resolves.toMatchObject({ status: 'Applied', appliedParticipantCount: 2, affectedAddressCount: result.affectedAddresses.totalCount });
    await expect(ana.getPlace(ate)).resolves.toMatchObject({ status: 'Historical', validTo: '2026-12-25' });
    await expect(ana.resolvePlace({ scheme: 'UBIGEO-INEI', value: '150103', asOf: null })).resolves.toMatchObject({ resolution: { successors: [{ id: surco }] } });
    expect(addresses()).toBe(before);
  });

  it('una sede puesta en el lugar después de que cambiara no está afectada; si no se sabe cuándo, sí (G-768)', async () => {
    const kit = setup();
    const { ana, bruno, as, store, byCode } = kit;
    const ate = byCode('150103').id;
    const later = as('ana', '2027-01-20');
    const { id } = await ana.proposeSuccession({
      type: 'Split', legalAct: 'Ley de prueba', effectiveOn: TODAY, note: null,
      participants: [{ ...NONE, placeId: ate, role: 'Predecessor', continues: true }, { ...NONE, placeId: byCode('150140').id, role: 'Successor' }],
    });
    await bruno.approveSuccession(id, { reason: null }, 1);
    const count = (await ana.getSuccession(id)).affectedAddressCount ?? 0;
    expect(count).toBeGreaterThan(0);

    const party = [...store.parties.values()].find((item) => item.status === 'Active' && item.establishments.every((site) => site.address.geoPlaceId !== ate));
    if (party === undefined) throw new Error('La semilla debe traer un socio activo sin sedes en Ate');
    const address = { line1: 'Av. Nueva 1', line2: null, countryCode: 'PE', department: null, province: null, district: null, ubigeo: null, postalCode: null, reference: null, geoPlaceId: ate };
    const site = { code: 'NUEVA-768', kindCode: 'BRANCH', name: 'Nueva', taxEstablishmentCode: null, isPrincipal: false, address };
    const created = await later.openEstablishment(party.id, site, party.version);
    await expect(ana.getSuccession(id)).resolves.toMatchObject({ affectedAddressCount: count });

    const stored = store.parties.get(party.id)?.establishments.find((item) => item.id === created.id);
    if (stored === undefined) throw new Error('Falta la sede');
    stored.placedAt = null;
    await expect(ana.getSuccession(id)).resolves.toMatchObject({ affectedAddressCount: count + 1 });
  });

  it('si el lugar dejó de existir, cuenta también la sede que se guardó después (G-768)', async () => {
    const kit = setup();
    const { ana, bruno, store, byCode } = kit;
    const { id } = await ana.proposeSuccession(merge(kit));
    await bruno.approveSuccession(id, { reason: null }, 1);
    const before = (await ana.getSuccession(id)).affectedAddressCount;
    const site = [...store.parties.values()].flatMap((party) => party.establishments).find((item) => item.address.geoPlaceId === byCode('150103').id && !item.isClosed);
    if (site === undefined) throw new Error('La semilla debe traer una sede en Ate');
    site.placedAt = '2027-06-01T00:00:00.000Z';
    await expect(ana.getSuccession(id)).resolves.toMatchObject({ affectedAddressCount: before });
  });

  it('una ubicación puesta en el lugar después de que cambiara no está afectada, aunque ya existiera (G-814)', async () => {
    const kit = setup();
    const { ana, bruno, as, store, byCode } = kit;
    const ate = byCode('150103').id;
    const site = [...store.siteLocations.values()].find((item) => item.geoPlaceId !== null && item.geoPlaceId !== ate && item.address !== null);
    if (site === undefined || site.address === null) throw new Error('La semilla debe traer una ubicación fuera de Ate');
    const { id } = await ana.proposeSuccession({
      type: 'Split', legalAct: 'Ley de prueba', effectiveOn: TODAY, note: null,
      participants: [{ ...NONE, placeId: ate, role: 'Predecessor', continues: true }, { ...NONE, placeId: byCode('150140').id, role: 'Successor' }],
    });
    await bruno.approveSuccession(id, { reason: null }, 1);
    const count = (await ana.getSuccession(id)).affectedAddressCount ?? 0;

    const address = { line1: site.address.line1, line2: null, localityText: null, administrativeAreaText: null, postalCode: null, reference: null };
    const { name, locationTypeCode, countryCode, parentLocationId, validFrom, validTo } = site;
    await as('ana', '2027-01-20').changeSiteLocation(site.id, { name, locationTypeCode, countryCode, geoPlaceId: ate, address, point: null, parentLocationId, validFrom, validTo }, site.version);
    await expect(ana.getSuccession(id)).resolves.toMatchObject({ affectedAddressCount: count });

    site.placedAt = null;
    await expect(ana.getSuccession(id)).resolves.toMatchObject({ affectedAddressCount: count + 1 });
  });

  it('quien propone no decide, y lo aprobado espera a su fecha', async () => {
    const kit = setup();
    const { ana, bruno, as, byCode } = kit;
    const { id } = await ana.proposeSuccession(merge(kit, '2027-01-10'));
    await expect(ana.approveSuccession(id, { reason: null }, 1)).rejects.toMatchObject(rejected(409, 'geo.succession.same_actor'));
    await expect(bruno.approveSuccession(id, { reason: null }, 9)).rejects.toMatchObject({ problem: { status: 412 } });
    await bruno.approveSuccession(id, { reason: null }, 1);
    await expect(bruno.rejectSuccession(id, { reason: 'Tarde' }, 2)).rejects.toMatchObject(rejected(409, 'geo.succession.already_decided'));
    await expect(ana.getPlace(byCode('150103').id)).resolves.toMatchObject({ status: 'Active' });
    await expect(as('ana', '2027-01-10').getSuccession(id)).resolves.toMatchObject({ status: 'Applied' });
  });

  it('decidir sobre una dirección se guarda una vez y no la mueve', async () => {
    const kit = setup();
    const { ana, bruno, byCode } = kit;
    const { id } = await ana.proposeSuccession(merge(kit));
    const [address] = (await ana.listAffectedAddresses(id, { reviewStatus: 'Pending', limit: 50, cursor: null })).items;
    if (address === undefined) throw new Error('La semilla debe traer sedes en Ate');
    const keep = { decision: 'Keep', targetPlaceId: null, reason: 'Se revisará con el socio' } as const;
    await expect(ana.resolveAffectedAddress(id, address.reviewId, keep, 1)).rejects.toMatchObject(rejected(409, 'geo.succession.not_approved'));
    await bruno.approveSuccession(id, { reason: null }, 1);
    const wrong = { decision: 'Reassign', targetPlaceId: byCode('150103').id, reason: null } as const;
    await expect(ana.resolveAffectedAddress(id, address.reviewId, wrong, 1)).rejects.toMatchObject(rejected(422, 'geo.address_review.target_invalid'));
    await expect(ana.resolveAffectedAddress(id, address.reviewId, keep, 1)).resolves.toEqual({ version: 2 });
    await expect(ana.resolveAffectedAddress(id, address.reviewId, keep, 2)).rejects.toMatchObject(rejected(409, 'geo.address_review.already_resolved'));
    const kept = await ana.listAffectedAddresses(id, { reviewStatus: 'Kept', limit: 50, cursor: null });
    expect(kept.items).toMatchObject([{ reviewId: address.reviewId, resolvedBy: 'ana', currentPlaceId: address.currentPlaceId }]);
  });

  it('rechaza participantes que no casan, lugares con otros dentro y lugares ya en una sucesión', async () => {
    const kit = setup();
    const { ana, byCode } = kit;
    const base = merge(kit);
    await expect(ana.proposeSuccession({ ...base, participants: base.participants.slice(0, 1) })).rejects.toMatchObject(rejected(422, 'geo.succession.participants_invalid'));
    const provinces: readonly ParticipantInput[] = [
      { ...NONE, placeId: byCode('1502').id, role: 'Predecessor', continues: false },
      { ...NONE, placeId: byCode('1501').id, role: 'Predecessor', continues: true },
    ];
    await expect(ana.proposeSuccession({ ...base, participants: provinces })).rejects.toMatchObject(rejected(409, 'geo.place.has_children'));
    await ana.proposeSuccession(base);
    await expect(ana.proposeSuccession(base)).rejects.toMatchObject(rejected(409, 'geo.succession.pending_review'));
  });

  it('un cambio de nombre y uno de código dejan el anterior vencido', async () => {
    const { ana, bruno, byCode } = setup();
    const [renamed, recoded] = [byCode('150103').id, byCode('150140').id];
    const propose = async (type: 'Rename' | 'Recoding', subject: Partial<ParticipantInput> & { readonly placeId: string }): Promise<void> => {
      const { id } = await ana.proposeSuccession({ type, legalAct: 'Ley de prueba', effectiveOn: TODAY, note: null, participants: [{ ...NONE, role: 'Subject', ...subject }] });
      await bruno.approveSuccession(id, { reason: null }, 1);
      await ana.getSuccession(id);
    };
    await propose('Rename', { placeId: renamed, newOfficialName: 'Ate Vitarte' });
    await propose('Recoding', { placeId: recoded, newCode: { schemeCode: 'UBIGEO-INEI', value: '150190' } });
    await expect(ana.getPlace(renamed)).resolves.toMatchObject({ officialName: 'Ate Vitarte' });
    const place = await ana.getPlace(recoded);
    expect(place.canonicalCode?.value).toBe('150190');
    expect(place.codes.find((code) => code.value === '150140')?.validTo).toBe('2026-12-25');
  });

  it('la lista exige un filtro y muestra las del lugar', async () => {
    const { ana, byCode } = setup();
    await expect(ana.listSuccessions(EVERY)).rejects.toMatchObject(rejected(422, 'validation.filter_required'));
    const page = await ana.listSuccessions({ ...EVERY, placeId: byCode('150115').id });
    expect(page.items).toMatchObject([{ type: 'Merge', status: 'Proposed', affectedAddressCount: 2 }]);
    expect((await ana.getPlace(byCode('150115').id)).successions).toMatchObject([{ role: 'Predecessor' }]);
  });
});

describe('nombres de un lugar', () => {
  it('se agrega y se vence uno; el oficial no se vence', async () => {
    const { ana, byCode } = setup();
    const { id, version, names } = await ana.getPlace(byCode('150122').id);
    const request = { name: 'Miraflores Lima', languageCode: 'es', kind: 'Alternative', isPreferred: false, validFrom: null, sourceCode: 'ORG', sourceVersion: null } as const;
    const added = await ana.addPlaceName(id, request, version);
    expect(added.version).toBe(version + 1);
    await expect(ana.addPlaceName(id, { ...request, name: 'MIRAFLORES LIMA' }, added.version)).rejects.toMatchObject(rejected(409, 'geo.name.duplicate'));
    const official = names.find((name) => name.kind === 'Official');
    const today = { validTo: null, reason: null };
    await expect(ana.expirePlaceName(id, official?.nameId ?? '', today, added.version)).rejects.toMatchObject(rejected(409, 'geo.name.official_not_expirable'));
    await expect(ana.expirePlaceName(id, added.id, today, added.version)).resolves.toEqual({ version: added.version + 1 });
  });
});

describe('zonas postales', () => {
  it('se registra, cambia de lugares y se vence', async () => {
    const { ana, byCode } = setup();
    const request = { countryCode: 'PE', code: '15023', placeIds: [byCode('150140').id], validFrom: null, sourceCode: 'SERPOST', sourceVersion: null };
    const { id } = await ana.registerPostalZone(request);
    await expect(ana.registerPostalZone(request)).rejects.toMatchObject(rejected(409, 'geo.postal_zone.code_duplicate'));
    await ana.replacePostalZonePlaces(id, [byCode('150140').id, byCode('150103').id], 1);
    const found = await ana.listPostalZones({ countryCode: 'PE', code: '1502', placeId: null, currentOnly: true, limit: 50, cursor: null });
    expect(found.items).toMatchObject([{ id, places: [{ officialName: 'Santiago de Surco' }, { officialName: 'Ate' }] }]);
    await ana.expirePostalZone(id, { validTo: null, reason: null }, 2);
    await expect(ana.replacePostalZonePlaces(id, [], 3)).rejects.toMatchObject(rejected(409, 'geo.postal_zone.already_expired'));
  });

  it('rechaza la forma del código, un país que no lo usa y un lugar de otro país', async () => {
    const { ana, byCode, store } = setup();
    const request = { countryCode: 'PE', code: 'ABC', placeIds: [], validFrom: null, sourceCode: 'SERPOST', sourceVersion: null };
    await expect(ana.registerPostalZone(request)).rejects.toMatchObject(rejected(422, 'geo.postal_zone.invalid_format'));
    const other = [...store.geoCountries.values()].find((country) => country.schema === null);
    await expect(ana.registerPostalZone({ ...request, countryCode: other?.alpha2 ?? '' })).rejects.toMatchObject(rejected(422, 'geo.postal_zone.not_used_by_country'));
    await expect(ana.registerPostalZone({ ...request, code: '15099', placeIds: [byCode('150140').id, other?.placeId ?? ''] })).rejects.toMatchObject(rejected(422, 'geo.postal_zone.place_country_mismatch'));
  });
});
