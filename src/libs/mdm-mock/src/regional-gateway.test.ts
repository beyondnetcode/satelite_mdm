import { MdmProblemError, type CountrySettingsInput } from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { COUNTRY_SETTINGS, CURRENCIES } from './regional-seed.ts';
import { MockMdmGateway } from './mock-gateway.ts';

const approver = () => new MockMdmGateway({ latencyMs: 0, role: 'RESPONSABLE_MDM' });
const MEXICO: CountrySettingsInput = { currencyCodes: ['MXN', 'USD'], timeZones: ['America/Mexico_City'], formatLocale: 'es-MX', measurementSystem: 'metric', weekStart: 7, clockCycle: 'h12' };

async function codeOf(operation: Promise<unknown>): Promise<string | null> {
  try {
    await operation;
    return null;
  } catch (error: unknown) {
    return error instanceof MdmProblemError ? error.problem.code : 'otro';
  }
}

describe('Configuración regional por país y monedas (API-MDM-006)', () => {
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
    for (const region of Object.values(COUNTRY_SETTINGS)) {
      expect(region.currencyCodes.every((code) => known.has(code))).toBe(true);
      for (const timeZone of region.timeZones) expect(() => new Intl.DateTimeFormat(region.formatLocale, { timeZone })).not.toThrow();
    }
  });

  it('cambia lo regional con la versión que se leyó, y rechaza una versión vieja', async () => {
    const gateway = approver();
    const before = await gateway.getCountrySettings('PE');
    expect(before.currencyCodes).toEqual(['PEN', 'USD']);
    const { version, countryCode, createdAt, createdBy, updatedAt, updatedBy, ...input } = before;
    expect([countryCode, createdAt, createdBy, updatedAt, updatedBy]).toHaveLength(5);
    await gateway.saveCountrySettings('PE', { ...input, currencyCodes: ['PEN'] }, version);
    expect(await gateway.getCountrySettings('PE')).toMatchObject({ currencyCodes: ['PEN'], version: version + 1 });
    expect(await codeOf(gateway.saveCountrySettings('PE', input, version))).toBe('precondition.failed');
  });

  it('un país sin declarar se declara una vez, y rechaza una moneda o una zona que no existen', async () => {
    const gateway = approver();
    // Geografía no lo tiene cargado, y no hace falta: basta con que ISO 3166-1 lo reconozca.
    await expect(gateway.getCountry('MX')).rejects.toThrow();
    expect(await codeOf(gateway.getCountrySettings('MX'))).toBe('common.not_found');
    expect(await codeOf(gateway.saveCountrySettings('XX', MEXICO, null))).toBe('common.not_found');
    expect(await codeOf(gateway.saveCountrySettings('MX', { ...MEXICO, currencyCodes: ['XXZ'] }, null))).toBe('validation.failed');
    expect(await codeOf(gateway.saveCountrySettings('MX', { ...MEXICO, timeZones: ['America/Nowhere'] }, null))).toBe('validation.failed');
    await gateway.saveCountrySettings('MX', MEXICO, null);
    expect(await gateway.getCountrySettings('MX')).toMatchObject({ ...MEXICO, version: 1 });
    expect(await codeOf(gateway.saveCountrySettings('MX', MEXICO, null))).toBe('precondition.failed');
  });

  it('tiene su propio permiso: ni quien consulta ni quien aprueba en Geografía la cambian', async () => {
    for (const role of ['CONSULTOR', 'RESPONSABLE_GEOGRAFIA'] as const) {
      expect(await codeOf(new MockMdmGateway({ latencyMs: 0, role }).saveCountrySettings('PE', MEXICO, 1))).toBe('auth.forbidden');
    }
  });
});
