import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { seedDate } from './seed-dates.ts';
import { SERVICE_IDS } from './service-seed.ts';
import { MdmMockStore } from './store.ts';

/*
 * Lo «programado» de los datos de ejemplo sigue por empezar sea cual sea el día en que se abre la demostración (G-799): con las
 * fechas fijas de antes, los de 2027 y 2028 fallan.
 */

const scheduledRoles = (store: MdmMockStore, today: string): string[] =>
  [...store.parties.values()].flatMap((party) => party.roles.filter((role) => role.validFrom > today).map((role) => `${party.code}/${role.roleTypeCode}`));

describe.each(['2026-10-24', '2026-12-31', '2027-01-01', '2027-12-31', '2028-02-29'])('la semilla abierta el %s', (today) => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(`${today}T17:00:00Z`), toFake: ['Date'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const open = () => {
    const store = new MdmMockStore();
    return { store, api: new MockMdmGateway({ store, clock: fixedClock(today) }) };
  };
  const partyIdOf = (store: MdmMockStore, code: string): string => [...store.parties.values()].find((party) => party.code === code)?.id ?? '';

  it('trae roles y una relación por empezar, y la relación empieza con el rol de su agente', () => {
    const { store } = open();
    expect(scheduledRoles(store, today)).toEqual(
      expect.arrayContaining(['CORPORACION-PACIFICO-SUR/EXPORTER', 'TRANSPORTES-PACIFICO-SUR/CUSTOMER', 'ADUANAS-PUERTO-PAITA/CUSTOMS_BROKER']),
    );
    const agent = store.parties.get(partyIdOf(store, 'ADUANAS-PUERTO-PAITA'));
    const relationship = [...store.relationships.values()].find((item) => item.fromPartyId === agent?.id && item.toPartyId === partyIdOf(store, 'REFRIGERADOS-COSTA-NORTE'));
    expect(relationship?.validFrom).toBe(agent?.roles.at(-1)?.validFrom);
    expect((relationship?.validFrom ?? '') > today).toBe(true);
  });

  it('trae una unidad de negocio programada y, desde el mismo día, los servicios que la usan', async () => {
    const { store, api } = open();
    const [unit, ...others] = await api.listPartyBusinessUnits(partyIdOf(store, 'UNILOG'), { status: 'scheduled', asOf: null });
    expect(unit).toMatchObject({ businessUnitCode: 'DEPOT' });
    expect(others).toEqual([]);
    for (const service of [SERVICE_IDS.storage, SERVICE_IDS.cubicStorage]) {
      const { items } = await api.listServiceUsageAssignments(service, 'SALE', { status: 'scheduled', asOf: null });
      expect(items.map((item) => item.validFrom)).toEqual([unit?.validFrom]);
    }
  });

  it('trae un servicio que aún no rige y otro que se ofrecerá desde una unidad vigente', async () => {
    const { api } = open();
    const future = await api.getService(SERVICE_IDS.future);
    expect((future.validFrom ?? '') > today).toBe(true);
    expect(future.usages[0]?.taxTreatments[0]?.validFrom).toBe(future.validFrom);
    expect((await api.listServiceUsageAssignments(SERVICE_IDS.billOfLading, 'SALE', { status: 'scheduled', asOf: null })).items).toHaveLength(1);
  });

  it('la fecha cae en un día 1 con al menos un mes de margen', () => {
    const start = seedDate({ startsInMonths: 1 });
    expect(start.endsWith('-01')).toBe(true);
    expect(start > addDays(today, 27)).toBe(true);
  });
});

it('una fecha fija de la semilla se guarda tal cual', () => {
  expect(seedDate('2024-03-01')).toBe('2024-03-01');
});
