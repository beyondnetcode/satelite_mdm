import { describe, expect, it } from 'vitest';
import type { MdmGateway } from './gateway.ts';
import { parseOrNull } from './parse.ts';
import { MdmContractError, parseProblemDetails } from './problem.ts';
import { normalizeServiceCode, parseService, parseServiceExternalReferenceList, parseServiceHistoryPage } from './services.ts';
import { withResponseValidation } from './validating-gateway.ts';

const ID = '4e2b8d10-7a3c-4f61-b9d2-0c5e1f7a9b34';

/** La ficha de ejemplo de API-MDM-004 §5.2, con «Es servicio integral logístico». */
const SERVICE = {
  id: ID,
  code: 'DIST-Z5-CNT',
  name: 'Distribución Zona 5 por contenedor',
  invoiceDescription: 'Servicio de distribución Zona 5',
  categoryCode: 'TRANSPORT',
  unitOfMeasureCode: 'CONTAINER',
  additionalDataProfileCode: 'TRANSPORT',
  isIntegratedLogisticsService: true,
  validFrom: '2026-11-01',
  validTo: null,
  isCurrent: false,
  status: 'Draft',
  version: 4,
  usages: [
    {
      kind: 'SALE',
      status: 'Open',
      requiredSupplierRoleTypeCode: null,
      everActivated: false,
      taxTreatments: [
        { id: '9a0f3c52-1d6e-4b7a-8c29-5e4d3b2a1f00', countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: 'PE-027', validFrom: '2026-11-01', validTo: null, isCurrent: false },
      ],
    },
  ],
  activationRequest: { requestedBy: 'analista.mdm', requestedAt: '2026-10-27T16:00:00.000+00:00', comment: 'Alta para la tarifa de exportación de noviembre', editedBy: ['otra.persona'] },
  firstActivatedAt: null,
  activatedBy: null,
  activationRequestedBy: null,
  createdAt: '2026-10-27T15:02:11.400+00:00',
  createdBy: 'analista.mdm',
  updatedAt: '2026-10-27T16:00:00.000+00:00',
  updatedBy: 'analista.mdm',
};

describe('contrato del maestro de servicios (API-MDM-004)', () => {
  it('acepta la ficha de ejemplo del contrato', () => {
    expect(parseOrNull(parseService, SERVICE)).toEqual(SERVICE);
  });

  it('«servicio integral logístico» es un booleano obligatorio: ausente o con otro tipo, la ficha no se acepta', () => {
    const missing: Partial<typeof SERVICE> = { ...SERVICE };
    delete missing.isIntegratedLogisticsService;
    expect(parseService(missing, '$')).toMatchObject({ ok: false, path: '$.isIntegratedLogisticsService' });
    expect(parseService({ ...SERVICE, isIntegratedLogisticsService: 'SIL' }, '$')).toMatchObject({ ok: false, path: '$.isIntegratedLogisticsService' });
    expect(parseOrNull(parseService, { ...SERVICE, isIntegratedLogisticsService: false })?.isIntegratedLogisticsService).toBe(false);
  });

  it('rechaza dos usos del mismo tipo (INV-SRV-02) y un estado fuera de la enumeración', () => {
    const [sale] = SERVICE.usages;
    expect(parseService({ ...SERVICE, usages: [sale, sale] }, '$')).toMatchObject({ ok: false, path: '$.usages' });
    expect(parseService({ ...SERVICE, status: 'Pending' }, '$')).toMatchObject({ ok: false, path: '$.status' });
  });

  it('lee el historial con la enumeración de eventos abierta', () => {
    const page = { items: [{ eventType: 'ServiceSomethingNew', version: 5, occurredAt: '2026-10-27T16:00:00.000+00:00', actor: 'x', reason: null }], nextCursor: null, hasMore: false };
    expect(parseOrNull(parseServiceHistoryPage, page)?.items[0]).toMatchObject({ eventType: 'ServiceSomethingNew', comment: null, usageKind: null });
  });

  it('las referencias deben ser del servicio de la ruta', () => {
    const reference = {
      id: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c11',
      systemCode: 'ERP',
      systemInstance: 'PROD',
      externalObjectType: 'SALES_SERVICE',
      externalKey: '1',
      mdmObjectType: 'SERVICE',
      mdmObjectId: '0b9c7e0e-2f4a-4c39-9a51-1f0d7a3e9c12',
      syncStatus: 'Linked',
      lastSyncedVersion: null,
      reconciled: true,
      version: 1,
      createdAt: '2026-10-27T15:02:11.400+00:00',
      createdBy: 'x',
      updatedAt: null,
      updatedBy: null,
    };
    expect(parseOrNull(parseServiceExternalReferenceList(ID), { items: [{ ...reference, mdmObjectId: ID }] })).not.toBeNull();
    expect(parseOrNull(parseServiceExternalReferenceList(ID), { items: [{ ...reference, mdmObjectId: ID, reconciled: undefined }] }), '0.5.0 exige reconciled').toBeNull();
    expect(parseServiceExternalReferenceList(ID)({ items: [reference] }, '$')).toMatchObject({ ok: false, path: '$.items[0].mdmObjectId' });
  });

  it('normaliza el código: recorte, mayúsculas y espacios por guion', () => {
    expect(normalizeServiceCode('  dist  z5 cnt ')).toBe('DIST-Z5-CNT');
  });

  it('lee el 403 de la regla del segundo usuario y la extensión de requisitos', () => {
    expect(parseProblemDetails({ status: 403, code: 'service.activation.self_approval', title: 'x' })).toMatchObject({ status: 403, code: 'service.activation.self_approval' });
    const unmet = parseProblemDetails({
      status: 409,
      code: 'service.activation.requirements_unmet',
      title: 'x',
      unmetRequirements: ['valid_from_missing', 'usage_tax_treatment_missing'],
      usageKinds: ['PURCHASE'],
    });
    expect(unmet?.activation).toEqual({ unmetRequirements: ['valid_from_missing', 'usage_tax_treatment_missing'], usageKinds: ['PURCHASE'] });
    // El 403 con un código de otro estado no es del contrato.
    expect(parseProblemDetails({ status: 409, code: 'service.activation.self_approval', title: 'x' })).toBeNull();
  });

  it('withResponseValidation valida también las operaciones de servicios', async () => {
    const notUsed = (): never => {
      throw new Error('No se usa en esta prueba');
    };
    const base = new Proxy({} as MdmGateway, { get: () => notUsed });
    // Aserción justificada: la prueba entrega a propósito una respuesta fuera de contrato que el tipo no admite.
    const gateway = withResponseValidation({ ...base, getService: () => Promise.resolve({ ...SERVICE, version: 0 }) } as unknown as MdmGateway);
    await expect(gateway.getService(ID)).rejects.toBeInstanceOf(MdmContractError);
  });
});
