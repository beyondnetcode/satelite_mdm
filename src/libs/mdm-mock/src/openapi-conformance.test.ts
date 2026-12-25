import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AddIdentifierRequest, ClassifyPartyRequest, CreateRoleTypeRequest, PartyQuery, ReasonRequest, RegisterPartyRequest, RoleInput, RoleTypeInput } from '@mdm/contracts';
import { Ajv2020, type ValidateFunction } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { fixedClock } from './clock.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { ORG_PARTY_ID } from './seed.ts';
import { MdmMockStore } from './store.ts';

/**
 * Conformidad simulador/OpenAPI (G-578): las respuestas del simulador, y los cuerpos que se le envían, cumplen los esquemas
 * de `docs/02-diseno/openapi-party-mdm-002.yaml`, la versión que implementa mdm-api y que ya lee `problem-codes.test.ts`
 * (cuál de las dos copias es la fuente sigue abierto en G-711). La conformidad de comportamiento con la API la cubre
 * `conformance.test.ts`; esta cubre la FORMA del documento máquina, que es la fuente del simulador (D-044).
 *
 * El simulador implementa la interfaz `MdmGateway`, no el cable: `toWire` reproduce lo que hace `http-mdm-gateway.ts`
 * entre una y otro (los `null` de los cuerpos no viajan; P-16 llega como `{ items }`). Los errores no se contrastan aquí:
 * el simulador produce el `MdmProblem` ya interpretado, no el `ProblemDetails` del cable.
 */

interface Operation {
  readonly operationId?: string;
  readonly requestBody?: { readonly content?: Record<string, { readonly schema?: unknown }> };
  readonly responses?: Record<string, { readonly $ref?: string; readonly content?: Record<string, { readonly schema?: unknown }> }>;
}

const FILE = resolve(import.meta.dirname, '../../../../docs/02-diseno/openapi-party-mdm-002.yaml');
const DOCUMENT = parse(readFileSync(FILE, 'utf8')) as {
  readonly paths: Record<string, Record<string, Operation>>;
  readonly components: {
    readonly responses: Record<string, { readonly content?: Record<string, { readonly schema?: unknown }> }>;
    readonly schemas: Record<string, { readonly enum?: readonly string[] }>;
  };
};
const ID = 'https://organizacion.local/openapi-party-mdm-002';

// `example`, `discriminator` y `xml` son vocabulario de OpenAPI, no de JSON Schema; int32/int64 son formatos de OpenAPI.
const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false, allowUnionTypes: true });
addFormats(ajv);
ajv.addKeyword('example');
ajv.addFormat('int32', { type: 'number', validate: (value: number) => Number.isInteger(value) && Math.abs(value) <= 2 ** 31 });
ajv.addFormat('int64', { type: 'number', validate: (value: number) => Number.isInteger(value) });
// Las claves de primer nivel del documento no son de JSON Schema: se declaran para que el modo estricto las admita.
ajv.addVocabulary(['openapi', 'info', 'servers', 'security', 'tags', 'paths', 'components', 'webhooks', 'externalDocs']);
ajv.addSchema({ ...DOCUMENT, $id: ID });

function pointer(...segments: readonly string[]): string {
  return segments.map((segment) => segment.replaceAll('~', '~0').replaceAll('/', '~1')).join('/');
}

/** Las referencias internas del documento (`#/components/...`) resuelven contra su `$id`. */
function compile(path: string): ValidateFunction {
  return ajv.compile({ $ref: `${ID}#/${path}` });
}

function findOperation(operationId: string): { readonly path: string; readonly method: string; readonly operation: Operation } {
  for (const [path, item] of Object.entries(DOCUMENT.paths)) {
    for (const [method, operation] of Object.entries(item)) {
      if (typeof operation === 'object' && operation.operationId === operationId) return { path, method, operation };
    }
  }
  throw new Error(`El OpenAPI no declara la operación ${operationId}`);
}

