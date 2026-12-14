import { describe, expect, it } from 'vitest';
import { parseCodeScheme, parseSource, withResponseValidation, type CodeSchemeInput } from '@mdm/contracts';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

function gateway(store = new MdmMockStore(), role: ConstructorParameters<typeof MockMdmGateway>[0] = {}) {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock('2026-11-04'), actor: 'geo.test', ...role }));
}

const ARGENTINA: CodeSchemeInput = {
  name: 'Código INDEC',
  authority: 'INDEC',
  countryCode: 'AR',
  appliesTo: ['AdministrativeDivision'],
  valuePattern: '^[0-9]{2,5}$',
  maxLength: 5,
  prefixRule: 'ParentValue',
  isCanonical: false,
  defaultSourceCode: 'ISO',
};

describe('MockMdmGateway — esquemas de código (SC-02 a SC-06)', () => {
  it('da de alta un esquema de país registrado, lo lee (SC-03) y lo lista con los inactivos', async () => {
    const mock = gateway();
    await expect(mock.registerCodeScheme({ ...ARGENTINA, code: 'AR-INDEC' })).resolves.toMatchObject({ version: 1 });
    const scheme = await mock.getCodeScheme('AR-INDEC');
    expect(parseCodeScheme(scheme, '$').ok).toBe(true);
    expect(scheme).toMatchObject({ code: 'AR-INDEC', countryCode: 'AR', isActive: true, codeCount: 0, description: null, version: 1 });
    await mock.deactivateCodeScheme('AR-INDEC', { reason: 'Prueba' }, 1);
    const active = await mock.listCodeSchemes({ countryCode: null, appliesTo: null, includeInactive: false });
    const all = await mock.listCodeSchemes({ countryCode: null, appliesTo: null, includeInactive: true });
    expect(active.items.map((item) => item.code)).not.toContain('AR-INDEC');
    expect(all.items.find((item) => item.code === 'AR-INDEC')).toMatchObject({ isActive: false, version: 2 });
  });

  it('evalúa como mdm-api: código mal formado 422, fuente y país desconocidos 422, código repetido 409', async () => {
    const mock = gateway();
    await expect(mock.registerCodeScheme({ ...ARGENTINA, code: 'ar_indec' })).rejects.toMatchObject({ problem: { status: 422, code: 'geo.scheme.code_invalid' } });
    await expect(mock.registerCodeScheme({ ...ARGENTINA, code: 'AR-X', defaultSourceCode: 'NADIE' })).rejects.toMatchObject({ problem: { status: 422, code: 'geo.source.unknown' } });
    await expect(mock.registerCodeScheme({ ...ARGENTINA, code: 'XX-X', countryCode: 'XX' })).rejects.toMatchObject({ problem: { status: 422, code: 'geo.scheme.country_unknown' } });
    await expect(mock.registerCodeScheme({ ...ARGENTINA, code: 'UBIGEO-INEI' })).rejects.toMatchObject({ problem: { status: 409, code: 'geo.scheme.code_duplicate' } });
    await expect(mock.registerCodeScheme({ ...ARGENTINA, code: 'AR-Y', valuePattern: '([' })).rejects.toMatchObject({ problem: { status: 400, code: 'validation.failed' } });
    await expect(mock.registerCodeScheme({ ...ARGENTINA, code: 'AR-Y', appliesTo: [] })).rejects.toMatchObject({ problem: { status: 400, code: 'validation.failed' } });
  });

  it('SC-04: con códigos, el patrón no cambia y la longitud no baja (409 geo.scheme.in_use); el nombre sí; versión vieja 412', async () => {
    const mock = gateway();
    const ubigeo = await mock.getCodeScheme('UBIGEO-INEI');
    expect(ubigeo.codeCount).toBeGreaterThan(0);
    const input: CodeSchemeInput = {
      name: ubigeo.name,
      authority: ubigeo.authority,
      countryCode: ubigeo.countryCode,
      appliesTo: ubigeo.appliesTo,
      valuePattern: ubigeo.valuePattern,
      maxLength: ubigeo.maxLength,
      prefixRule: ubigeo.prefixRule,
      isCanonical: ubigeo.isCanonical,
      defaultSourceCode: ubigeo.defaultSourceCode,
    };
    await expect(mock.updateCodeScheme('UBIGEO-INEI', { ...input, valuePattern: '^[0-9]{6}$' }, ubigeo.version)).rejects.toMatchObject({ problem: { status: 409, code: 'geo.scheme.in_use' } });
    await expect(mock.updateCodeScheme('UBIGEO-INEI', { ...input, maxLength: 4 }, ubigeo.version)).rejects.toMatchObject({ problem: { status: 409, code: 'geo.scheme.in_use' } });
    await expect(mock.updateCodeScheme('UBIGEO-INEI', { ...input, name: 'Ubigeo del INEI', maxLength: 8 }, ubigeo.version)).resolves.toEqual({ version: ubigeo.version + 1 });
    await expect(mock.updateCodeScheme('UBIGEO-INEI', input, ubigeo.version)).rejects.toMatchObject({ problem: { status: 412 } });
    await expect(mock.getCodeScheme('NADA')).rejects.toMatchObject({ problem: { status: 404 } });
  });

  it('SC-04 a SC-06: el esquema del sistema MDM-INTERNAL no se edita ni cambia de estado (422 geo.scheme.system_managed, D-1044)', async () => {
    const mock = gateway();
    const internal = await mock.getCodeScheme('MDM-INTERNAL');
    const input: CodeSchemeInput = {
      name: 'Otro nombre',
      authority: internal.authority,
      countryCode: internal.countryCode,
      appliesTo: internal.appliesTo,
      valuePattern: internal.valuePattern,
      maxLength: internal.maxLength,
      prefixRule: internal.prefixRule,
      isCanonical: internal.isCanonical,
      defaultSourceCode: internal.defaultSourceCode,
    };
    const systemManaged = { problem: { status: 422, code: 'geo.scheme.system_managed' } };
    await expect(mock.updateCodeScheme('MDM-INTERNAL', input, internal.version)).rejects.toMatchObject(systemManaged);
    await expect(mock.deactivateCodeScheme('MDM-INTERNAL', { reason: null }, internal.version)).rejects.toMatchObject(systemManaged);
    await expect(mock.activateCodeScheme('MDM-INTERNAL', { reason: null }, internal.version)).rejects.toMatchObject(systemManaged);
    expect(await mock.getCodeScheme('MDM-INTERNAL')).toMatchObject({ isActive: true, version: internal.version, name: internal.name });
  });

  it('SC-05 y SC-06: la transición inválida es 409 y la escritura la niega a quien solo consulta (403)', async () => {
    const store = new MdmMockStore();
    const mock = gateway(store);
    await expect(mock.activateCodeScheme('UN-LOCODE', { reason: null }, 1)).rejects.toMatchObject({ problem: { status: 409, code: 'geo.scheme.already_active' } });
    await expect(gateway(store, { role: 'CONSULTOR' }).deactivateCodeScheme('UN-LOCODE', { reason: null }, 1)).rejects.toMatchObject({ problem: { status: 403 } });
    await expect(gateway(store, { role: 'RESPONSABLE_MDM' }).deactivateCodeScheme('UN-LOCODE', { reason: null }, 1)).resolves.toEqual({ version: 2 });
  });
});

