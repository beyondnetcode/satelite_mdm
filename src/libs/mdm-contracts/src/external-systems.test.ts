import { describe, expect, it } from 'vitest';
import {
  activeEntries,
  applicableObjectTypes,
  checkExternalReference,
  isAssignableToBusinessUnit,
  isReconciled,
  isSuiteSystemCode,
  isValidExternalEntryCode,
  isValidExternalSystemCode,
  normalizeAppliesTo,
  normalizeExternalEntryCode,
  normalizeExternalSystemCode,
  parseExternalSystem,
  parseExternalSystemCreatedResponse,
  SUITE_SYSTEM_CODES,
  SUITE_SYSTEM_NAMES,
  type ExternalSystem,
} from './external-systems.ts';
import { parseOrNull } from './parse.ts';
import { parseExternalReference } from './relationships.ts';

const AUDIT = { createdAt: '2026-10-28T15:00:00.000+00:00', createdBy: 'carga-inicial', updatedAt: null, updatedBy: null } as const;

const ERP: ExternalSystem = {
  ...AUDIT,
  id: '3f6c2a1e-9b7d-4e85-a1c0-5d2e8f9a7b31',
  code: 'ERP',
  name: 'ERP corporativo',
  description: null,
  origin: 'GROUP',
  acceptsReferences: true,
  instances: [
    { code: 'PROD', name: 'Producción', isActive: true },
    { code: 'QAS', name: 'Calidad', isActive: false },
  ],
  objectTypes: [
    { code: 'COMPANY', name: 'Empresa', isActive: true, appliesTo: ['PARTY'] },
    { code: 'BRANCH', name: 'Sucursal', isActive: false, appliesTo: ['ESTABLISHMENT'] },
    { code: 'SITE_KEY', name: 'Sede', isActive: true, appliesTo: ['ESTABLISHMENT'] },
    { code: 'SERVICE_KEY', name: 'Servicio', isActive: true, appliesTo: ['SERVICE'] },
  ],
  isActive: true,
  version: 1,
};
const WMS: ExternalSystem = { ...ERP, code: 'WMS', instances: [], objectTypes: [{ code: 'SITE', name: 'Sede', isActive: true, appliesTo: ['ESTABLISHMENT', 'PARTY', 'SERVICE'] }] };
const OFF: ExternalSystem = { ...ERP, code: 'OLD', isActive: false };
const SYSTEMS = [ERP, WMS, OFF];