function responseValidator(operationId: string, status: string): ValidateFunction {
  const { path, method, operation } = findOperation(operationId);
  const response = operation.responses?.[status];
  if (response === undefined) throw new Error(`${operationId} no declara la respuesta ${status}`);
  if (response.$ref !== undefined) {
    const name = response.$ref.replace('#/components/responses/', '');
    const media = Object.keys(DOCUMENT.components.responses[name]?.content ?? {})[0];
    if (media === undefined) throw new Error(`${operationId} ${status} no tiene cuerpo`);
    return compile(pointer('components', 'responses', name, 'content', media, 'schema'));
  }
  const media = Object.keys(response.content ?? {})[0];
  if (media === undefined) throw new Error(`${operationId} ${status} no tiene cuerpo`);
  return compile(pointer('paths', path, method, 'responses', status, 'content', media, 'schema'));
}

function requestValidator(operationId: string): ValidateFunction {
  const { path, method, operation } = findOperation(operationId);
  const media = Object.keys(operation.requestBody?.content ?? {})[0];
  if (media === undefined) throw new Error(`${operationId} no declara cuerpo de petición`);
  return compile(pointer('paths', path, method, 'requestBody', 'content', media, 'schema'));
}

/** JSON de red: sin `undefined` ni prototipos, como lo vería el cliente HTTP. */
function wire(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value)) as unknown;
}

/** Como `lean` de `http-mdm-gateway.ts`: los `null` de un cuerpo de petición no viajan. */
function lean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(lean);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, item]) => item !== null)
        .map(([key, item]) => [key, lean(item)]),
    );
  }
  return value;
}

function expectResponse(operationId: string, status: string, body: unknown): void {
  const validate = responseValidator(operationId, status);
  validate(wire(body));
  expect(validate.errors ?? [], `${operationId} ${status}`).toEqual([]);
}

function expectRequest(operationId: string, body: unknown): void {
  const validate = requestValidator(operationId);
  validate(lean(wire(body)));
  expect(validate.errors ?? [], `${operationId} (petición)`).toEqual([]);
}

function gateway(): MockMdmGateway {
  return new MockMdmGateway({ store: new MdmMockStore(), clock: fixedClock('2026-10-24'), actor: 'openapi' });
}

const QUERY: PartyQuery = { search: null, roleTypeCode: null, roleTypeCodes: [], asOf: null, status: null, type: 'ORGANIZATION', identifier: null, sortBy: 'code', sortOrder: 'asc', page: 1, pageSize: 20 };

/** RUC válido por módulo 11 que la semilla no usa. */
const FREE_RUC = '20101010105';

const REGISTRATION: RegisterPartyRequest = {
  type: 'ORGANIZATION',
  code: 'OPENAPI-EMPRESA',
  legalName: 'OPENAPI EMPRESA S.A.C.',
  tradeName: null,
  primaryIdentifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: FREE_RUC, validFrom: null },
  roles: [],
};

describe('OpenAPI de Party: lecturas del simulador', () => {
  it('P-01 y P-03: página (por número y por cursor) y ficha completa de cada Party', async () => {
    const api = gateway();
    const page = await api.listParties(QUERY);
    expectResponse('listParties', '200', page);
    expectResponse('listParties', '200', await api.listPartiesByCursor({ ...QUERY, limit: 50, cursor: null }));
    for (const item of page.items) expectResponse('getParty', '200', await api.getParty(item.id));
  });

  it('E-01, R-01 y X-01: establecimientos, relaciones y referencias externas', async () => {
    const api = gateway();
    // P-16 responde `{ items }`; la interfaz (y el simulador) devuelve la lista sola.
    expectResponse('listEstablishments', '200', { items: await api.listEstablishments(ORG_PARTY_ID, null) });
    expectResponse('listPartyRelationships', '200', await api.listRelationships({ partyId: ORG_PARTY_ID, kindCode: null, currentOnly: false, page: 1, pageSize: 50 }));
    expectResponse('listExternalReferences', '200', await api.listExternalReferences({ partyId: ORG_PARTY_ID, mdmObject: null, externalKey: null, syncStatus: null, page: 1, pageSize: 50 }));
  });

  it('C-01 a C-04: catálogos de esquemas de identificador, tipos de rol, tipos de establecimiento y de relación', async () => {
    const api = gateway();
    expectResponse('listIdentifierSchemes', '200', await api.listIdentifierSchemes({ countryCode: null, partyType: null, includeInactive: true }));
    expectResponse('listPartyRoleTypes', '200', await api.listRoleTypes({ partyType: null, includeInactive: true }));
    expectResponse('listEstablishmentKinds', '200', await api.listEstablishmentKinds());
    expectResponse('listRelationshipKinds', '200', await api.listRelationshipKinds());
    expectResponse('listPartyClassificationSchemes', '200', await api.listClassificationSchemes());
  });
});

