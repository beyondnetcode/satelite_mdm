import {
  SERVICE_CODE_PATTERN,
  normalizeServiceCode,
  type CommentRequest,
  type CreateServiceRequest,
  type CreatedResponse,
  type ReasonRequest,
  type RequiredReasonRequest,
  type UpdateServiceRequest,
  type WriteResult,
} from '@mdm/contracts';
import { optionalDate, optionalText, requireText } from './context.ts';
import { conflict, forbidden, invalid, selfApproval, unprocessable } from './errors.ts';
import {
  admitSupplierRole,
  admitTreatment,
  assertActivationRequirements,
  assertNotFrozen,
  assertNotTerminal,
  event,
  newTreatment,
  optionalNote,
  record,
  requireCatalog,
  requireOrdered,
  requireReason,
  shapeTreatment,
  validateSupplierRole,
  validateTreatment,
  writeService,
  type ServiceContext,
  type ServiceEvent,
} from './service-rules.ts';
import { draftEditors, type ServiceRecord, type ServiceUsageRecord } from './service-store.ts';

/** Escrituras del servicio: alta, edición, descarte, activación con segundo usuario y ciclo de vida (S-02 a S-12). */

interface DescriptiveFields {
  readonly name: string;
  readonly invoiceDescription: string | null;
  readonly categoryCode: string;
  readonly unitOfMeasureCode: string;
  readonly additionalDataProfileCode: string | null;
  readonly isIntegratedLogisticsService: boolean;
  readonly validFrom: string | null;
  readonly validTo: string | null;
}

/** Lo que llega en el cuerpo: `isIntegratedLogisticsService` es opcional en el alta (`false`) y obligatorio en el `PUT`. */
type DescriptiveBody = Omit<DescriptiveFields, 'isIntegratedLogisticsService'> & { readonly isIntegratedLogisticsService?: unknown };

/** Estado de los catálogos de los campos descriptivos: `false` si el código asignado está desactivado. */
interface ActiveCatalogs {
  readonly category: boolean;
  readonly unit: boolean;
  readonly profile: boolean;
}

/** Booleano estricto: ausente en el alta es `false`; en el `PUT`, `400`. */
function integratedFlag(value: unknown, required: boolean): boolean {
  if (value === undefined) return required ? invalid('isIntegratedLogisticsService', 'validation.required') : false;
  if (typeof value !== 'boolean') return invalid('isIntegratedLogisticsService', 'validation.value_invalid');
  return value;
}

/**
 * Forma (`400`) de los ocho campos descriptivos, compartida por S-02 y S-04. En el `PUT` se envían siempre: sin
 * `isIntegratedLogisticsService`, `400` `validation.required`; con un valor que no es booleano, `validation.value_invalid`.
 */
function shapeDescriptive(request: DescriptiveBody, flagRequired: boolean): DescriptiveFields {
  const name = requireText('name', request.name, 200, 'name');
  const invoiceDescription = optionalText('invoiceDescription', request.invoiceDescription, 250, 'invoice_description');
  const categoryCode = requireText('categoryCode', request.categoryCode, 50, 'category');
  const unitOfMeasureCode = requireText('unitOfMeasureCode', request.unitOfMeasureCode, 50, 'unit_of_measure');
  const additionalDataProfileCode = optionalText('additionalDataProfileCode', request.additionalDataProfileCode, 50, 'additional_data_profile');
  const isIntegratedLogisticsService = integratedFlag(request.isIntegratedLogisticsService, flagRequired);
  const validFrom = optionalDate('validFrom', request.validFrom);
  const validTo = optionalDate('validTo', request.validTo);
  requireOrdered(validFrom, validTo);
  return { name, invoiceDescription, categoryCode, unitOfMeasureCode, additionalDataProfileCode, isIntegratedLogisticsService, validFrom, validTo };
}

/** Catálogos de los campos descriptivos: `422` si no existen; devuelve qué códigos están desactivados (`409` después). */
function validateDescriptive(context: ServiceContext, fields: DescriptiveFields): ActiveCatalogs {
  const { store } = context;
  return {
    category: requireCatalog(store.serviceCategories, fields.categoryCode, 'service.category_unknown'),
    unit: requireCatalog(store.unitsOfMeasure, fields.unitOfMeasureCode, 'service.unit_of_measure_unknown'),
    profile: fields.additionalDataProfileCode === null || requireCatalog(store.additionalDataProfiles, fields.additionalDataProfileCode, 'service.additional_data_profile_unknown'),
  };
}

