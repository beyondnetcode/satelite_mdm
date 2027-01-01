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

  it('una moneda se registra, se corrige, se desactiva y se reactiva', async () => {
    const gateway = approver();
    const pound = { numericCode: '826', name: ' Libra ', minorUnits: 2 };
    expect(await gateway.registerCurrency({ code: 'GBP', ...pound })).toEqual({ code: 'GBP', version: 1 });
    await gateway.changeCurrency('GBP', { ...pound, name: 'Libra esterlina' }, 1);
    await gateway.deactivateCurrency('GBP', 2);
    expect(await codeOf(gateway.saveCountrySettings('MX', { ...MEXICO, currencyCodes: ['GBP'] }, null))).toBe('validation.failed');
    expect(await codeOf(gateway.deactivateCurrency('GBP', 3))).toBe('currency.already_inactive');
    await gateway.activateCurrency('GBP', 3);
    expect(await codeOf(gateway.activateCurrency('GBP', 4))).toBe('currency.already_active');
    const { items } = await gateway.listCurrencies({ includeInactive: false });
    expect(items.find((item) => item.code === 'GBP')).toEqual({ code: 'GBP', numericCode: '826', name: 'Libra esterlina', minorUnits: 2, isActive: true, version: 4 });
  });

  it('cada error de una moneda, en el orden de la API', async () => {
    const gateway = approver();
    const pound = { code: 'GBP', numericCode: '826', name: 'Libra', minorUnits: 2 };
    for (const broken of [{ code: 'gbp' }, { numericCode: '82' }, { name: ' ' }, { name: 'x'.repeat(201) }, { minorUnits: 5 }]) {
      expect(await codeOf(gateway.registerCurrency({ ...pound, ...broken }))).toBe('validation.failed');
    }
    expect(await codeOf(gateway.registerCurrency({ ...pound, code: 'PAB' }))).toBe('currency.code_not_unique');
    expect(await codeOf(gateway.registerCurrency({ ...pound, numericCode: '604' }))).toBe('currency.numeric_code_not_unique');
    expect(await codeOf(gateway.changeCurrency('GBP', pound, 1))).toBe('common.not_found');
    expect(await codeOf(gateway.changeCurrency('JPY', { ...pound, numericCode: '604' }, 9))).toBe('precondition.failed');
    expect(await codeOf(gateway.changeCurrency('JPY', { ...pound, numericCode: '604' }, 1))).toBe('currency.numeric_code_not_unique');
    expect(await codeOf(gateway.deactivateCurrency('PEN', 1))).toBe('currency.in_use');
  });

  it('tiene su propio permiso: ni quien consulta ni quien aprueba en Geografía la cambian', async () => {
    for (const role of ['CONSULTOR', 'RESPONSABLE_GEOGRAFIA'] as const) {
      expect(await codeOf(new MockMdmGateway({ latencyMs: 0, role }).saveCountrySettings('PE', MEXICO, 1))).toBe('auth.forbidden');
      expect(await codeOf(new MockMdmGateway({ latencyMs: 0, role }).deactivateCurrency('JPY', 1))).toBe('auth.forbidden');
    }
  });
});
