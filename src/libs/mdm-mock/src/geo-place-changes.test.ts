import type { TerritorialLevel, TerritorialLevelInput } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/*
 * G-779: reubicar el padre (PL-12), punto de referencia (PL-13) y cambio de escalera con niveles en uso (CO-06).
 * El mock sigue las reglas del dominio .NET (`GeoPlace.Move`, `SetGeoReference`, `CountryTerritorialSchema.Change`).
 */

const DEPARTMENT_ID = '90000000-0000-4000-8000-000000000002';
const PROVINCE_ID = '90000000-0000-4000-8000-000000000003';
const DISTRICT_ID = '90000000-0000-4000-8000-000000000004';

function setup(role: 'RESPONSABLE_MDM' | 'ANALISTA_DATOS_MAESTROS' | 'CONSULTOR' = 'RESPONSABLE_MDM') {
  const store = new MdmMockStore();
  const mock = new MockMdmGateway({ store, clock: fixedClock('2026-10-26'), actor: 'geo.test', role });
  const byCode = (code: string) => {
    const found = [...store.geoPlaces.values()].find((place) => place.canonicalCode?.value === code);
    if (found === undefined) throw new Error(`La semilla debe traer ${code}`);
    return found;
  };
  const district = store.geoPlaces.get(DISTRICT_ID);
  if (district === undefined) throw new Error('La semilla debe traer el distrito de Miraflores');
  return { store, mock, byCode, district };
}

const REASON = 'Error de carga';

/** Los niveles de la escalera leída como entrada de CO-06 (sin el conteo de lugares), con un cambio en uno. */
function inputLevels(schema: { readonly levels: readonly TerritorialLevel[] }, order: number, patch: Partial<TerritorialLevelInput>): TerritorialLevelInput[] {
  return schema.levels.map((level) => ({
    order: level.order,
    canonicalLabel: level.canonicalLabel,
    localLabel: level.localLabel,
    canonicalSchemeCode: level.canonicalSchemeCode,
    isAddressLevel: level.isAddressLevel,
    ...(level.order === order ? patch : {}),
  }));
}

describe('PL-12: reubicar el padre', () => {
  it('corrige un padre mal cargado con la versión del lugar y sube su versión', async () => {
    const { mock, byCode, district } = setup();
    // El distrito quedó cargado bajo otra provincia: se corrige hacia la que corresponde a su código.
    district.parentId = byCode('1502').id;
    const before = (await mock.getPlace(DISTRICT_ID)).version;

    await expect(mock.movePlace(DISTRICT_ID, { newParentId: PROVINCE_ID, reason: REASON }, before)).resolves.toEqual({ version: before + 1 });
    const moved = await mock.getPlace(DISTRICT_ID);
    expect(moved.ancestors.at(-1)?.id).toBe(PROVINCE_ID);
    expect(moved).toMatchObject({ version: before + 1, updatedBy: 'geo.test' });
  });

  it('con una versión vieja responde 412 y no cambia nada', async () => {
    const { mock } = setup();
    await expect(mock.movePlace(DISTRICT_ID, { newParentId: PROVINCE_ID, reason: REASON }, 99)).rejects.toMatchObject({ problem: { status: 412, code: 'precondition.failed' } });
  });

  it('rechaza ciclo, nivel equivocado, padre inexistente y código que no empieza por el del padre (422)', async () => {
    const { mock, byCode } = setup();
    await expect(mock.movePlace(PROVINCE_ID, { newParentId: DISTRICT_ID, reason: REASON }, 1)).rejects.toMatchObject({ problem: { status: 422, code: 'geo.place.cycle' } });
    await expect(mock.movePlace(DISTRICT_ID, { newParentId: DEPARTMENT_ID, reason: REASON }, 1)).rejects.toMatchObject({ problem: { status: 422, code: 'geo.place.parent_level_invalid' } });
    await expect(mock.movePlace(DISTRICT_ID, { newParentId: '90000000-0000-4000-8000-0000000fffff', reason: REASON }, 1)).rejects.toMatchObject({ problem: { status: 422, code: 'geo.place.parent_not_found' } });
    await expect(mock.movePlace(DISTRICT_ID, { newParentId: byCode('1502').id, reason: REASON }, 1)).rejects.toMatchObject({ problem: { status: 422, code: 'geo.code.hierarchy_mismatch' } });
  });

  it('rechaza un lugar con hijos y un padre desactivado (409), y exige el motivo (400)', async () => {
    const { store, mock, byCode, district } = setup();
    await expect(mock.movePlace(PROVINCE_ID, { newParentId: DEPARTMENT_ID, reason: REASON }, 1)).rejects.toMatchObject({ problem: { status: 409, code: 'geo.place.has_children' } });
    district.parentId = byCode('1502').id;
    const province = store.geoPlaces.get(PROVINCE_ID);
    if (province === undefined) throw new Error('La semilla debe traer la provincia de Lima');
    province.status = 'Inactive';
    await expect(mock.movePlace(DISTRICT_ID, { newParentId: PROVINCE_ID, reason: REASON }, 1)).rejects.toMatchObject({ problem: { status: 409, code: 'geo.place.parent_inactive' } });
    province.status = 'Active';
    await expect(mock.movePlace(DISTRICT_ID, { newParentId: PROVINCE_ID, reason: ' ' }, 1)).rejects.toMatchObject({ problem: { status: 400 } });
  });

  it('sin permiso de Geografía responde 403', async () => {
    const { mock } = setup('CONSULTOR');
    await expect(mock.movePlace(DISTRICT_ID, { newParentId: PROVINCE_ID, reason: REASON }, 1)).rejects.toMatchObject({ problem: { status: 403, code: 'auth.forbidden' } });
  });
});