interface Period {
  readonly validFrom: string;
  readonly validTo: string | null;
}

/** `400` del alta: código, campos, número de usos y forma de cada tratamiento. */
function shapeCreate(context: ServiceContext, request: CreateServiceRequest): { readonly rawCode: string; readonly fields: DescriptiveFields; readonly periods: Period[][] } {
  const rawCode = requireText('code', request.code, 100, 'code');
  const fields = shapeDescriptive(request, false);
  if (request.usages.length < 1 || request.usages.length > 2) invalid('usages', 'validation.usages_count');
  const periods = request.usages.map((usage, index) => {
    if (usage.taxTreatments.length > 10) invalid(`usages[${index}].taxTreatments`, 'validation.too_many_items');
    return usage.taxTreatments.map((treatment, position) => shapeTreatment(context, treatment, `usages[${index}].taxTreatments[${position}].`));
  });
  return { rawCode, fields, periods };
}

/** `409` de los catálogos del alta: todos los asignados, activos. */
function admitDescriptive(active: ActiveCatalogs): void {
  if (!active.category) conflict('service.category_inactive');
  if (!active.unit) conflict('service.unit_of_measure_inactive');
  if (!active.profile) conflict('service.additional_data_profile_inactive');
}

/** Usos del alta con sus tratamientos, ya admitidos (`409`). */
function buildUsages(context: ServiceContext, request: CreateServiceRequest, periods: readonly Period[][]): ServiceUsageRecord[] {
  if (new Set(request.usages.map((usage) => usage.kind)).size !== request.usages.length) conflict('service.usage.duplicate');
  return request.usages.map((usage, index) => {
    admitSupplierRole(context, usage.requiredSupplierRoleTypeCode);
    const built: ServiceUsageRecord = { kind: usage.kind, status: 'Open', requiredSupplierRoleTypeCode: usage.requiredSupplierRoleTypeCode, everActivated: false, taxTreatments: [], assignments: [] };
    usage.taxTreatments.forEach((treatment, position) => {
      const period = periods[index]?.[position] ?? { validFrom: context.clock.today(), validTo: null };
      admitTreatment(context, treatment, period, built.taxTreatments);
      built.taxTreatments.push(newTreatment(context, treatment, period));
    });
    return built;
  });
}

/** S-02: alta en `Draft` con uno o dos usos y sus tratamientos opcionales. `400` → `422` → `409`. */
export function createService(context: ServiceContext, request: CreateServiceRequest): CreatedResponse {
  const { rawCode, fields, periods } = shapeCreate(context, request);
  const code = normalizeServiceCode(rawCode);
  if (!SERVICE_CODE_PATTERN.test(code)) unprocessable('service.code_invalid');
  const active = validateDescriptive(context, fields);
  for (const usage of request.usages) {
    validateSupplierRole(context, usage.kind, usage.requiredSupplierRoleTypeCode);
    for (const treatment of usage.taxTreatments) validateTreatment(context, treatment);
  }
  if ([...context.store.services.values()].some((service) => service.code === code)) conflict('service.code_not_unique');
  admitDescriptive(active);
  const usages = buildUsages(context, request, periods);
  const service: ServiceRecord = {
    id: context.store.newId(),
    code,
    ...fields,
    status: 'Draft',
    version: 0,
    usages,
    activationRequest: null,
    firstActivatedAt: null,
    activatedBy: null,
    activationRequestedBy: null,
    createdAt: context.clock.now(),
    createdBy: context.actor,
    updatedAt: null,
    updatedBy: null,
    history: [],
  };
  const events: ServiceEvent[] = [
    event('ServiceDrafted'),
    ...usages.flatMap((usage) => [event('ServiceUsageEnabled', { usageKind: usage.kind }), ...usage.taxTreatments.map((item) => event('ServiceTaxTreatmentSet', { usageKind: usage.kind, taxTreatmentId: item.id }))]),
  ];
  context.store.services.set(service.id, service);
  const { version } = record(context, service, events);
  // El alta no es una modificación: la auditoría de cambio queda vacía.
  service.updatedAt = null;
  service.updatedBy = null;
  return { id: service.id, version };
}

