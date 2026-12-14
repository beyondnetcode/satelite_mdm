import {
  MdmProblemError,
  catalogOf,
  parseIdentifierScheme,
  parseOrNull,
  withResponseValidation,
  type CreateIdentifierSchemeRequest,
  type IdentifierSchemeInput,
  type MdmErrorCode,
  type MdmGateway,
  type MdmRole,
} from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { MdmMockStore } from './store.ts';

/** Catálogo de esquemas de identificador, «tipos de documento» (C-14 a C-17, §3.8, 0.7.0), y su uso al registrar. */

function gateway(role: MdmRole | null = null, store = new MdmMockStore()): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock('2026-10-28'), actor: 'prueba', role }));
}

async function expectProblem(promise: Promise<unknown>, status: number, code: MdmErrorCode): Promise<void> {
  const error: unknown = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(MdmProblemError);
  if (error instanceof MdmProblemError) expect({ status: error.problem.status, code: error.problem.code }).toEqual({ status, code });
}

const ALL = { countryCode: null, partyType: null, includeInactive: true } as const;

const CUIT: IdentifierSchemeInput = {
  name: 'Clave Única de Identificación Tributaria',
  issuingAuthority: 'AFIP',
  pattern: '^[0-9]{11}$',
  minLength: 11,
  maxLength: 11,
  isFiscal: true,
  allowedPartyTypes: ['ORGANIZATION'],
  formatHint: '11 dígitos, sin guiones',
  example: '30-12345678-9',
  iso6523Icd: null,
};
const CREATE: CreateIdentifierSchemeRequest = { ...CUIT, code: 'ar-cuit', countryCode: 'AR' };

describe('C-01: lectura del catálogo administrable', () => {
  it('trae los siete sembrados (dos del catálogo 06 de SUNAT) con longitud, versión 1 y auditoría, cumpliendo el contrato', async () => {
    const page = await gateway().listIdentifierSchemes(ALL);
    expect(parseOrNull(catalogOf(parseIdentifierScheme), page)).not.toBeNull();
    expect(page.items.map((item) => item.code)).toEqual(['CL-RUT', 'EC-RUC', 'PE-CDI', 'PE-CE', 'PE-DNI', 'PE-PARTIDA', 'PE-RUC']);
    expect(page.items.find((item) => item.code === 'PE-CE')).toMatchObject({ pattern: null, minLength: 1, maxLength: 50, allowedPartyTypes: ['PERSON'] });
    expect(page.items.find((item) => item.code === 'CL-RUT')).toMatchObject({ minLength: 8, maxLength: 9, version: 1, createdBy: 'carga-inicial' });
    expect(page.items.find((item) => item.code === 'PE-RUC')).toMatchObject({ minLength: 11, maxLength: 11, isFiscal: true });
  });

  it('filtra por país, tipo de parte y estado', async () => {
    const api = gateway();
    expect((await api.listIdentifierSchemes({ countryCode: 'PE', partyType: 'ORGANIZATION', includeInactive: false })).items.map((item) => item.code)).toEqual(['PE-PARTIDA', 'PE-RUC']);
    expect((await api.listIdentifierSchemes({ countryCode: null, partyType: null, includeInactive: false })).items.some((item) => item.code === 'EC-RUC')).toBe(false);
  });
});