describe('OpenAPI de Party: escrituras del simulador', () => {
  it('P-02: el cuerpo del alta y su 201 cumplen el documento', async () => {
    expectRequest('registerParty', REGISTRATION);
    expectResponse('registerParty', '201', await gateway().registerParty(REGISTRATION));
  });

  it('I-01 y L-01: alta de identificador y de rol devuelven CreatedResponse', async () => {
    const api = gateway();
    const created = await api.registerParty(REGISTRATION);
    const identifier: AddIdentifierRequest = { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20525252524', validFrom: null, isPrimary: false, replacesPrimary: false };
    expectRequest('addPartyIdentifier', identifier);
    const added = await api.addIdentifier(created.id, identifier, created.version);
    expectResponse('addPartyIdentifier', '201', added);
    const role: RoleInput = { roleTypeCode: 'CUSTOMER', validFrom: '2026-01-01', validTo: null };
    expectRequest('assignPartyRole', role);
    expectResponse('assignPartyRole', '201', await api.assignRole(created.id, role, added.version));
  });

  it('0.33.0 (D-074): rol por empresa, clasificación, propósito y naturaleza cumplen el documento', async () => {
    const api = gateway();
    const created = await api.registerParty(REGISTRATION);
    const role: RoleInput = { roleTypeCode: 'CUSTOMER', validFrom: null, validTo: null, companyPartyId: ORG_PARTY_ID };
    expectRequest('assignPartyRole', role);
    const assigned = await api.assignRole(created.id, role, created.version);
    const classify: ClassifyPartyRequest = { schemeCode: 'LEGAL_FORM', value: 'PE-SAC', validFrom: null, replacesCurrent: false };
    expectRequest('classifyParty', classify);
    const classified = await api.classifyParty(created.id, classify, assigned.version);
    expectResponse('classifyParty', '201', classified);
    await api.endClassification(created.id, classified.id, { validTo: null, reason: null }, classified.version);
    expectResponse('getParty', '200', await api.getParty(created.id));
    const site = (await api.getParty(ORG_PARTY_ID)).establishments[0];
    if (site?.address === undefined) throw new Error('ORG tiene una sede');
    const { kindCode, name, taxEstablishmentCode, isPrincipal, address, purposes } = site;
    expect(purposes.length).toBeGreaterThan(0);
    expectRequest('changeEstablishment', { kindCode, name, taxEstablishmentCode, isPrincipal, address, purposes });
    expectRequest('createPartyRoleType', { code: 'X_ROLE', name: 'X', allowedPartyTypes: ['ORGANIZATION'], requiresFiscalIdentifier: false, nature: 'TRANSACTIONAL' });
  });

  it('C-05: el cuerpo del alta de un tipo de rol y su 201 cumplen el documento', async () => {
    const request: CreateRoleTypeRequest = { code: 'OPENAPI_ROLE', name: 'Rol OpenAPI', description: null, unEdifact3035Code: 'CN', allowedPartyTypes: ['ORGANIZATION'], requiresFiscalIdentifier: false };
    expectRequest('createPartyRoleType', request);
    expectResponse('createPartyRoleType', '201', await gateway().createRoleType(request));
  });
});

/** Casos compartidos de conformidad simulador/API (`conformance.test.ts`); aquí solo se leen sus resultados esperados. */
interface ConformanceCase {
  readonly id: string;
  readonly steps: ReadonlyArray<{ readonly op: string; readonly expect: { readonly ok?: true; readonly status?: number; readonly code?: string } }>;
}

const CASES = (
  JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../docs/03-construccion/casos-conformidad-mdm.json'), 'utf8')) as {
    readonly cases: readonly ConformanceCase[];
  }
).cases;

