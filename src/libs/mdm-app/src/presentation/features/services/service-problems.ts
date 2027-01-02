import { localized } from '@suite/ui';
import { MdmNetworkError, problemFrom, type MdmErrorCode } from '@mdm/contracts';
import { externalKeyProblemField } from '../../common/ExternalKeyFields.tsx';
import { problemSentence, problemText, type ProblemText } from '../../common/problem-text.ts';
import type { ServiceField } from '../../../domain/service-form.ts';

/**
 * Mensajes de los errores del maestro de servicios (API-MDM-004 §6.1). El `code` no se muestra: se registra
 * (`logProblem`). Lo transversal (red, `403` `auth.forbidden`, `500`) cae al texto común de MDM.
 */

interface Entry {
  readonly message: string;
  readonly hint?: string;
  readonly reload?: boolean;
  /** Campo del formulario donde se pinta, si lo hay (UI-MDM-003 §4). */
  readonly field?: ServiceField;
}

const CHANGED = localized<Entry>({
  es: { message: 'El servicio cambió de estado mientras lo veías.', reload: true },
  en: { message: 'The service changed status while you were viewing it.', reload: true },
});

const FALLBACK_TEXTS = localized({
  es: { field: 'Revisa este dato.' },
  en: { field: 'Check this field.' },
});