describe('catálogo de sistemas externos: lectura validada', () => {
  it('acepta la forma del contrato', () => {
    expect(parseOrNull(parseExternalSystem, ERP)).toEqual(ERP);
  });

  it('id (0.25.0, ADR-0296 D4): se lee si viene; ausente, null hasta que mdm-api lo publique; si viene, es un uuid', () => {
    const withoutId: Record<string, unknown> = { ...ERP };
    delete withoutId.id;
    expect(parseOrNull(parseExternalSystem, withoutId)).toMatchObject({ id: null, code: 'ERP' });
    expect(parseOrNull(parseExternalSystem, ERP)).toMatchObject({ id: '3f6c2a1e-9b7d-4e85-a1c0-5d2e8f9a7b31' });
    expect(parseOrNull(parseExternalSystem, { ...ERP, id: 'ERP' })).toBeNull();
  });

  it('procedencia (DA-18): lee INTERNAL, GROUP y CUSTOMER; un EXTERNAL heredado o ausente se lee CUSTOMER (falla cerrado)', () => {
    expect(parseOrNull(parseExternalSystem, { ...ERP, origin: 'INTERNAL' })).toMatchObject({ origin: 'INTERNAL' });
    expect(parseOrNull(parseExternalSystem, { ...ERP, origin: 'CUSTOMER' })).toMatchObject({ origin: 'CUSTOMER' });
    expect(parseOrNull(parseExternalSystem, { ...ERP, origin: 'EXTERNAL' })).toMatchObject({ origin: 'CUSTOMER' });
    expect(parseOrNull(parseExternalSystem, { ...ERP, origin: 'PROPIO' })).toBeNull();
    const withoutOrigin: Record<string, unknown> = { ...ERP };
    delete withoutOrigin.origin;
    expect(parseOrNull(parseExternalSystem, withoutOrigin)).toMatchObject({ origin: 'CUSTOMER' });
  });

  it('acceptsReferences (O-3): se lee; si el servidor no lo emite, admite referencias como antes', () => {
    expect(parseOrNull(parseExternalSystem, { ...ERP, acceptsReferences: false })).toMatchObject({ acceptsReferences: false });
    expect(parseOrNull(parseExternalSystem, { ...ERP, acceptsReferences: 'no' })).toBeNull();
    const without: Record<string, unknown> = { ...ERP };
    delete without.acceptsReferences;
    expect(parseOrNull(parseExternalSystem, without)).toMatchObject({ acceptsReferences: true });
  });

  it('un sistema que no admite referencias no es destino de X-02 ni de S-23, después de system_inactive', () => {
    const closed = { ...ERP, acceptsReferences: false };
    expect(checkExternalReference([closed], 'ERP', 'PROD', { code: 'COMPANY', target: 'PARTY' })).toBe('external_reference.system_not_referenceable');
    expect(checkExternalReference([{ ...closed, isActive: false }], 'ERP', 'PROD', { code: 'COMPANY', target: 'PARTY' })).toBe('external_reference.system_inactive');
  });

  it('solo la suite y el grupo se ofrecen a una unidad de negocio, y solo activos', () => {
    expect(isAssignableToBusinessUnit({ isActive: true, origin: 'GROUP' })).toBe(true);
    expect(isAssignableToBusinessUnit({ isActive: true, origin: 'INTERNAL' })).toBe(true);
    expect(isAssignableToBusinessUnit({ isActive: true, origin: 'CUSTOMER' })).toBe(false);
    expect(isAssignableToBusinessUnit({ isActive: false, origin: 'GROUP' })).toBe(false);
  });

  it('la lista de siglas de la suite son las diez Ratificada del catálogo de sistemas, con su nombre canónico', () => {
    expect([...SUITE_SYSTEM_CODES].toSorted()).toEqual(['CMS', 'CNS', 'DT', 'MDM', 'SIL', 'TMS', 'UMS', 'WMS', 'XMS', 'YMS']);
    expect(Object.keys(SUITE_SYSTEM_NAMES).toSorted()).toEqual([...SUITE_SYSTEM_CODES].toSorted());
    expect(isSuiteSystemCode('CNS')).toBe(true);
    expect(isSuiteSystemCode('ERP')).toBe(false);
  });

  it('exige appliesTo con objetos de MDM en cada tipo de objeto', () => {
    const type = { code: 'COMPANY', name: 'Empresa', isActive: true };
    expect(parseOrNull(parseExternalSystem, { ...ERP, objectTypes: [type] })).toBeNull();
    expect(parseOrNull(parseExternalSystem, { ...ERP, objectTypes: [{ ...type, appliesTo: ['COMPANY'] }] })).toBeNull();
  });

  it('rechaza una instancia sin nombre o con código en minúsculas', () => {
    expect(parseOrNull(parseExternalSystem, { ...ERP, instances: [{ code: 'prod', name: 'x', isActive: true }] })).toBeNull();
    expect(parseOrNull(parseExternalSystem, { ...ERP, instances: [{ code: 'PROD', isActive: true }] })).toBeNull();
  });

  it('valida la respuesta de C-10', () => {
    expect(parseOrNull(parseExternalSystemCreatedResponse, { code: 'WMS', version: 1 })).not.toBeNull();
    expect(parseOrNull(parseExternalSystemCreatedResponse, { code: 'wms', version: 1 })).toBeNull();
  });
});

describe('códigos del catálogo', () => {
  it('normaliza el del sistema (guion a _) y el de una entrada (guion se conserva)', () => {
    expect(normalizeExternalSystemCode(' mi-erp  nuevo ')).toBe('MI_ERP_NUEVO');
    expect(normalizeExternalEntryCode(' prd-100 a ')).toBe('PRD-100_A');
  });

  it('exige letra inicial al sistema y admite dígito inicial y guion a la entrada', () => {
    expect(isValidExternalSystemCode('1ERP')).toBe(false);
    expect(isValidExternalSystemCode('E')).toBe(false);
    expect(isValidExternalSystemCode('ERP')).toBe(true);
    expect(isValidExternalEntryCode('100-A')).toBe(true);
    expect(isValidExternalEntryCode('-A')).toBe(false);
  });
});