/** Operación del gateway → `operationId` del documento, para las escrituras del catálogo de tipos de rol (C-05 a C-08). */
const ROLE_TYPE_WRITES: Readonly<Record<string, string>> = {
  createRoleType: 'createPartyRoleType',
  changeRoleType: 'changePartyRoleType',
  deactivateRoleType: 'deactivatePartyRoleType',
  activateRoleType: 'activatePartyRoleType',
};

/** Enumeración del documento con los códigos admitidos para cada estado de error de negocio. */
const CODE_ENUM: Readonly<Record<number, string>> = { 409: 'ConflictCode', 422: 'UnprocessableCode' };

describe('OpenAPI de Party: escrituras del catálogo de tipos de rol (G-608)', () => {
  it('C-06, C-07 y C-08: los cuerpos de cambio, desactivación y reactivación cumplen el documento', async () => {
    const api = gateway();
    const created = await api.createRoleType({ code: 'OPENAPI_ROLE', name: 'Rol OpenAPI', description: null, unEdifact3035Code: null, allowedPartyTypes: ['ORGANIZATION'], requiresFiscalIdentifier: false });
    const change: RoleTypeInput = { name: 'Rol OpenAPI cambiado', description: 'Cambiado', unEdifact3035Code: 'CN', allowedPartyTypes: ['ORGANIZATION', 'PERSON'], requiresFiscalIdentifier: true };
    expectRequest('changePartyRoleType', change);
    const changed = await api.changeRoleType(created.code, change, created.version);
    // C-07 y C-08 usan el cuerpo opcional `OptionalReason`, declarado por referencia.
    const reason = compile(pointer('components', 'requestBodies', 'OptionalReason', 'content', 'application/json', 'schema'));
    for (const body of [{ reason: 'Ya no se usa' }, { reason: null }] satisfies ReasonRequest[]) {
      reason(lean(wire(body)));
      expect(reason.errors ?? [], 'OptionalReason').toEqual([]);
    }
    const deactivated = await api.deactivateRoleType(created.code, { reason: 'Ya no se usa' }, changed.version);
    await expect(api.activateRoleType(created.code, { reason: null }, deactivated.version)).resolves.toEqual({ version: deactivated.version + 1 });
    expect(reason({ reason: 'x'.repeat(501) })).toBe(false);
  });

  it('cada error que los casos compartidos esperan de C-05 a C-08 lo declara su operación, con un código de su enumeración', () => {
    const steps = CASES.filter((item) => item.id.startsWith('role-type.')).flatMap((item) => item.steps.filter((step) => step.op in ROLE_TYPE_WRITES));
    const operations = new Set(steps.map((step) => step.op));
    expect([...operations].toSorted()).toEqual(Object.keys(ROLE_TYPE_WRITES).toSorted());
    const failures = steps.filter((step) => step.expect.status !== undefined);
    expect(new Set(failures.map((step) => step.expect.status))).toEqual(new Set([400, 404, 409, 412, 422]));
    for (const step of failures) {
      const operationId = ROLE_TYPE_WRITES[step.op] ?? '';
      const status = String(step.expect.status);
      expect(Object.keys(findOperation(operationId).operation.responses ?? {}), `${operationId} declara ${status}`).toContain(status);
      const enumName = CODE_ENUM[step.expect.status ?? 0];
      if (enumName !== undefined) expect(DOCUMENT.components.schemas[enumName]?.enum, `${step.expect.code ?? ''} en ${enumName}`).toContain(step.expect.code);
    }
  });
});

describe('OpenAPI de Party: la propia prueba', () => {
  it('el validador rechaza lo que el documento no admite (control de la propia prueba)', () => {
    const validate = responseValidator('getParty', '200');
    expect(validate({ id: 'no-uuid' })).toBe(false);
    expect(requestValidator('createPartyRoleType')({ code: 'X', name: 'X', allowedPartyTypes: ['ORGANIZATION'], requiresFiscalIdentifier: false, extra: 1 })).toBe(false);
  });
});