describe('MockMdmGateway — fuentes y licencias (SL-02 a SL-04)', () => {
  it('la fuente nace InternalOnly; pasar a redistribuible exige fecha y evidencia (422); con ellas sube la versión', async () => {
    const mock = gateway();
    await mock.registerSource({ code: 'INDEC', authority: 'Instituto Nacional de Estadística y Censos', licenseName: 'Uso interno', licenseUrl: null, attributionText: null });
    const source = await mock.getSource('INDEC');
    expect(parseSource(source, '$').ok).toBe(true);
    expect(source).toMatchObject({ redistribution: 'InternalOnly', confirmedOn: null, version: 1 });
    const license = { licenseName: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', redistribution: 'RedistributableWithAttribution' as const, attributionText: 'Fuente: INDEC', confirmedOn: null, evidenceRef: null };
    await expect(mock.updateSourceLicense('INDEC', license, 1)).rejects.toMatchObject({ problem: { status: 422, code: 'geo.source.evidence_required' } });
    await expect(mock.updateSourceLicense('INDEC', { ...license, confirmedOn: '2026-11-03', evidenceRef: 'Correo del 2026-11-03' }, 1)).resolves.toEqual({ version: 2 });
    await expect(mock.updateSourceLicense('INDEC', { ...license, confirmedOn: '2026-11-03', evidenceRef: 'x' }, 1)).rejects.toMatchObject({ problem: { status: 412 } });
    expect(await mock.getSource('INDEC')).toMatchObject({ redistribution: 'RedistributableWithAttribution', confirmedOn: '2026-11-03', version: 2 });
  });

  it('código repetido 409, código mal formado y URL que no es absoluta 400', async () => {
    const mock = gateway();
    const base = { code: 'INEI', authority: 'INEI', licenseName: 'Uso interno', licenseUrl: null, attributionText: null };
    await expect(mock.registerSource(base)).rejects.toMatchObject({ problem: { status: 409, code: 'geo.source.code_duplicate' } });
    await expect(mock.registerSource({ ...base, code: 'inei-2' })).rejects.toMatchObject({ problem: { status: 400 } });
    await expect(mock.registerSource({ ...base, code: 'NUEVA', licenseUrl: 'licencia.html' })).rejects.toMatchObject({ problem: { status: 400 } });
  });
});

describe('MockMdmGateway — nombre del país (CO-04)', () => {
  it('cambia el nombre oficial y el inglés con la versión del lugar país; la ficha y la lista los publican; versión vieja 412', async () => {
    const mock = gateway();
    const chile = await mock.getCountry('CL');
    await expect(mock.updateCountry('CL', { officialName: 'República de Chile', englishName: 'Chile' }, chile.version)).resolves.toEqual({ version: chile.version + 1 });
    expect(await mock.getCountry('CL')).toMatchObject({ officialName: 'República de Chile', englishName: 'Chile', version: chile.version + 1 });
    await expect(mock.updateCountry('CL', { officialName: 'Chile', englishName: null }, chile.version)).rejects.toMatchObject({ problem: { status: 412 } });
    await expect(mock.updateCountry('CL', { officialName: '  ', englishName: null }, chile.version + 1)).rejects.toMatchObject({ problem: { status: 400 } });
    await expect(mock.updateCountry('ZZ', { officialName: 'Nadie', englishName: null }, 1)).rejects.toMatchObject({ problem: { status: 404 } });
  });
});