describe('regla única de la referencia externa', () => {
  const check = (code: string, instance: string | null, type: string, target: 'PARTY' | 'ESTABLISHMENT' | 'SERVICE' = 'PARTY') =>
    checkExternalReference(SYSTEMS, code, instance, { code: type, target });

  it('admite un trío activo', () => {
    expect(check('ERP', 'PROD', 'COMPANY')).toBeNull();
  });

  it('compara el sistema de forma exacta', () => {
    expect(check('erp', 'PROD', 'COMPANY')).toBe('external_reference.system_unknown');
    expect(check('OLD', 'PROD', 'COMPANY')).toBe('external_reference.system_inactive');
  });

  it('exige instancia si el sistema las declara', () => {
    expect(check('ERP', null, 'COMPANY')).toBe('external_reference.instance_required');
    expect(check('ERP', '', 'COMPANY')).toBe('external_reference.instance_required');
    expect(check('ERP', 'DEV', 'COMPANY')).toBe('external_reference.instance_unknown');
    expect(check('ERP', 'QAS', 'COMPANY')).toBe('external_reference.instance_inactive');
  });

  it('la omite si no las declara, y una informada no existe', () => {
    expect(check('WMS', null, 'SITE')).toBeNull();
    expect(check('WMS', 'X', 'SITE')).toBe('external_reference.instance_unknown');
  });

  it('valida el tipo de objeto', () => {
    expect(check('ERP', 'PROD', 'NADA')).toBe('external_reference.object_type_unknown');
    expect(check('ERP', 'PROD', 'BRANCH')).toBe('external_reference.object_type_inactive');
  });

  it('el tipo de objeto debe aplicarse al objeto que se vincula (0.13.0)', () => {
    expect(check('ERP', 'PROD', 'COMPANY', 'PARTY')).toBeNull();
    expect(check('ERP', 'PROD', 'COMPANY', 'ESTABLISHMENT')).toBe('external_reference.object_type_not_applicable');
    expect(check('ERP', 'PROD', 'SITE_KEY', 'ESTABLISHMENT')).toBeNull();
    expect(check('ERP', 'PROD', 'SERVICE_KEY', 'PARTY')).toBe('external_reference.object_type_not_applicable');
    expect(check('ERP', 'PROD', 'SERVICE_KEY', 'SERVICE')).toBeNull();
    expect(check('WMS', null, 'SITE', 'SERVICE')).toBeNull();
  });

  it('ofrece al vincular solo los tipos activos que se aplican al objeto', () => {
    expect(applicableObjectTypes(ERP, 'PARTY').map((type) => type.code)).toEqual(['COMPANY']);
    expect(applicableObjectTypes(ERP, 'ESTABLISHMENT').map((type) => type.code)).toEqual(['SITE_KEY']);
    expect(applicableObjectTypes(ERP, 'SERVICE').map((type) => type.code)).toEqual(['SERVICE_KEY']);
  });

  it('normaliza appliesTo como el servidor: omitido o vacío son todos, sin repetidos y ordenado', () => {
    expect(normalizeAppliesTo(undefined)).toEqual(['ESTABLISHMENT', 'PARTY', 'PARTY_ROLE', 'SERVICE']);
    expect(normalizeAppliesTo([])).toEqual(['ESTABLISHMENT', 'PARTY', 'PARTY_ROLE', 'SERVICE']);
    expect(normalizeAppliesTo(['SERVICE', 'PARTY', 'PARTY'])).toEqual(['PARTY', 'SERVICE']);
    expect(normalizeAppliesTo(['COMPANY'])).toBeNull();
  });

  it('conciliada: casa con el catálogo aunque lo desactivado o el sistema inactivo', () => {
    expect(isReconciled(SYSTEMS, 'ERP', 'QAS', 'BRANCH')).toBe(true);
    expect(isReconciled(SYSTEMS, 'OLD', 'PROD', 'COMPANY')).toBe(true);
    expect(isReconciled(SYSTEMS, 'WMS', null, 'SITE')).toBe(true);
    expect(isReconciled(SYSTEMS, 'SAP', 'S4P-100', 'BUSINESS_PARTNER')).toBe(false);
    expect(isReconciled(SYSTEMS, 'ERP', 'PRD-100', 'COMPANY')).toBe(false);
    expect(isReconciled(SYSTEMS, 'WMS', 'CALLAO', 'SITE')).toBe(false);
  });

  it('ofrece solo las entradas activas', () => {
    expect(activeEntries(ERP.instances).map((entry) => entry.code)).toEqual(['PROD']);
  });
});

describe('referencia externa: lectura de 0.6.0', () => {
  const REFERENCE = {
    ...AUDIT,
    id: '11111111-1111-4111-8111-111111111111',
    systemCode: 'ERP',
    systemInstance: null,
    externalObjectType: 'COMPANY',
    externalKey: '1000',
    mdmObjectType: 'PARTY',
    mdmObjectId: '22222222-2222-4222-8222-222222222222',
    partyId: '22222222-2222-4222-8222-222222222222',
    syncStatus: 'Linked',
    lastSyncedVersion: 1,
    version: 1,
    reconciled: false,
  };

  it('admite instancia nula y exige reconciled', () => {
    expect(parseOrNull(parseExternalReference, REFERENCE)).toEqual(REFERENCE);
    const sin = Object.fromEntries(Object.entries(REFERENCE).filter(([key]) => key !== 'reconciled'));
    expect(parseOrNull(parseExternalReference, sin)).toBeNull();
  });
});