/** `409` de la edición: congelado, unidad e inicio fijos tras activar, y catálogos desactivados que se asignan. */
function assertUpdatable(service: ServiceRecord, next: DescriptiveFields, active: ActiveCatalogs): void {
  assertNotFrozen(service);
  const activated = service.firstActivatedAt !== null;
  if (activated && next.unitOfMeasureCode !== service.unitOfMeasureCode) conflict('service.unit_of_measure_locked');
  if (activated && next.validFrom !== service.validFrom) conflict('service.valid_from_locked');
  // Un código desactivado solo choca si se asigna: el que ya tenía se conserva (D-046).
  admitDescriptive({
    category: active.category || next.categoryCode === service.categoryCode,
    unit: active.unit || next.unitOfMeasureCode === service.unitOfMeasureCode,
    profile: active.profile || next.additionalDataProfileCode === service.additionalDataProfileCode,
  });
}

/** Un evento por dato que cambia (API-MDM-004 §9). */
function changeEvents(service: ServiceRecord, next: DescriptiveFields): ServiceEvent[] {
  const changes: ReadonlyArray<readonly [boolean, string]> = [
    [next.name !== service.name, 'ServiceRenamed'],
    [next.invoiceDescription !== service.invoiceDescription, 'ServiceDescriptionChanged'],
    [next.categoryCode !== service.categoryCode, 'ServiceCategoryChanged'],
    [next.unitOfMeasureCode !== service.unitOfMeasureCode, 'ServiceUnitOfMeasureChanged'],
    [next.additionalDataProfileCode !== service.additionalDataProfileCode, 'ServiceAdditionalDataProfileChanged'],
    // Sin evento propio, como `mdm-api` (0.11.0): el cambio genérico `ServiceChanged` (sustituye a `ServicePackageChanged`).
    [next.isIntegratedLogisticsService !== service.isIntegratedLogisticsService, 'ServiceChanged'],
    [next.validFrom !== service.validFrom || next.validTo !== service.validTo, 'ServiceValidityChanged'],
  ];
  return changes.filter(([changed]) => changed).map(([, type]) => event(type));
}

/**
 * S-04: los ocho campos; tras activar, unidad e inicio fijos (`INV-SRV-07`) y cambiar «servicio integral logístico»
 * exige `service.approve`, como antes el paquete (PROPUESTA; el segundo usuario sigue sin decidir, G-681).
 */
export function updateService(context: ServiceContext, serviceId: string, request: UpdateServiceRequest, ifMatch: number): WriteResult {
  let fields: DescriptiveFields | null = null;
  let active: ActiveCatalogs = { category: true, unit: true, profile: true };
  const shaped = (): DescriptiveFields => fields ?? shapeDescriptive(request, true);
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      fields = shapeDescriptive(request, true);
    },
    authorize: (service) => {
      if (service.firstActivatedAt !== null && shaped().isIntegratedLogisticsService !== service.isIntegratedLogisticsService && !context.canApprove) forbidden();
    },
    validate: () => {
      active = validateDescriptive(context, shaped());
    },
    apply: (service) => {
      const next = shaped();
      assertUpdatable(service, next, active);
      const events = changeEvents(service, next);
      Object.assign(service, next);
      return { value: undefined, events };
    },
  });
}

/** S-05: descarta un borrador (terminal; el código no se reutiliza). */
export function discardService(context: ServiceContext, serviceId: string, request: ReasonRequest, ifMatch: number): WriteResult {
  let reason: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      reason = optionalNote('reason', request.reason);
    },
    apply: (service) => {
      assertNotTerminal(service);
      if (service.status !== 'Draft') conflict('service.not_draft');
      assertNotFrozen(service);
      service.status = 'Discarded';
      return { value: undefined, events: [event('ServiceDiscarded', { reason })] };
    },
  });
}

/** S-06: solicita la activación; comprueba `INV-SRV-03` y congela el borrador. */
export function requestActivation(context: ServiceContext, serviceId: string, request: CommentRequest, ifMatch: number): WriteResult {
  let comment: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      comment = optionalNote('comment', request.comment);
    },
    apply: (service) => {
      assertNotTerminal(service);
      if (service.status !== 'Draft') conflict('service.not_draft');
      if (service.activationRequest !== null) conflict('service.activation.pending');
      assertActivationRequirements(context, service);
      service.activationRequest = { requestedBy: context.actor, requestedAt: context.clock.now(), comment };
      return { value: undefined, events: [event('ServiceActivationRequested', { comment })] };
    },
  });
}