describe('PL-13: punto de referencia', () => {
  const point = { latitude: -12.1211, longitude: -77.0297, precision: 'Locality' as const, sourceCode: 'INEI', sourceVersion: null };

  it('fija el punto con su fuente y licencia y sube la versión; otro punto lo corrige', async () => {
    const { mock } = setup();
    const before = (await mock.getPlace(DISTRICT_ID)).version;
    await expect(mock.putGeoReference(DISTRICT_ID, point, before)).resolves.toEqual({ version: before + 1 });
    const placed = await mock.getPlace(DISTRICT_ID);
    expect(placed.geoReference).toMatchObject({ latitude: -12.1211, longitude: -77.0297, precision: 'Locality', source: { code: 'INEI' } });
    await mock.putGeoReference(DISTRICT_ID, { ...point, latitude: -12.12, precision: 'Exact' }, before + 1);
    expect((await mock.getPlace(DISTRICT_ID)).geoReference).toMatchObject({ latitude: -12.12, precision: 'Exact' });
  });

  it('rechaza coordenadas fuera de rango (400), fuente desconocida (422) y versión vieja (412)', async () => {
    const { mock } = setup();
    await expect(mock.putGeoReference(DISTRICT_ID, { ...point, latitude: 91 }, 1)).rejects.toMatchObject({ problem: { status: 400 } });
    await expect(mock.putGeoReference(DISTRICT_ID, { ...point, sourceCode: 'NOEXISTE' }, 1)).rejects.toMatchObject({ problem: { status: 422, code: 'geo.source.unknown' } });
    await expect(mock.putGeoReference(DISTRICT_ID, point, 7)).rejects.toMatchObject({ problem: { status: 412 } });
  });

  it('el analista de datos maestros (geo.maintain) sí puede', async () => {
    const { mock } = setup('ANALISTA_DATOS_MAESTROS');
    await expect(mock.putGeoReference(DISTRICT_ID, point, 1)).resolves.toEqual({ version: 2 });
  });
});

describe('CO-06: cambiar la escalera con niveles en uso', () => {
  it('recodificar el sistema de códigos de un nivel con lugares responde 409 geo.country.level_in_use', async () => {
    const { mock } = setup();
    const schema = await mock.getTerritorialSchema('PE');
    const levels = inputLevels(schema, 3, { canonicalSchemeCode: 'UBIGEO-SUNAT' });
    await expect(mock.changeTerritorialSchema('PE', { levels, usesPostalCode: schema.usesPostalCode, postalCodePattern: schema.postalCodePattern }, schema.version)).rejects.toMatchObject({ problem: { status: 409, code: 'geo.country.level_in_use' } });
  });

  it('cambiar solo la etiqueta de un nivel con lugares es válido y sube la versión', async () => {
    const { mock } = setup();
    const schema = await mock.getTerritorialSchema('PE');
    const levels = inputLevels(schema, 3, { localLabel: 'Distrito municipal' });
    await expect(mock.changeTerritorialSchema('PE', { levels, usesPostalCode: schema.usesPostalCode, postalCodePattern: schema.postalCodePattern }, schema.version)).resolves.toEqual({ version: schema.version + 1 });
    expect((await mock.getTerritorialSchema('PE')).levels[2]?.localLabel).toBe('Distrito municipal');
  });
});