const ENTRIES = localized<Partial<Readonly<Record<MdmErrorCode, Entry>>>>({
  es: {
    'service.code_invalid': { message: 'El código no es válido: de 2 a 20 caracteres, mayúsculas, números y guiones.', field: 'code' },
    'service.code_not_unique': { message: 'Ya existe un servicio con este código, aunque esté descontinuado o descartado.', hint: 'Usa otro código.', field: 'code' },
    'service.category_unknown': { message: 'Esta categoría ya no existe.', hint: 'Elige otra.', field: 'categoryCode' },
    'service.category_inactive': { message: 'Esta categoría está desactivada.', hint: 'Elige otra.', field: 'categoryCode' },
    'service.unit_of_measure_unknown': { message: 'Esta unidad de medida ya no existe.', hint: 'Elige otra.', field: 'unitOfMeasureCode' },
    'service.unit_of_measure_inactive': { message: 'Esta unidad de medida está desactivada.', hint: 'Elige otra.', field: 'unitOfMeasureCode' },
    'service.additional_data_profile_unknown': { message: 'Este perfil de datos adicionales ya no existe.', field: 'additionalDataProfileCode' },
    'service.additional_data_profile_inactive': { message: 'Este perfil de datos adicionales está desactivado.', field: 'additionalDataProfileCode' },
    'service.unit_of_measure_locked': { message: 'La unidad de medida no cambia desde la activación.', hint: 'Si cambió el negocio, descontinúa este servicio y crea otro.', field: 'unitOfMeasureCode' },
    'service.valid_from_locked': { message: 'La fecha de inicio no cambia desde la activación.', field: 'validFrom' },
    'service.not_draft': CHANGED,
    'service.not_active': CHANGED,
    'service.not_blocked': CHANGED,
    'service.discontinued': { message: 'Este servicio está descontinuado y ya no se puede modificar.', reload: true },
    'service.discarded': { message: 'Este borrador está descartado y ya no se puede modificar.', reload: true },
    'service.activation.pending': { message: 'Hay una solicitud de activación pendiente: el servicio no se puede modificar.', hint: 'Retírala o espera a que se apruebe o rechace.', reload: true },
    'service.activation.not_requested': { message: 'La solicitud ya no está pendiente: otra persona la aprobó, la rechazó o la retiró.', reload: true },
    'service.activation.requirements_unmet': { message: 'Falta un requisito para activar el servicio o abrir el uso.' },
    'service.activation.self_approval': { message: 'La activación debe aprobarla otra persona: tú diste de alta, editaste o solicitaste este servicio.' },
    'service.usage.duplicate': { message: 'El servicio ya tiene ese uso.', reload: true },
    'service.usage.last_one': { message: 'Es el único uso del servicio: no se puede retirar.' },
    'service.usage.was_activated': { message: 'Este uso ya estuvo activo: no se retira, se bloquea.' },
    'service.usage.already_blocked': CHANGED,
    'service.usage.not_blocked': CHANGED,
    'service.usage.supplier_role_only_purchase': { message: 'El tipo de rol del proveedor solo aplica a la compra.' },
    'service.usage.supplier_role_type_unknown': { message: 'Este tipo de rol ya no existe.', hint: 'Elige otro.', field: 'supplierRoleTypeCode' },
    'service.usage.supplier_role_type_inactive': { message: 'Este tipo de rol está desactivado.', hint: 'Elige otro.', field: 'supplierRoleTypeCode' },
    'service.tax_treatment.country_unsupported': { message: 'Aún no hay catálogo tributario para ese país.', hint: 'Elige otro.' },
    'service.tax_treatment.affectation_unknown': { message: 'Esta afectación tributaria no existe para ese país.' },
    'service.tax_treatment.detraction_unknown': { message: 'Esta detracción no existe para ese país.' },
    'service.tax_treatment.affectation_inactive': { message: 'Esta afectación tributaria está desactivada.', hint: 'Elige otra.' },
    'service.tax_treatment.detraction_inactive': { message: 'Esta detracción está desactivada.', hint: 'Elige otra.' },
    'service.tax_treatment.overlap': { message: 'Ya hay un tratamiento de ese país en esas fechas.', hint: 'Vence el actual el día anterior y añade el nuevo.' },
    'service.tax_treatment.already_ended': { message: 'Este tratamiento ya estaba vencido.', reload: true },
    'service.tax_treatment.last_current': { message: 'Es el último tratamiento vigente de un uso abierto: el servicio quedaría sin tributación.', hint: 'Añade antes el que lo reemplaza.' },
    // Asociación del uso con empresa y unidad (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1.2): el cliente ramifica por el código.
    'service.usage_assignment.party_unknown': { message: 'Esa empresa ya no existe en el maestro.', hint: 'Recarga y elige otra.', reload: true },
    'service.usage_assignment.business_unit_unknown': { message: 'Esa unidad de negocio ya no existe en el catálogo.', hint: 'Elige otra.' },
    'service.usage_assignment.business_unit_not_assigned': {
      message: 'La unidad de negocio no está asignada a esa empresa en la fecha de inicio.',
      hint: 'Cambia la fecha «Desde» para que caiga dentro de la vigencia de la unidad, o asígnale antes la unidad a la empresa.',
    },
    'service.usage_assignment.establishment_unknown': { message: 'Esa sede no es de la empresa elegida.', hint: 'Marca una sede de esa empresa.' },
    'service.usage_assignment.establishment_inactive': { message: 'Esa sede está cerrada o inactiva.', hint: 'Marca una sede activa.' },
    'service.usage_assignment.business_unit_inactive': { message: 'Esa unidad de negocio está desactivada en el catálogo.', hint: 'Elige otra o pide que la reactiven.' },
    'service.usage_assignment.overlap': {
      message: 'Este uso ya está asociado a esa empresa y unidad en esas fechas.',
      hint: 'Cambia las fechas o termina antes la asociación que se cruza.',
    },
    'service.usage_assignment.already_ended': { message: 'Esta asociación ya estaba terminada.', reload: true },
    'external_reference.target_not_active': { message: 'No se puede vincular: el servicio está descontinuado o descartado.', reload: true },
    'external_reference.key_duplicate': { message: 'Esa clave del ERP ya está vinculada a otro objeto, aunque esté desvinculada.' },
    'external_reference.already_unlinked': { message: 'Esta referencia ya estaba desvinculada.', reload: true },
    'validation.reason_required': { message: 'Indica el motivo.' },
    'validation.valid_to_before_valid_from': { message: 'La fecha de fin no puede ser anterior a la de inicio.', field: 'validTo' },
  },
  en: {
    'service.code_invalid': { message: 'The code isn’t valid: 2 to 20 characters, uppercase letters, numbers and hyphens.', field: 'code' },
    'service.code_not_unique': { message: 'A service with this code already exists, even if discontinued or discarded.', hint: 'Use another code.', field: 'code' },
    'service.category_unknown': { message: 'This category no longer exists.', hint: 'Choose another.', field: 'categoryCode' },
    'service.category_inactive': { message: 'This category is deactivated.', hint: 'Choose another.', field: 'categoryCode' },
    'service.unit_of_measure_unknown': { message: 'This unit of measure no longer exists.', hint: 'Choose another.', field: 'unitOfMeasureCode' },
    'service.unit_of_measure_inactive': { message: 'This unit of measure is deactivated.', hint: 'Choose another.', field: 'unitOfMeasureCode' },
    'service.additional_data_profile_unknown': { message: 'This additional data profile no longer exists.', field: 'additionalDataProfileCode' },
    'service.additional_data_profile_inactive': { message: 'This additional data profile is deactivated.', field: 'additionalDataProfileCode' },
    'service.unit_of_measure_locked': { message: 'The unit of measure can’t change after activation.', hint: 'If the business changed, discontinue this service and create another.', field: 'unitOfMeasureCode' },
    'service.valid_from_locked': { message: 'The start date can’t change after activation.', field: 'validFrom' },
    'service.not_draft': CHANGED,
    'service.not_active': CHANGED,
    'service.not_blocked': CHANGED,
    'service.discontinued': { message: 'This service is discontinued and can no longer be changed.', reload: true },
    'service.discarded': { message: 'This draft is discarded and can no longer be changed.', reload: true },
    'service.activation.pending': { message: 'There is a pending activation request: the service can’t be changed.', hint: 'Withdraw it or wait until it is approved or rejected.', reload: true },
    'service.activation.not_requested': { message: 'The request is no longer pending: someone else approved, rejected or withdrew it.', reload: true },
    'service.activation.requirements_unmet': { message: 'A requirement to activate the service or open the usage is missing.' },
    'service.activation.self_approval': { message: 'Someone else must approve the activation: you created, edited or requested this service.' },
    'service.usage.duplicate': { message: 'The service already has that usage.', reload: true },
    'service.usage.last_one': { message: 'It is the service’s only usage: it can’t be removed.' },
    'service.usage.was_activated': { message: 'This usage was already active: it isn’t removed, it is blocked.' },
    'service.usage.already_blocked': CHANGED,
    'service.usage.not_blocked': CHANGED,
    'service.usage.supplier_role_only_purchase': { message: 'The supplier role type only applies to purchase.' },
    'service.usage.supplier_role_type_unknown': { message: 'This role type no longer exists.', hint: 'Choose another.', field: 'supplierRoleTypeCode' },
    'service.usage.supplier_role_type_inactive': { message: 'This role type is deactivated.', hint: 'Choose another.', field: 'supplierRoleTypeCode' },
    'service.tax_treatment.country_unsupported': { message: 'There is no tax catalog for that country yet.', hint: 'Choose another.' },
    'service.tax_treatment.affectation_unknown': { message: 'This tax category doesn’t exist for that country.' },
    'service.tax_treatment.detraction_unknown': { message: 'This detraction doesn’t exist for that country.' },
    'service.tax_treatment.affectation_inactive': { message: 'This tax category is deactivated.', hint: 'Choose another.' },
    'service.tax_treatment.detraction_inactive': { message: 'This detraction is deactivated.', hint: 'Choose another.' },
    'service.tax_treatment.overlap': { message: 'There is already a treatment for that country on those dates.', hint: 'Expire the current one the day before and add the new one.' },
    'service.tax_treatment.already_ended': { message: 'This treatment was already expired.', reload: true },
    'service.tax_treatment.last_current': { message: 'It is the last current treatment of an open usage: the service would be left without taxes.', hint: 'Add its replacement first.' },
    // Asociación del uso con empresa y unidad (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1.2): el cliente ramifica por el código.
    'service.usage_assignment.party_unknown': { message: 'That company no longer exists in master data.', hint: 'Reload and choose another.', reload: true },
    'service.usage_assignment.business_unit_unknown': { message: 'That business unit no longer exists in the catalog.', hint: 'Choose another.' },
    'service.usage_assignment.business_unit_not_assigned': {
      message: 'The business unit isn’t assigned to that company on the start date.',
      hint: 'Change the “From” date so it falls within the unit’s validity, or assign the unit to the company first.',
    },
    'service.usage_assignment.establishment_unknown': { message: 'That site doesn’t belong to the chosen company.', hint: 'Select a site of that company.' },
    'service.usage_assignment.establishment_inactive': { message: 'That site is closed or inactive.', hint: 'Select an active site.' },
    'service.usage_assignment.business_unit_inactive': { message: 'That business unit is deactivated in the catalog.', hint: 'Choose another or ask for it to be reactivated.' },
    'service.usage_assignment.overlap': {
      message: 'This usage is already assigned to that company and unit on those dates.',
      hint: 'Change the dates or first end the overlapping assignment.',
    },
    'service.usage_assignment.already_ended': { message: 'This assignment was already ended.', reload: true },
    'external_reference.target_not_active': { message: 'Can’t link: the service is discontinued or discarded.', reload: true },
    'external_reference.key_duplicate': { message: 'That ERP key is already linked to another object, even if unlinked.' },
    'external_reference.already_unlinked': { message: 'This reference was already unlinked.', reload: true },
    'validation.reason_required': { message: 'Enter the reason.' },
    'validation.valid_to_before_valid_from': { message: 'The end date can’t be earlier than the start date.', field: 'validTo' },
  },
});