/** S-07: retira la solicitud; el borrador vuelve a ser editable. */
export function withdrawActivation(context: ServiceContext, serviceId: string, request: ReasonRequest, ifMatch: number): WriteResult {
  let reason: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      reason = optionalNote('reason', request.reason);
    },
    apply: (service) => {
      assertNotTerminal(service);
      if (service.activationRequest === null) conflict('service.activation.not_requested');
      service.activationRequest = null;
      return { value: undefined, events: [event('ServiceActivationRequestWithdrawn', { reason })] };
    },
  });
}

/** Regla del segundo usuario (§3.2 regla 1): ni quien dio de alta, ni quien solicitó, ni quien cambió el borrador. */
function assertSecondUser(context: ServiceContext, service: ServiceRecord): void {
  const own = service.createdBy === context.actor || service.activationRequest?.requestedBy === context.actor;
  if (own || (service.activationRequest !== null && draftEditors(service).includes(context.actor))) selfApproval();
}

/** S-08: aprueba; el servicio pasa a `Active` y sus usos abiertos quedan activados. */
export function approveActivation(context: ServiceContext, serviceId: string, request: CommentRequest, ifMatch: number): WriteResult {
  let comment: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      comment = optionalNote('comment', request.comment);
    },
    authorize: (service) => assertSecondUser(context, service),
    apply: (service) => {
      assertNotTerminal(service);
      const pending = service.activationRequest;
      if (pending === null) return conflict('service.activation.not_requested');
      // Se comprueban otra vez: un catálogo pudo desactivarse entretanto. La solicitud sigue pendiente.
      assertActivationRequirements(context, service);
      service.status = 'Active';
      service.activationRequest = null;
      service.firstActivatedAt = context.clock.now();
      service.activatedBy = context.actor;
      service.activationRequestedBy = pending.requestedBy;
      for (const usage of service.usages) if (usage.status === 'Open') usage.everActivated = true;
      return { value: undefined, events: [event('ServiceActivated', { comment })] };
    },
  });
}

/** S-09: rechaza con motivo; el servicio sigue en `Draft` y editable. */
export function rejectActivation(context: ServiceContext, serviceId: string, request: RequiredReasonRequest, ifMatch: number): WriteResult {
  let reason = '';
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      reason = requireReason(request.reason);
    },
    authorize: (service) => assertSecondUser(context, service),
    apply: (service) => {
      assertNotTerminal(service);
      if (service.activationRequest === null) conflict('service.activation.not_requested');
      service.activationRequest = null;
      return { value: undefined, events: [event('ServiceActivationRejected', { reason })] };
    },
  });
}

/** S-10: bloquea un `Active` (reversible). */
export function blockService(context: ServiceContext, serviceId: string, request: ReasonRequest, ifMatch: number): WriteResult {
  let reason: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      reason = optionalNote('reason', request.reason);
    },
    apply: (service) => {
      assertNotTerminal(service);
      if (service.status !== 'Active') conflict('service.not_active');
      service.status = 'Blocked';
      return { value: undefined, events: [event('ServiceBlocked', { reason })] };
    },
  });
}

/** S-11: desbloquea un `Blocked`. */
export function unblockService(context: ServiceContext, serviceId: string, request: ReasonRequest, ifMatch: number): WriteResult {
  let reason: string | null = null;
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      reason = optionalNote('reason', request.reason);
    },
    apply: (service) => {
      assertNotTerminal(service);
      if (service.status !== 'Blocked') conflict('service.not_blocked');
      service.status = 'Active';
      return { value: undefined, events: [event('ServiceUnblocked', { reason })] };
    },
  });
}

/** S-12: descontinúa un `Active` o `Blocked` (terminal); `validTo` a hoy, o a `validFrom` si aún no empezó, salvo que acabara antes. */
export function discontinueService(context: ServiceContext, serviceId: string, request: RequiredReasonRequest, ifMatch: number): WriteResult {
  let reason = '';
  return writeService(context, serviceId, ifMatch, {
    shape: () => {
      reason = requireReason(request.reason);
    },
    apply: (service) => {
      assertNotTerminal(service);
      if (service.status !== 'Active' && service.status !== 'Blocked') conflict('service.not_active');
      const today = context.clock.today();
      service.status = 'Discontinued';
      const last = service.validFrom !== null && service.validFrom > today ? service.validFrom : today;
      if (service.validTo === null || service.validTo > last) service.validTo = last;
      return { value: undefined, events: [event('ServiceDiscontinued', { reason })] };
    },
  });
}
