import { MdmProblemError, type CountryRegionInput } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { COUNTRY_REGIONS, CURRENCIES } from './regional-seed.ts';
import { MockMdmGateway } from './mock-gateway.ts';

const approver = () => new MockMdmGateway({ latencyMs: 0, role: 'RESPONSABLE_MDM' });
const MEXICO: CountryRegionInput = { currencyCodes: ['MXN', 'USD'], timeZones: ['America/Mexico_City'], formatLocale: 'es-MX', measurementSystem: 'metric', weekStart: 7, clockCycle: 'h12' };

async function codeOf(operation: Promise<unknown>): Promise<string | null> {
  try {
    await operation;
    return null;
  } catch (error: unknown) {
    return error instanceof MdmProblemError ? error.problem.code : 'otro';
  }
}

describe('MDM multipaís (D-068)', () => {
  it('sirve las monedas activas, y las inactivas solo si se piden', async () => {
    const gateway = approver();
    const active = await gateway.listCurrencies({ includeInactive: false });
    const all = await gateway.listCurrencies({ includeInactive: true });
    expect(active.items.every((item) => item.isActive)).toBe(true);
    expect(all.items).toHaveLength(CURRENCIES.length);
    expect(all.items.find((item) => item.code === 'CLP')?.minorUnits).toBe(0);
  });

  it('la carga inicial solo usa monedas del maestro y zonas y formatos que existen', () => {
    const known = new Set(CURRENCIES.map((item) => item.code));
    for (const region of Object.values(COUNTRY_REGIONS)) {
      expect(region.currencyCodes.every((code) => known.has(code))).toBe(true);
      for (const timeZone of region.timeZones) expect(() => new Intl.DateTimeFormat(region.formatLocale, { timeZone })).not.toThrow();
    }
  });

  it('cambia lo regional con la versión que se leyó, y rechaza una versión vieja', async () => {
    const gateway = approver();
    const before = (await gateway.getCountry('PE')).region;
    expect(before?.currencyCodes).toEqual(['PEN', 'USD']);
    const { version, createdAt, createdBy, updatedAt, updatedBy, ...input } = before!;
    expect([createdAt, createdBy, updatedAt, updatedBy]).toHaveLength(4);
    await gateway.saveCountryRegion('PE', { ...input, currencyCodes: ['PEN'] }, version);
    expect((await gateway.getCountry('PE')).region).toMatchObject({ currencyCodes: ['PEN'], version: version + 1 });
    expect(await codeOf(gateway.saveCountryRegion('PE', input, version))).toBe('precondition.failed');
  });

  it('un país sin declarar se declara una vez, y rechaza una moneda o una zona que no existen', async () => {
    const gateway = approver();
    const created = await gateway.registerCountry({ alpha2: 'MX', alpha3: 'MEX', numeric: '484', officialName: 'México', englishName: 'Mexico', validFrom: null, sourceCode: 'ISO', sourceVersion: null });
    expect(created.version).toBe(1);
    expect((await gateway.getCountry('MX')).region).toBeNull();
    expect(await codeOf(gateway.saveCountryRegion('MX', { ...MEXICO, currencyCodes: ['XXZ'] }, null))).toBe('validation.failed');
    expect(await codeOf(gateway.saveCountryRegion('MX', { ...MEXICO, timeZones: ['America/Nowhere'] }, null))).toBe('validation.failed');
    await gateway.saveCountryRegion('MX', MEXICO, null);
    expect((await gateway.getCountry('MX')).region).toMatchObject({ ...MEXICO, version: 1 });
    expect(await codeOf(gateway.saveCountryRegion('MX', MEXICO, null))).toBe('precondition.failed');
  });

  it('solo lo cambia quien aprueba en Geografía', async () => {
    const reader = new MockMdmGateway({ latencyMs: 0, role: 'CONSULTOR' });
    expect(await codeOf(reader.saveCountryRegion('PE', MEXICO, 1))).not.toBeNull();
  });
});