/** Códigos con texto propio del maestro de servicios (la prueba de cobertura de errores los cruza con los OpenAPI). */
export const SERVICE_PROBLEM_CODES: ReadonlySet<string> = new Set(Object.keys(ENTRIES));

/** Texto del error de una escritura del servicio; lo que no es del maestro, el común de MDM. */
export function serviceProblemText(error: unknown): ProblemText {
  if (error instanceof MdmNetworkError) return problemText(error);
  const problem = problemFrom(error);
  const entry = problem === null ? undefined : ENTRIES[problem.code];
  if (entry === undefined) return problemText(error, { notFoundSubject: 'el servicio' });
  return { message: entry.message, hint: entry.hint ?? null, reload: entry.reload ?? false };
}

/** Campo del formulario al que pertenece el error, si lo tiene; los `400` `validation.failed`, por su ruta. */
export function serviceProblemField(error: unknown): { readonly field: ServiceField; readonly message: string } | null {
  const problem = problemFrom(error);
  if (problem === null) return null;
  // 0.6.0 (G-564): la regla única del catálogo de sistemas externos se pinta en su selector.
  const choice = externalKeyProblemField(error);
  if (choice !== null) return { field: choice, message: problemSentence(error) };
  const entry = ENTRIES[problem.code];
  if (entry?.field !== undefined) return { field: entry.field, message: entry.message };
  if (problem.code !== 'validation.failed') return null;
  const [path] = Object.keys(problem.errors);
  const known: readonly ServiceField[] = ['code', 'name', 'invoiceDescription', 'categoryCode', 'unitOfMeasureCode', 'additionalDataProfileCode', 'isIntegratedLogisticsService', 'validFrom', 'validTo'];
  const field = known.find((item) => item === path);
  return field === undefined ? null : { field, message: FALLBACK_TEXTS.field };
}