describe('C-14: alta', () => {
  it('normaliza el código y el ejemplo, nace activo en versión 1 y se lee de vuelta', async () => {
    const api = gateway();
    await expect(api.createIdentifierScheme(CREATE)).resolves.toEqual({ code: 'AR-CUIT', version: 1 });
    const created = (await api.listIdentifierSchemes(ALL)).items.find((item) => item.code === 'AR-CUIT');
    expect(created).toMatchObject({ countryCode: 'AR', isActive: true, version: 1, createdBy: 'prueba', example: '30123456789', pattern: '^[0-9]{11}$' });
  });

  it('admite un esquema sin patrón: solo la longitud', async () => {
    const api = gateway();
    await api.createIdentifierScheme({ ...CREATE, code: 'AR-LIBRE', pattern: null, minLength: 3, maxLength: 5, example: null });
    const organization = {
      type: 'ORGANIZATION' as const,
      code: 'ACME_AR',
      legalName: 'ACME ARGENTINA S.A.',
      tradeName: null,
      roles: [],
    };
    await expectProblem(api.registerParty({ ...organization, primaryIdentifier: { countryCode: 'AR', schemeCode: 'AR-LIBRE', value: 'AB', validFrom: null } }), 422, 'party.identifier.invalid_format');
    await expect(api.registerParty({ ...organization, primaryIdentifier: { countryCode: 'AR', schemeCode: 'AR-LIBRE', value: 'AB-CD', validFrom: null } })).resolves.toMatchObject({ version: 1 });
  });

  it('rechaza con 422 el código sin país, el país desconocido, el patrón, la longitud y el ejemplo', async () => {
    const api = gateway();
    await expectProblem(api.createIdentifierScheme({ ...CREATE, code: 'CUIT' }), 422, 'identifier_scheme.code_invalid');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, code: 'PE-CUIT' }), 422, 'identifier_scheme.code_invalid');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, code: 'ZZ-X', countryCode: 'ZZ' }), 422, 'identifier_scheme.country_unknown');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, pattern: '[0-9]+' }), 422, 'identifier_scheme.pattern_invalid');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, pattern: '^(?=a)a$' }), 422, 'identifier_scheme.pattern_invalid');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, minLength: 12 }), 422, 'identifier_scheme.length_invalid');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, maxLength: 51 }), 422, 'identifier_scheme.length_invalid');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, example: '123' }), 422, 'identifier_scheme.example_invalid');
  });

  it('el 400 va antes que el 422: nombre vacío, tipos de parte vacíos o longitud que no es número', async () => {
    const api = gateway();
    await expectProblem(api.createIdentifierScheme({ ...CREATE, name: ' ' }), 400, 'validation.failed');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, allowedPartyTypes: [] }), 400, 'validation.failed');
    // Aserción justificada: simula un cuerpo mal formado que el tipo no deja escribir.
    await expectProblem(api.createIdentifierScheme({ ...CREATE, minLength: 'x' as unknown as number }), 400, 'validation.failed');
  });

  it('el código no se reutiliza, ni el de un esquema sembrado o desactivado', async () => {
    const api = gateway();
    await api.createIdentifierScheme(CREATE);
    await expectProblem(api.createIdentifierScheme(CREATE), 409, 'identifier_scheme.code_duplicate');
    await expectProblem(api.createIdentifierScheme({ ...CREATE, code: 'EC-RUC', countryCode: 'EC' }), 409, 'identifier_scheme.code_duplicate');
  });
});

