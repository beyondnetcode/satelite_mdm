import {
  MdmProblemError,
  parseOrNull,
  parseService,
  parseServicePage,
  withResponseValidation,
  type CreateServiceRequest,
  type MdmErrorCode,
  type MdmGateway,
  type MdmRole,
  type ServiceQuery,
} from '@mdm/contracts';
import { describe, expect, it } from 'vitest';
import { fixedClock } from './clock.ts';
import { canApproveServices, isGranted } from './authorization.ts';
import { MockMdmGateway } from './mock-gateway.ts';
import { SERVICE_ACTORS, SERVICE_IDS } from './service-seed.ts';
import { MdmMockStore } from './store.ts';

const TODAY = '2026-10-27';

interface Options {
  readonly store?: MdmMockStore;
  readonly actor?: string;
  readonly role?: MdmRole | null;
}

/** El mock envuelto en la validación de la frontera: toda respuesta debe cumplir el contrato. */
function gateway({ store = new MdmMockStore(), actor = 'prueba', role = null }: Options = {}): MdmGateway {
  return withResponseValidation(new MockMdmGateway({ store, clock: fixedClock(TODAY), actor, role }));
}

/** Sin filtro la lista responde 422 (G-229): `-` está en el código de toda la semilla y equivale a «todo». */
const QUERY: ServiceQuery = {
  search: '-',
  usageKind: null,
  usableOnly: false,
  status: null,
  activationPending: null,
  categoryCode: null,
  unitOfMeasureCode: null,
  isIntegratedLogisticsService: null,
  includeTaxTreatments: false,
  sortBy: 'code',
  sortOrder: 'asc',
  page: 1,
  pageSize: 100,
};

function creation(overrides: Partial<CreateServiceRequest> = {}): CreateServiceRequest {
  return {
    code: ' dist z7 cnt ',
    name: 'Distribución Zona 7 por contenedor',
    invoiceDescription: null,
    categoryCode: 'TRANSPORT',
    unitOfMeasureCode: 'CONTAINER',
    additionalDataProfileCode: 'TRANSPORT',
    isIntegratedLogisticsService: false,
    validFrom: '2026-11-01',
    validTo: null,
    usages: [
      { kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments: [{ countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: 'PE-027', validFrom: '2026-11-01', validTo: null }] },
    ],
    ...overrides,
  };
}

async function failure(promise: Promise<unknown>): Promise<{ readonly status: number; readonly code: MdmErrorCode; readonly error: MdmProblemError }> {
  try {
    await promise;
  } catch (error: unknown) {
    if (error instanceof MdmProblemError) return { status: error.problem.status, code: error.problem.code, error };
    throw error;
  }
  throw new Error('Se esperaba un error del contrato');
}