describe('C-15: edición', () => {
  it('cambia los datos, sube la versión y exige If-Match; el código y el país no cambian', async () => {
    const api = gateway();
    await api.createIdentifierScheme(CREATE);
    await expect(api.changeIdentifierScheme('AR-CUIT', { ...CUIT, name: 'CUIT', pattern: null, example: null }, 1)).resolves.toEqual({ version: 2 });
    await expectProblem(api.changeIdentifierScheme('AR-CUIT', CUIT, 1), 412, 'precondition.failed');
    await expectProblem(api.changeIdentifierScheme('AR-NADA', CUIT, 1), 404, 'common.not_found');
    const changed = (await api.listIdentifierSchemes(ALL)).items.find((item) => item.code === 'AR-CUIT');
    expect(changed).toMatchObject({ name: 'CUIT', pattern: null, countryCode: 'AR', version: 2, updatedBy: 'prueba' });
  });

  it('con documentos registrados no cambia el patrón, la longitud ni lo fiscal, ni quita tipos; los textos sí', async () => {
    const api = gateway();
    const ruc = (await api.listIdentifierSchemes(ALL)).items.find((item) => item.code === 'PE-RUC');
    if (ruc === undefined) throw new Error('Sin PE-RUC');
    const same: IdentifierSchemeInput = {
      name: ruc.name,
      issuingAuthority: ruc.issuingAuthority,
      pattern: ruc.pattern,
      minLength: ruc.minLength,
      maxLength: ruc.maxLength,
      isFiscal: ruc.isFiscal,
      allowedPartyTypes: ruc.allowedPartyTypes,
      formatHint: ruc.formatHint,
      example: ruc.example,
      iso6523Icd: ruc.iso6523Icd,
    };
    await expectProblem(api.changeIdentifierScheme('PE-RUC', { ...same, pattern: '^[0-9]{11,12}$' }, 1), 409, 'identifier_scheme.in_use');
    await expectProblem(api.changeIdentifierScheme('PE-RUC', { ...same, isFiscal: false }, 1), 409, 'identifier_scheme.in_use');
    await expectProblem(api.changeIdentifierScheme('PE-RUC', { ...same, allowedPartyTypes: ['PERSON'] }, 1), 409, 'identifier_scheme.in_use');
    await expect(api.changeIdentifierScheme('PE-RUC', { ...same, formatHint: '11 dígitos', example: '20100412447' }, 1)).resolves.toEqual({ version: 2 });
  });
});

describe('C-16 y C-17: desactivar y reactivar', () => {
  it('son reversibles, exigen If-Match y no se repiten', async () => {
    const api = gateway();
    await api.createIdentifierScheme(CREATE);
    await expect(api.deactivateIdentifierScheme('AR-CUIT', 1)).resolves.toEqual({ version: 2 });
    await expectProblem(api.deactivateIdentifierScheme('AR-CUIT', 1), 412, 'precondition.failed');
    await expectProblem(api.deactivateIdentifierScheme('AR-CUIT', 2), 409, 'identifier_scheme.already_inactive');
    await expect(api.activateIdentifierScheme('AR-CUIT', 2)).resolves.toEqual({ version: 3 });
    await expectProblem(api.activateIdentifierScheme('AR-CUIT', 3), 409, 'identifier_scheme.already_active');
    await expectProblem(api.activateIdentifierScheme('AR-NADA', 1), 404, 'common.not_found');
  });

  it('un esquema desactivado ya no admite documentos nuevos, pero los registrados siguen siendo fiscales', async () => {
    const store = new MdmMockStore();
    const api = gateway(null, store);
    await api.deactivateIdentifierScheme('PE-RUC', 1);
    await expectProblem(
      api.registerParty({ type: 'ORGANIZATION', code: 'NUEVA', legalName: 'NUEVA S.A.C.', tradeName: null, roles: [], primaryIdentifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20101010105', validFrom: null } }),
      422,
      'party.identifier.scheme_unknown',
    );
    expect((await api.listIdentifierSchemes({ countryCode: null, partyType: 'ORGANIZATION', includeInactive: false })).items.some((item) => item.code === 'PE-RUC')).toBe(false);
    expect(store.identifierSchemes.get('PE-RUC')?.isFiscal).toBe(true);
  });
});

describe('autorización supuesta (party.catalog_admin)', () => {
  it('administra el analista y el responsable; el integrador y el consultor leen y reciben 403', async () => {
    await expect(gateway('ANALISTA_DATOS_MAESTROS').createIdentifierScheme(CREATE)).resolves.toMatchObject({ code: 'AR-CUIT' });
    await expect(gateway('RESPONSABLE_MDM').deactivateIdentifierScheme('EC-RUC', 1)).rejects.toBeInstanceOf(MdmProblemError);
    await expectProblem(gateway('INTEGRADOR_ERP').createIdentifierScheme(CREATE), 403, 'auth.forbidden');
    await expectProblem(gateway('CONSULTOR').activateIdentifierScheme('EC-RUC', 1), 403, 'auth.forbidden');
    await expect(gateway('CONSULTOR').listIdentifierSchemes(ALL)).resolves.toHaveProperty('items');
  });
});