describe('MockMdmGateway — maestro de servicios (API-MDM-004)', () => {
  describe('S-01 listado y datos de ejemplo', () => {
    it('cubre venta, compra y ambos usos, cada estado y la solicitud pendiente; sin descartados por omisión', async () => {
      const page = await gateway().listServices(QUERY);
      expect(parseOrNull(parseServicePage, page)).not.toBeNull();
      const statuses = new Set(page.items.map((item) => item.status));
      expect([...statuses].toSorted()).toEqual(['Active', 'Blocked', 'Discontinued', 'Draft']);
      const kinds = page.items.map((item) => item.usages.map((usage) => usage.kind).join('+'));
      expect(kinds).toEqual(expect.arrayContaining(['SALE', 'PURCHASE', 'SALE+PURCHASE']));
      expect(page.items.filter((item) => item.activationPending).map((item) => item.code).toSorted()).toEqual(['ALQ-MONTACARGA', 'PRECINTO-SEG', 'VB-DOCUMENTOS']);
      expect(page.items.some((item) => item.usages.some((usage) => usage.status === 'Blocked'))).toBe(true);
      const discarded = await gateway().listServices({ ...QUERY, status: 'Discarded' });
      expect(discarded.items.map((item) => item.code)).toEqual(['PRUEBA-ALTA']);
    });

    it('busca por código o nombre sin tildes ni mayúsculas y filtra por uso, estado, categoría y bandeja', async () => {
      const api = gateway();
      expect((await api.listServices({ ...QUERY, search: 'distribucion' })).items.map((item) => item.code)).toEqual(['DIST-Z5-CNT', 'DIST-Z6-CNT']);
      expect((await api.listServices({ ...QUERY, usageKind: 'PURCHASE' })).items.every((item) => item.usages.some((usage) => usage.kind === 'PURCHASE'))).toBe(true);
      expect((await api.listServices({ ...QUERY, status: 'Blocked' })).items.map((item) => item.code)).toEqual(['INSP-NO-INTRUSIVA']);
      expect((await api.listServices({ ...QUERY, categoryCode: 'WAREHOUSING' })).totalCount).toBe(3);
      expect((await api.listServices({ ...QUERY, categoryCode: 'AGENCY' })).items.map((item) => item.code)).toEqual(['AGEN-MARITIMO']);
      expect((await api.listServices({ ...QUERY, unitOfMeasureCode: 'HOUR' })).items.map((item) => item.code)).toEqual(['ALQ-MONTACARGA', 'CUADRILLA-HORA']);
      expect((await api.listServices({ ...QUERY, activationPending: true })).totalCount).toBe(3);
    });

    it('filtra por «servicio integral logístico» (true y false) y el filtro solo basta para consultar (ADR-0283)', async () => {
      const api = gateway();
      const integrated = await api.listServices({ ...QUERY, search: null, isIntegratedLogisticsService: true });
      expect(integrated.items.map((item) => item.code)).toEqual(['AGEN-ADUANA-EXP', 'AGEN-ADUANA-IMP', 'AGEN-MARITIMO', 'ALM-DIA', 'FLETE-MAR-INT', 'TRANS-LOCAL-VIAJE']);
      expect(integrated.items.every((item) => item.isIntegratedLogisticsService)).toBe(true);
      const others = await api.listServices({ ...QUERY, search: null, isIntegratedLogisticsService: false });
      expect(others.totalCount).toBe(19);
      expect(others.items.some((item) => item.isIntegratedLogisticsService)).toBe(false);
    });

    it('usableOnly deja solo lo activo, vigente y con el uso abierto: ni el futuro, ni el vencido, ni la compra bloqueada', async () => {
      const purchase = await gateway().listServices({ ...QUERY, usableOnly: true, usageKind: 'PURCHASE' });
      expect(purchase.items.map((item) => item.code)).toEqual([
        'AGEN-ADUANA-EXP', 'AGEN-MARITIMO', 'ALM-M3', 'CUADRILLA-HORA', 'DIST-Z5-CNT', 'MANT-UNIDADES', 'MOV-CARGA-ALM', 'MOV-PATIO-VACIO', 'REPARACION-CNT', 'TRANS-INTERPROV', 'TRANS-LOCAL-VIAJE',
      ]);
      const any = await gateway().listServices({ ...QUERY, usableOnly: true });
      expect(any.items.map((item) => item.code)).not.toEqual(expect.arrayContaining(['DIST-Z6-CNT']));
      expect(any.items.map((item) => item.code)).not.toContain('TARIFA-PORT-2025');
    });

    it('con include=taxTreatments trae los tratamientos con su vigencia; sin él, null', async () => {
      const plain = await gateway().listServices({ ...QUERY, search: 'ALM-DIA' });
      expect(plain.items[0]?.usages[0]?.taxTreatments).toBeNull();
      const full = await gateway().listServices({ ...QUERY, search: 'ALM-DIA', includeTaxTreatments: true });
      expect(full.items[0]?.usages[0]?.taxTreatments?.map((item) => [item.taxAffectationTypeCode, item.isCurrent])).toEqual([
        ['PE-20', false],
        ['PE-10', true],
      ]);
    });

    it('pagina por desplazamiento', async () => {
      const page = await gateway().listServices({ ...QUERY, pageSize: 5, page: 2 });
      expect(page).toMatchObject({ page: 2, pageSize: 5, totalCount: 25, totalPages: 5 });
      expect(page.items).toHaveLength(5);
    });
  });

  describe('S-03 ficha', () => {
    it('deriva isCurrent: activo vigente, futuro y vencido', async () => {
      const api = gateway();
      expect((await api.getService(SERVICE_IDS.distribution)).isCurrent).toBe(true);
      expect((await api.getService(SERVICE_IDS.future)).isCurrent).toBe(false);
      expect((await api.getService(SERVICE_IDS.expired)).isCurrent).toBe(false);
      const pending = await api.getService(SERVICE_IDS.pendingByOther);
      expect(pending.activationRequest).toMatchObject({ requestedBy: SERVICE_ACTORS.jorge });
      expect(parseOrNull(parseService, pending)).not.toBeNull();
    });

    it('404 si el servicio no existe', async () => {
      expect((await failure(gateway().getService('00000000-0000-4000-8000-000000000000'))).status).toBe(404);
    });
  });

  describe('S-02 alta', () => {
    it('normaliza el código, nace en borrador y anota el alta en el historial', async () => {
      const api = gateway({ actor: SERVICE_ACTORS.rosa });
      const created = await api.createService(creation());
      const service = await api.getService(created.id);
      expect(service).toMatchObject({ code: 'DIST-Z7-CNT', status: 'Draft', activationRequest: null, createdBy: SERVICE_ACTORS.rosa, updatedAt: null, version: created.version });
      const history = await api.listServiceHistory(created.id, { limit: 50, cursor: null });
      expect(history.items.map((item) => item.eventType)).toEqual(['ServiceTaxTreatmentSet', 'ServiceUsageEnabled', 'ServiceDrafted']);
    });

    it('«servicio integral logístico»: se guarda; ausente en el alta es false; con otro tipo, 400', async () => {
      const api = gateway();
      const marked = await api.createService(creation({ isIntegratedLogisticsService: true }));
      expect((await api.getService(marked.id)).isIntegratedLogisticsService).toBe(true);
      const withoutFlag: Partial<Record<keyof CreateServiceRequest, unknown>> = { ...creation({ code: 'SIN-MARCA' }) };
      delete withoutFlag.isIntegratedLogisticsService;
      // `as`: el cuerpo sin el campo es justo lo que se prueba; el tipo del contrato lo exige porque la web lo envía siempre.
      const plain = await api.createService(withoutFlag as unknown as CreateServiceRequest);
      expect((await api.getService(plain.id)).isIntegratedLogisticsService).toBe(false);
      const wrong = await failure(api.createService({ ...creation({ code: 'MAL-TIPO' }), isIntegratedLogisticsService: 'SIL' } as unknown as CreateServiceRequest));
      expect(wrong.error.problem.errors).toEqual({ isIntegratedLogisticsService: ['validation.value_invalid'] });
    });

    it('rechaza campos que el contrato no declara: ni precio ni moneda (D-053, ADR-0267 D3)', async () => {
      const body = { ...creation(), price: 100 } as unknown as CreateServiceRequest;
      const problem = await failure(gateway().createService(body));
      expect(problem).toMatchObject({ status: 400, code: 'validation.failed' });
      expect(problem.error.problem.errors).toEqual({ price: ['validation.field_not_allowed'] });
    });

    it.each([
      [creation({ code: 'Ñ' }), 422, 'service.code_invalid'],
      [creation({ code: 'DIST-Z5-CNT' }), 409, 'service.code_not_unique'],
      [creation({ code: 'PRUEBA-ALTA' }), 409, 'service.code_not_unique'],
      [creation({ categoryCode: 'NOPE' }), 422, 'service.category_unknown'],
      [creation({ categoryCode: 'INSURANCE' }), 409, 'service.category_inactive'],
      [creation({ unitOfMeasureCode: 'PALLET' }), 409, 'service.unit_of_measure_inactive'],
      [creation({ validFrom: '2026-11-02', validTo: '2026-11-01' }), 400, 'validation.valid_to_before_valid_from'],
      [creation({ usages: [{ kind: 'SALE', requiredSupplierRoleTypeCode: 'CARRIER', taxTreatments: [] }] }), 422, 'service.usage.supplier_role_only_purchase'],
      [
        creation({
          usages: [
            { kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments: [] },
            { kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments: [] },
          ],
        }),
        409,
        'service.usage.duplicate',
      ],
      [
        creation({ usages: [{ kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments: [{ countryCode: 'CL', taxAffectationTypeCode: 'PE-10', detractionCode: null, validFrom: null, validTo: null }] }] }),
        422,
        'service.tax_treatment.country_unsupported',
      ],
      [
        creation({ usages: [{ kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments: [{ countryCode: 'PE', taxAffectationTypeCode: 'PE-17', detractionCode: null, validFrom: null, validTo: null }] }] }),
        409,
        'service.tax_treatment.affectation_inactive',
      ],
    ] as const)('%#: responde %i %s', async (request, status, code) => {
      expect(await failure(gateway().createService(request))).toMatchObject({ status, code });
    });
  });

  describe('S-06 a S-09 activación por un segundo usuario (D-056 (3))', () => {
    it('quien da de alta solicita; otra persona aprueba; el servicio queda activo con la traza de ambos', async () => {
      const store = new MdmMockStore();
      const analyst = gateway({ store, actor: SERVICE_ACTORS.rosa });
      const approver = gateway({ store, actor: SERVICE_ACTORS.carmen });
      const service = await analyst.getService(SERVICE_IDS.stowageDraft);
      const requested = await analyst.requestServiceActivation(service.id, { comment: 'Para la tarifa de noviembre' }, service.version);
      const pending = await approver.getService(service.id);
      expect(pending).toMatchObject({ status: 'Draft', activationRequest: { requestedBy: SERVICE_ACTORS.rosa, comment: 'Para la tarifa de noviembre' } });
      await approver.approveServiceActivation(service.id, { comment: null }, requested.version);
      const active = await approver.getService(service.id);
      expect(active).toMatchObject({ status: 'Active', activationRequest: null, activatedBy: SERVICE_ACTORS.carmen, activationRequestedBy: SERVICE_ACTORS.rosa });
      expect(active.usages.every((usage) => usage.everActivated)).toBe(true);
    });

    it('403 service.activation.self_approval si aprueba o rechaza quien dio de alta o quien solicitó', async () => {
      const store = new MdmMockStore();
      const rosa = gateway({ store, actor: SERVICE_ACTORS.rosa });
      const own = await rosa.getService(SERVICE_IDS.pendingByRosa);
      expect(await failure(rosa.approveServiceActivation(own.id, { comment: null }, own.version))).toMatchObject({ status: 403, code: 'service.activation.self_approval' });
      expect(await failure(rosa.rejectServiceActivation(own.id, { reason: 'No' }, own.version))).toMatchObject({ status: 403, code: 'service.activation.self_approval' });
      // El creador tampoco aprueba aunque otra persona haya solicitado.
      const jorge = gateway({ store, actor: SERVICE_ACTORS.jorge });
      const other = await jorge.getService(SERVICE_IDS.pendingByOther);
      expect(await failure(jorge.approveServiceActivation(other.id, { comment: null }, other.version))).toMatchObject({ status: 403 });
      // Se evalúa antes que la versión (§2.2): con una versión vieja sigue siendo 403.
      expect(await failure(rosa.approveServiceActivation(own.id, { comment: null }, 1))).toMatchObject({ status: 403 });
    });

    it('la regla del segundo usuario no se relaja con el rol: el responsable tampoco aprueba lo suyo', async () => {
      const store = new MdmMockStore();
      const owner = gateway({ store, actor: SERVICE_ACTORS.rosa, role: 'RESPONSABLE_MDM' });
      const own = await owner.getService(SERVICE_IDS.pendingByRosa);
      expect(await failure(owner.approveServiceActivation(own.id, { comment: null }, own.version))).toMatchObject({ code: 'service.activation.self_approval' });
    });

    it('quien editó el borrador tampoco aprueba ni rechaza, aunque la solicitud se retire y se repita (G-785)', async () => {
      const store = new MdmMockStore();
      const as = (actor: string) => gateway({ store, actor });
      const [rosa, jorge, carmen] = [as(SERVICE_ACTORS.rosa), as('editor'), as(SERVICE_ACTORS.carmen)];
      const { id, usages } = await rosa.getService(SERVICE_IDS.stowageDraft);
      const version = async () => (await rosa.getService(id)).version;
      const kind = usages[0]?.kind ?? 'SALE';
      await jorge.blockServiceUsage(id, kind, { reason: null }, await version());
      await jorge.unblockServiceUsage(id, kind, { reason: null }, await version());
      await rosa.requestServiceActivation(id, { comment: null }, await version());
      await rosa.withdrawServiceActivationRequest(id, { reason: null }, await version());
      await rosa.requestServiceActivation(id, { comment: null }, await version());
      expect((await rosa.getService(id)).activationRequest?.editedBy).toEqual(['editor']);
      expect(await failure(jorge.approveServiceActivation(id, { comment: null }, await version()))).toMatchObject({ status: 403, code: 'service.activation.self_approval' });
      expect(await failure(jorge.rejectServiceActivation(id, { reason: 'No' }, await version()))).toMatchObject({ status: 403, code: 'service.activation.self_approval' });
      await carmen.approveServiceActivation(id, { comment: null }, await version());
      expect((await rosa.getService(id)).activatedBy).toBe(SERVICE_ACTORS.carmen);
    });

    it('asociar una empresa en el borrador y terminar su asociación no impide aprobarlo (D-129)', async () => {
      const store = new MdmMockStore();
      const [rosa, carmen] = [gateway({ store, actor: SERVICE_ACTORS.rosa }), gateway({ store, actor: SERVICE_ACTORS.carmen })];
      const company = [...store.parties.values()].find((party) => party.code === 'ORG');
      if (company === undefined) throw new Error('ORG está en la semilla');
      const id = SERVICE_IDS.stowageDraft;
      const version = async () => (await rosa.getService(id)).version;
      const request = { partyId: company.id, businessUnitCode: 'DEPOT', validFrom: null, validTo: null };
      const assignment = await carmen.addServiceUsageAssignment(id, 'SALE', request, await version());
      await rosa.requestServiceActivation(id, { comment: null }, await version());
      await carmen.endServiceUsageAssignment({ serviceId: id, usageKind: 'SALE', assignmentId: assignment.id }, { validTo: null, reason: null }, await version());
      expect((await rosa.getService(id)).activationRequest?.editedBy).toEqual([]);
      await carmen.approveServiceActivation(id, { comment: null }, await version());
    });

    it('un tratamiento vencido no activa aunque valiera el día de inicio; en uno futuro cuenta su inicio (G-790)', async () => {
      const api = gateway({ actor: SERVICE_ACTORS.rosa });
      const tax = { countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: null };
      const draft = (code: string, validFrom: string, validTo: string | null) =>
        creation({ code, validFrom, usages: [{ kind: 'SALE', requiredSupplierRoleTypeCode: null, taxTreatments: [{ ...tax, validFrom, validTo }] }] });
      const ended = await api.createService(draft('G790-A', '2026-01-01', '2026-10-26'));
      const problem = await failure(api.requestServiceActivation(ended.id, { comment: null }, ended.version));
      expect(problem.error.problem.activation).toEqual({ unmetRequirements: ['usage_tax_treatment_missing'], usageKinds: ['SALE'] });
      const future = await api.createService(draft('G790-B', '2027-01-01', null));
      await api.requestServiceActivation(future.id, { comment: null }, future.version);
    });

    it('409 requirements_unmet con la lista de lo que falta y los usos afectados', async () => {
      const api = gateway({ actor: SERVICE_ACTORS.rosa });
      const draft = await api.getService(SERVICE_IDS.incompleteDraft);
      const problem = await failure(api.requestServiceActivation(draft.id, { comment: null }, draft.version));
      expect(problem).toMatchObject({ status: 409, code: 'service.activation.requirements_unmet' });
      expect(problem.error.problem.activation).toEqual({ unmetRequirements: ['valid_from_missing', 'usage_tax_treatment_missing'], usageKinds: ['PURCHASE'] });
    });

    it('con solicitud pendiente el borrador se congela; retirar lo devuelve a editable', async () => {
      const store = new MdmMockStore();
      const rosa = gateway({ store, actor: SERVICE_ACTORS.rosa });
      const pending = await rosa.getService(SERVICE_IDS.pendingByRosa);
      const update = { ...pending, name: 'Otro nombre' };
      const body = { name: update.name, invoiceDescription: null, categoryCode: pending.categoryCode, unitOfMeasureCode: pending.unitOfMeasureCode, additionalDataProfileCode: null, isIntegratedLogisticsService: false, validFrom: pending.validFrom, validTo: null };
      expect(await failure(rosa.updateService(pending.id, body, pending.version))).toMatchObject({ code: 'service.activation.pending' });
      const withdrawn = await rosa.withdrawServiceActivationRequest(pending.id, { reason: null }, pending.version);
      await rosa.updateService(pending.id, body, withdrawn.version);
      expect((await rosa.getService(pending.id)).name).toBe('Otro nombre');
    });

    it('rechazar exige motivo, devuelve el borrador y lo deja en el historial', async () => {
      const store = new MdmMockStore();
      const rosa = gateway({ store, actor: SERVICE_ACTORS.rosa });
      const pending = await rosa.getService(SERVICE_IDS.pendingByOther);
      expect(await failure(rosa.rejectServiceActivation(pending.id, { reason: '  ' }, pending.version))).toMatchObject({ status: 400, code: 'validation.reason_required' });
      await rosa.rejectServiceActivation(pending.id, { reason: 'Falta la detracción correcta' }, pending.version);
      expect((await rosa.getService(pending.id)).activationRequest).toBeNull();
      const history = await rosa.listServiceHistory(pending.id, { limit: 1, cursor: null });
      expect(history.items[0]).toMatchObject({ eventType: 'ServiceActivationRejected', actor: SERVICE_ACTORS.rosa, reason: 'Falta la detracción correcta' });
    });

    it('412 si la versión cambió entre la lectura y la aprobación', async () => {
      const store = new MdmMockStore();
      const rosa = gateway({ store, actor: SERVICE_ACTORS.rosa });
      const pending = await rosa.getService(SERVICE_IDS.pendingByOther);
      store.simulateConcurrentServiceEdit(pending.id);
      expect(await failure(rosa.approveServiceActivation(pending.id, { comment: null }, pending.version))).toMatchObject({ status: 412 });
    });
  });

  describe('S-04, S-05 y S-10 a S-12 ciclo de vida', () => {
    it('tras activar, la unidad y el inicio quedan fijos', async () => {
      const api = gateway();
      const service = await api.getService(SERVICE_IDS.distribution);
      const body = { name: service.name, invoiceDescription: service.invoiceDescription, categoryCode: service.categoryCode, unitOfMeasureCode: 'TRIP', additionalDataProfileCode: service.additionalDataProfileCode, isIntegratedLogisticsService: service.isIntegratedLogisticsService, validFrom: service.validFrom, validTo: null };
      expect(await failure(api.updateService(service.id, body, service.version))).toMatchObject({ code: 'service.unit_of_measure_locked' });
      expect(await failure(api.updateService(service.id, { ...body, unitOfMeasureCode: 'CONTAINER', validFrom: '2024-01-01' }, service.version))).toMatchObject({ code: 'service.valid_from_locked' });
    });

    it('el PUT exige «servicio integral logístico»; cambiarlo tras activar es de quien aprueba y queda en el historial', async () => {
      const service = await gateway().getService(SERVICE_IDS.distribution);
      const body = { name: service.name, invoiceDescription: service.invoiceDescription, categoryCode: service.categoryCode, unitOfMeasureCode: service.unitOfMeasureCode, additionalDataProfileCode: service.additionalDataProfileCode, isIntegratedLogisticsService: true, validFrom: service.validFrom, validTo: service.validTo };
      const missing: Partial<typeof body> = { ...body };
      delete missing.isIntegratedLogisticsService;
      const required = await failure(gateway().updateService(service.id, missing as typeof body, service.version));
      expect(required.error.problem.errors).toEqual({ isIntegratedLogisticsService: ['validation.required'] });
      const store = new MdmMockStore();
      expect(await failure(gateway({ store, role: 'ANALISTA_DATOS_MAESTROS' }).updateService(service.id, body, service.version))).toMatchObject({ status: 403 });
      const approver = gateway({ store, role: 'RESPONSABLE_MDM' });
      await approver.updateService(service.id, body, service.version);
      expect((await approver.getService(service.id)).isIntegratedLogisticsService).toBe(true);
      const history = await approver.listServiceHistory(service.id, { limit: 1, cursor: null });
      expect(history.items[0]?.eventType).toBe('ServiceChanged');
    });

    it('conserva una categoría ya desactivada si no se cambia', async () => {
      const api = gateway();
      const service = await api.getService(SERVICE_IDS.insurance);
      const body = { name: 'Seguro de carga internacional', invoiceDescription: null, categoryCode: 'INSURANCE', unitOfMeasureCode: 'SERVICE', additionalDataProfileCode: null, isIntegratedLogisticsService: false, validFrom: service.validFrom, validTo: null };
      await api.updateService(service.id, body, service.version);
      expect((await api.getService(service.id)).name).toBe('Seguro de carga internacional');
    });

    it('bloquea, desbloquea y descontinúa con motivo; descontinuado es terminal', async () => {
      const api = gateway();
      let service = await api.getService(SERVICE_IDS.customsAgency);
      await api.blockService(service.id, { reason: null }, service.version);
      service = await api.getService(service.id);
      expect(service.status).toBe('Blocked');
      expect(await failure(api.blockService(service.id, { reason: null }, service.version))).toMatchObject({ code: 'service.not_active' });
      await api.unblockService(service.id, { reason: null }, service.version);
      service = await api.getService(service.id);
      expect(await failure(api.discontinueService(service.id, { reason: '' }, service.version))).toMatchObject({ code: 'validation.reason_required' });
      await api.discontinueService(service.id, { reason: 'Ya no se presta' }, service.version);
      service = await api.getService(service.id);
      expect(service).toMatchObject({ status: 'Discontinued', validTo: TODAY, isCurrent: false });
      expect(await failure(api.unblockService(service.id, { reason: null }, service.version))).toMatchObject({ code: 'service.discontinued' });
    });

    it('descontinuar uno que aún no empieza lo cierra el día en que empezaba', async () => {
      const store = new MdmMockStore();
      const api = gateway({ store });
      const { id } = await api.createService(creation());
      await api.requestServiceActivation(id, { comment: null }, (await api.getService(id)).version);
      await gateway({ store, actor: 'otra-persona' }).approveServiceActivation(id, { comment: null }, (await api.getService(id)).version);
      await api.discontinueService(id, { reason: 'Ya no se presta' }, (await api.getService(id)).version);
      expect(await api.getService(id)).toMatchObject({ status: 'Discontinued', validFrom: '2026-11-01', validTo: '2026-11-01' });
    });

    it('descarta solo borradores sin solicitud', async () => {
      const api = gateway();
      const draft = await api.getService(SERVICE_IDS.stowageDraft);
      await api.discardService(draft.id, { reason: 'Duplicado' }, draft.version);
      expect((await api.getService(draft.id)).status).toBe('Discarded');
      const active = await api.getService(SERVICE_IDS.distribution);
      expect(await failure(api.discardService(active.id, { reason: null }, active.version))).toMatchObject({ code: 'service.not_draft' });
    });
  });

  describe('S-13 a S-20 usos y tributación', () => {
    it('un uso nuevo en un servicio activo exige su tratamiento de Perú en el mismo cuerpo', async () => {
      const api = gateway();
      const service = await api.getService(SERVICE_IDS.customsAgency);
      const bare = { kind: 'PURCHASE' as const, requiredSupplierRoleTypeCode: 'CUSTOMS_BROKER', taxTreatments: [] };
      const problem = await failure(api.addServiceUsage(service.id, bare, service.version));
      expect(problem.error.problem.activation).toEqual({ unmetRequirements: ['usage_tax_treatment_missing'], usageKinds: ['PURCHASE'] });
      const added = await api.addServiceUsage(
        service.id,
        { ...bare, taxTreatments: [{ countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: 'PE-022', validFrom: TODAY, validTo: null }] },
        service.version,
      );
      expect(added.kind).toBe('PURCHASE');
      expect((await api.getService(service.id)).usages.find((usage) => usage.kind === 'PURCHASE')?.everActivated).toBe(true);
    });

    it('bloquea un uso sin tocar el otro y no retira uno ya activado', async () => {
      const api = gateway();
      let service = await api.getService(SERVICE_IDS.distribution);
      await api.blockServiceUsage(service.id, 'PURCHASE', { reason: null }, service.version);
      service = await api.getService(service.id);
      expect(service.usages.map((usage) => [usage.kind, usage.status])).toEqual([
        ['SALE', 'Open'],
        ['PURCHASE', 'Blocked'],
      ]);
      expect(await failure(api.removeServiceUsage(service.id, 'PURCHASE', service.version))).toMatchObject({ code: 'service.usage.was_activated' });
    });

    it('rechaza tratamientos que se solapan y deja corregir venciendo y añadiendo', async () => {
      const api = gateway();
      let service = await api.getService(SERVICE_IDS.maintenance);
      const treatment = service.usages[0]?.taxTreatments[0];
      if (treatment === undefined) throw new Error('Semilla sin tratamiento');
      const next = { countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: 'PE-037', validFrom: '2027-01-01', validTo: null };
      expect(await failure(api.addServiceTaxTreatment(service.id, 'PURCHASE', next, service.version))).toMatchObject({ code: 'service.tax_treatment.overlap' });
      const target = { serviceId: service.id, usageKind: 'PURCHASE' as const, taxTreatmentId: treatment.id };
      const ended = await api.endServiceTaxTreatment(target, { validTo: '2026-12-31', reason: 'Cambia la detracción' }, service.version);
      await api.addServiceTaxTreatment(service.id, 'PURCHASE', next, ended.version);
      service = await api.getService(service.id);
      expect(service.usages[0]?.taxTreatments.map((item) => [item.detractionCode, item.validTo])).toEqual([
        ['PE-020', '2026-12-31'],
        ['PE-037', null],
      ]);
    });

    it('no vence hacia atrás el último tratamiento vigente de un uso abierto de un servicio activo', async () => {
      const api = gateway();
      const service = await api.getService(SERVICE_IDS.maintenance);
      const treatment = service.usages[0]?.taxTreatments[0];
      if (treatment === undefined) throw new Error('Semilla sin tratamiento');
      const target = { serviceId: service.id, usageKind: 'PURCHASE' as const, taxTreatmentId: treatment.id };
      expect(await failure(api.endServiceTaxTreatment(target, { validTo: '2026-10-01', reason: null }, service.version))).toMatchObject({ code: 'service.tax_treatment.last_current' });
    });

    it('un uso publicado sin tributación no se desbloquea; con ella, sí (G-785)', async () => {
      const api = gateway();
      const { id, usages } = await api.getService(SERVICE_IDS.maintenance);
      const treatment = usages[0]?.taxTreatments[0];
      if (treatment === undefined) throw new Error('Semilla sin tratamiento');
      const version = async () => (await api.getService(id)).version;
      await api.blockServiceUsage(id, 'PURCHASE', { reason: null }, await version());
      await api.endServiceTaxTreatment({ serviceId: id, usageKind: 'PURCHASE', taxTreatmentId: treatment.id }, { validTo: '2026-10-01', reason: null }, await version());
      const problem = await failure(api.unblockServiceUsage(id, 'PURCHASE', { reason: null }, await version()));
      expect(problem).toMatchObject({ status: 409, code: 'service.activation.requirements_unmet' });
      expect(problem.error.problem.activation).toEqual({ unmetRequirements: ['usage_tax_treatment_missing'], usageKinds: ['PURCHASE'] });
      await api.addServiceTaxTreatment(id, 'PURCHASE', { countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: null, validFrom: TODAY, validTo: null }, await version());
      await api.unblockServiceUsage(id, 'PURCHASE', { reason: null }, await version());
      expect((await api.getService(id)).usages[0]?.status).toBe('Open');
    });

    it('un uso bloqueado desde el borrador no se abre con un código desactivado; uno ya publicado, sí (G-785)', async () => {
      const store = new MdmMockStore();
      const [rosa, carmen] = [gateway({ store, actor: SERVICE_ACTORS.rosa }), gateway({ store, actor: SERVICE_ACTORS.carmen })];
      const usage = { requiredSupplierRoleTypeCode: null, taxTreatments: [{ countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: null, validFrom: '2026-01-01', validTo: null }] };
      const { id } = await rosa.createService(creation({ code: 'G785-A', validFrom: '2026-01-01', usages: [{ kind: 'SALE', ...usage }, { kind: 'PURCHASE', ...usage }] }));
      const version = async () => (await rosa.getService(id)).version;
      await rosa.blockServiceUsage(id, 'PURCHASE', { reason: null }, await version());
      await rosa.requestServiceActivation(id, { comment: null }, await version());
      await carmen.approveServiceActivation(id, { comment: null }, await version());
      const code = { countryCode: 'PE', code: 'PE-10' };
      await carmen.deactivateTaxAffectationType(code, (await carmen.getTaxAffectationType(code)).version);
      const problem = await failure(carmen.unblockServiceUsage(id, 'PURCHASE', { reason: null }, await version()));
      expect(problem.error.problem.activation).toEqual({ unmetRequirements: ['tax_code_inactive'], usageKinds: ['PURCHASE'] });
      await carmen.blockServiceUsage(id, 'SALE', { reason: null }, await version());
      await carmen.unblockServiceUsage(id, 'SALE', { reason: null }, await version());
    });

    it('en un servicio que aún no empieza, S-13 y S-19 miran el día de su inicio (G-785)', async () => {
      const api = gateway();
      const { id, usages } = await api.getService(SERVICE_IDS.future);
      const treatment = usages[0]?.taxTreatments[0];
      if (treatment === undefined) throw new Error('Semilla sin tratamiento');
      const version = async () => (await api.getService(id)).version;
      const tax = { countryCode: 'PE', taxAffectationTypeCode: 'PE-10', detractionCode: null, validFrom: TODAY, validTo: null as string | null };
      const purchase = { kind: 'PURCHASE' as const, requiredSupplierRoleTypeCode: null };
      expect(await failure(api.addServiceUsage(id, { ...purchase, taxTreatments: [{ ...tax, validTo: '2026-12-31' }] }, await version()))).toMatchObject({ code: 'service.activation.requirements_unmet' });
      await api.addServiceUsage(id, { ...purchase, taxTreatments: [{ ...tax, validFrom: '2027-02-01' }] }, await version());
      const added = (await api.getService(id)).usages.find((usage) => usage.kind === 'PURCHASE')?.taxTreatments[0];
      expect(added?.validFrom).toBe('2027-02-01');
      // El de venta empieza con el servicio: vencerlo ese mismo día vale, porque ese día todavía rige.
      await api.endServiceTaxTreatment({ serviceId: id, usageKind: 'SALE', taxTreatmentId: treatment.id }, { validTo: '2027-02-01', reason: null }, await version());
      const early = await api.addServiceTaxTreatment(id, 'SALE', { ...tax, validTo: '2026-12-31' }, await version());
      await api.endServiceTaxTreatment({ serviceId: id, usageKind: 'SALE', taxTreatmentId: early.id }, { validTo: TODAY, reason: null }, early.version);
    });

    it('borra un tratamiento solo en borrador', async () => {
      const api = gateway();
      const draft = await api.getService(SERVICE_IDS.stowageDraft);
      const treatment = draft.usages[1]?.taxTreatments[0];
      if (treatment === undefined) throw new Error('Semilla sin tratamiento');
      await api.removeServiceTaxTreatment({ serviceId: draft.id, usageKind: 'PURCHASE', taxTreatmentId: treatment.id }, draft.version);
      expect((await api.getService(draft.id)).usages[1]?.taxTreatments).toEqual([]);
    });
  });

  describe('S-21 historial por cursor', () => {
    it('ordena de la más reciente a la más antigua y pagina sin repetir', async () => {
      const api = gateway();
      const first = await api.listServiceHistory(SERVICE_IDS.distribution, { limit: 2, cursor: null });
      expect(first.items.map((item) => item.eventType)).toEqual(['ServiceRenamed', 'ServiceActivated']);
      expect(first.hasMore).toBe(true);
      const second = await api.listServiceHistory(SERVICE_IDS.distribution, { limit: 2, cursor: first.nextCursor });
      expect(second).toMatchObject({ hasMore: false, nextCursor: null });
      expect(second.items.map((item) => item.eventType)).toEqual(['ServiceActivationRequested', 'ServiceDrafted']);
      expect(await failure(api.listServiceHistory(SERVICE_IDS.distribution, { limit: 0, cursor: null }))).toMatchObject({ code: 'validation.limit_out_of_range' });
      expect(await failure(api.listServiceHistory(SERVICE_IDS.storage, { limit: 2, cursor: first.nextCursor }))).toMatchObject({ code: 'validation.cursor_invalid' });
    });
  });

  describe('S-22 a S-24 referencias al ERP', () => {
    it('lista, vincula y desvincula con la versión de la referencia; la clave no se repite', async () => {
      const api = gateway();
      const before = await api.listServiceExternalReferences(SERVICE_IDS.distribution);
      // Dos del ERP (vinculada y pendiente) y la del SIL, un sistema interno (vinculada).
      expect(before.items.map((item) => [item.systemCode, item.syncStatus])).toEqual([
        ['ERP', 'Linked'],
        ['ERP', 'PendingSync'],
        ['SIL', 'Linked'],
      ]);
      const link = { systemCode: 'ERP', systemInstance: 'PROD', externalObjectType: 'SALES_SERVICE', externalKey: '000000000000400999' };
      const created = await api.linkServiceExternalReference(SERVICE_IDS.maintenance, link);
      expect(await failure(api.linkServiceExternalReference(SERVICE_IDS.customsAgency, link))).toMatchObject({ code: 'external_reference.key_duplicate' });
      await api.unlinkServiceExternalReference(SERVICE_IDS.maintenance, created.id, { reason: null }, created.version);
      const after = await api.listServiceExternalReferences(SERVICE_IDS.maintenance);
      expect(after.items.find((item) => item.id === created.id)?.syncStatus).toBe('Unlinked');
      expect(await failure(api.linkServiceExternalReference(SERVICE_IDS.discontinued, { ...link, externalKey: '1' }))).toMatchObject({ code: 'external_reference.target_not_active' });
      // El servicio de la ruta se busca antes que el sistema del cuerpo, como en mdm-api.
      const nowhere = '00000000-0000-4000-8000-000000000000';
      expect(await failure(api.linkServiceExternalReference(nowhere, { ...link, systemCode: 'NO_EXISTE' }))).toMatchObject({ status: 404 });
    });
  });

  describe('autorización supuesta (§8, G-680)', () => {
    it('el consultor no escribe: 403 auth.forbidden', async () => {
      const api = gateway({ role: 'CONSULTOR' });
      expect(await failure(api.createService(creation()))).toMatchObject({ status: 403, code: 'auth.forbidden' });
    });

    it('el integrador del ERP no mantiene servicios', async () => {
      const api = gateway({ role: 'INTEGRADOR_ERP' });
      const service = await api.getService(SERVICE_IDS.distribution);
      expect(await failure(api.blockService(service.id, { reason: null }, service.version))).toMatchObject({ status: 403 });
    });

    it('el responsable de servicios (`ums/mdm-suite.json`) tiene service.maintain, service.approve y service.catalog_admin, y no escribe fuera de SERVICE', () => {
      for (const operation of ['S-02', 'S-04', 'S-08', 'S-09', 'S-26', 'SC-07', 'SC-12', 'SC-16'] as const) expect(isGranted('RESPONSABLE_SERVICIOS', operation)).toBe(true);
      for (const operation of ['P-02', 'C-05', 'PL-03', 'TL-02', 'OT-02', 'VS-02', 'PD-02'] as const) expect(isGranted('RESPONSABLE_SERVICIOS', operation)).toBe(false);
      expect(canApproveServices('RESPONSABLE_SERVICIOS')).toBe(true);
    });

    it('el responsable de servicios aprueba lo que pidió otra persona, pero no lo propio', async () => {
      const store = new MdmMockStore();
      const silvia = gateway({ store, actor: SERVICE_ACTORS.carmen, role: 'RESPONSABLE_SERVICIOS' });
      const pending = await silvia.getService(SERVICE_IDS.pendingByOther);
      await silvia.approveServiceActivation(pending.id, { comment: null }, pending.version);
      expect(await silvia.getService(pending.id)).toMatchObject({ status: 'Active', activatedBy: SERVICE_ACTORS.carmen });
      const rosa = gateway({ store, actor: SERVICE_ACTORS.rosa, role: 'RESPONSABLE_SERVICIOS' });
      const own = await rosa.getService(SERVICE_IDS.pendingByRosa);
      expect(await failure(rosa.approveServiceActivation(own.id, { comment: null }, own.version))).toMatchObject({ status: 403, code: 'service.activation.self_approval' });
    });
  });

  describe('catálogos SC-01 a SC-05', () => {
    it('solo activos por omisión; los de país, filtrados por país', async () => {
      const api = gateway();
      expect((await api.listServiceCategories({ includeInactive: false })).items.some((item) => item.code === 'INSURANCE')).toBe(false);
      expect((await api.listServiceCategories({ includeInactive: true })).items.some((item) => item.code === 'INSURANCE')).toBe(true);
      const detractions = await api.listDetractionCodes({ countryCode: 'PE', includeInactive: false });
      // 0.10.0: la tasa va por tramos; sin fecha de vigencia citada no hay tramo, y `ratePercent` es la de hoy.
      expect(detractions.items.find((item) => item.code === 'PE-027')).toMatchObject({ officialCode: '027', ratePercent: null, rates: [] });
      expect(detractions.items.find((item) => item.code === 'PE-037')).toMatchObject({ ratePercent: 12, rates: [{ ratePercent: 12, validFrom: '2018-04-01', validTo: null }] });
      expect((await api.listTaxAffectationTypes({ countryCode: 'CL', includeInactive: false })).items).toEqual([]);
      expect((await api.listUnitsOfMeasure({ includeInactive: false })).items.find((item) => item.code === 'CONTAINER')).toMatchObject({ unEce20Code: null });
      expect((await api.listAdditionalDataProfiles({ includeInactive: false })).items.map((item) => item.code)).toEqual(['TRANSPORT', 'CUSTOMS', 'STORAGE']);
    });
  });
});
