import { formatCivilDate, localized } from '@suite/ui';
import type { AssignBlock, AssignmentField, AssignmentIssue } from '../../../domain/business-unit-assignment.ts';

/**
 * Microcopy de la pestaña «Unidades de negocio» de la ficha y de sus hojas D-MDM-20 a D-MDM-22 (PROP-MDM-006 §9.1 y §9.2).
 * Propuesta sin validar con usuarios (SU-MDM-15).
 */
const date = (value: string) => formatCivilDate(value);

export const BUSINESS_UNIT_TAB_TEXTS = localized({
  es: {
    filter: 'Mostrar',
    filters: { current: 'Vigentes', scheduled: 'Programadas', history: 'Historia', all: 'Todas' },
    assign: 'Asignar unidad de negocio',
    loadingSubject: 'las unidades de negocio',
    roleSuspended: (role: string) => `El rol ${role} está suspendido: sus unidades no están efectivas y no se pueden asignar otras.`,
    partySuspended: 'El socio de negocio está suspendido: sus unidades no están efectivas y no se pueden asignar otras.',
    historyOnly: 'Este socio de negocio ya no es empresa del grupo. Sus unidades de negocio se muestran como historia.',
    blocked: {
      party_suspended: 'No disponible mientras el socio de negocio esté suspendido.',
      role_suspended: 'No disponible mientras el rol Empresa del grupo esté suspendido.',
      role_not_current: 'Disponible cuando empiece la vigencia del rol Empresa del grupo.',
    } satisfies Readonly<Record<AssignBlock, string>>,
    readOnly: 'Solo lectura: no tienes permiso para asignar unidades de negocio.',
    noneAtAll: 'Esta empresa del grupo aún no tiene unidades de negocio. Asígnale las líneas con las que opera y los sistemas que usa en cada una.',
    noneIn: { current: 'No hay unidades de negocio vigentes.', scheduled: 'No hay unidades de negocio programadas.', history: 'No hay unidades de negocio en la historia.', all: 'No hay unidades de negocio.' },
    viewAll: 'Ver todas',
    caption: (code: string, total: number) => `Unidades de negocio de ${code}, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    columns: { unit: 'Unidad', systems: 'Sistemas', validity: 'Vigencia', status: 'Estado' },
    rowActions: 'Acciones',
    moreActions: (unit: string) => `Acciones de la unidad ${unit}`,
    /** Hoja de detalles de solo lectura (el «ver» de quien no edita la asignación). */
    viewTitle: (unit: string) => `Unidad de negocio ${unit}`,
    code: 'Código',
    observations: 'Observaciones',
    noObservations: 'Sin observaciones',
    endedBy: 'Terminada por',
    edit: 'Editar',
    end: 'Terminar',
    noSystems: 'Ningún sistema',
    systemWarning: (system: string) => `${system}: inactivo o de clientes; se conserva`,
    unitInactive: 'unidad desactivada en el catálogo',
    validity: (from: string, to: string | null) => (to === null ? `Desde ${date(from)}` : `${date(from)} – ${date(to)}`),
    annulled: (from: string) => `Anulada (empezaba el ${date(from)})`,
    status: { Scheduled: 'Programada', Current: 'Vigente', NotEffective: 'No efectiva', Expired: 'Vencida', Ended: 'Terminada' },
    reassignTitle: 'Unidades del rol anterior',
    reassignBody: 'La empresa tenía estas unidades con su rol anterior de empresa del grupo. Puedes volver a asignarlas con sus sistemas.',
    reassign: (unit: string) => `Volver a asignar ${unit}`,
  },
  en: {
    filter: 'Show',
    filters: { current: 'Current', scheduled: 'Scheduled', history: 'History', all: 'All' },
    assign: 'Assign business unit',
    loadingSubject: 'the business units',
    roleSuspended: (role: string) => `The ${role} role is suspended: its units aren't effective and no others can be assigned.`,
    partySuspended: "The business partner is suspended: its units aren't effective and no others can be assigned.",
    historyOnly: 'This business partner is no longer a group company. Its business units are shown as history.',
    blocked: {
      party_suspended: 'Not available while the business partner is suspended.',
      role_suspended: 'Not available while the Group company role is suspended.',
      role_not_current: 'Available once the Group company role takes effect.',
    } satisfies Readonly<Record<AssignBlock, string>>,
    readOnly: "Read-only: you don't have permission to assign business units.",
    noneAtAll: "This group company doesn't have business units yet. Assign the lines it operates and the systems it uses in each one.",
    noneIn: { current: 'There are no current business units.', scheduled: 'There are no scheduled business units.', history: 'There are no business units in the history.', all: 'There are no business units.' },
    viewAll: 'View all',
    caption: (code: string, total: number) => `Business units of ${code}, ${total} ${total === 1 ? 'result' : 'results'}`,
    columns: { unit: 'Unit', systems: 'Systems', validity: 'Validity', status: 'Status' },
    rowActions: 'Actions',
    moreActions: (unit: string) => `Actions for unit ${unit}`,
    viewTitle: (unit: string) => `Business unit ${unit}`,
    code: 'Code',
    observations: 'Notes',
    noObservations: 'No notes',
    endedBy: 'Ended by',
    edit: 'Edit',
    end: 'End',
    noSystems: 'No systems',
    systemWarning: (system: string) => `${system}: inactive or customer-owned; kept`,
    unitInactive: 'unit deactivated in the catalog',
    validity: (from: string, to: string | null) => (to === null ? `From ${date(from)}` : `${date(from)} – ${date(to)}`),
    annulled: (from: string) => `Annulled (was starting on ${date(from)})`,
    status: { Scheduled: 'Scheduled', Current: 'Current', NotEffective: 'Not effective', Expired: 'Expired', Ended: 'Ended' },
    reassignTitle: 'Units from the previous role',
    reassignBody: 'The company had these units with its previous group company role. You can assign them again with their systems.',
    reassign: (unit: string) => `Assign ${unit} again`,
  },
});

/**
 * Servicios ya asociados a la unidad, en la pestaña «Unidades de negocio» (API-MDM-004 0.12.0 S-28, `organizacion_arch#ADR-0296` D1.3):
 * solo lectura. Desde la organización no se asocian ni se terminan. Microcopy propuesta, sin validar con usuarios.
 */
export const UNIT_SERVICES_TEXTS = localized({
  es: {
    column: 'Servicios',
    show: (unit: string) => `Ver servicios de ${unit}`,
    hide: (unit: string) => `Ocultar servicios de ${unit}`,
    showShort: 'Ver servicios',
    hideShort: 'Ocultar servicios',
    loading: 'los servicios de la unidad',
    region: (unit: string) => `Servicios habilitados en ${unit}`,
    list: (usage: string, unit: string) => `Servicios de ${usage.toLowerCase()} de ${unit}`,
    usage: { SALE: 'Venta', PURCHASE: 'Compra' },
    none: { SALE: 'Ningún servicio de venta habilitado.', PURCHASE: 'Ningún servicio de compra habilitado.' },
    from: (date: string) => `desde ${date}`,
    notEffective: 'no efectiva: la unidad no está vigente',
    serviceStatus: { Draft: 'borrador', Active: 'activo', Blocked: 'bloqueado', Discontinued: 'descontinuado', Discarded: 'descartado' },
    more: 'Hay más de 200 asociaciones. Esta vista muestra las primeras 200.',
  },
  en: {
    column: 'Services',
    show: (unit: string) => `Show services of ${unit}`,
    hide: (unit: string) => `Hide services of ${unit}`,
    showShort: 'Show services',
    hideShort: 'Hide services',
    loading: "the unit's services",
    region: (unit: string) => `Services enabled in ${unit}`,
    list: (usage: string, unit: string) => `${usage} services of ${unit}`,
    usage: { SALE: 'Sales', PURCHASE: 'Purchase' },
    none: { SALE: 'No sales services enabled.', PURCHASE: 'No purchase services enabled.' },
    from: (date: string) => `from ${date}`,
    notEffective: "not effective: the unit isn't current",
    serviceStatus: { Draft: 'draft', Active: 'active', Blocked: 'blocked', Discontinued: 'discontinued', Discarded: 'discarded' },
    more: 'There are more than 200 associations. This view shows the first 200.',
  },
});

export const BUSINESS_UNIT_DIALOG_TEXTS = localized({
  es: {
    assignTitle: 'Asignar unidad de negocio',
    editTitle: (unit: string) => `Editar ${unit}`,
    assignSubmit: 'Asignar',
    save: 'Guardar',
    intro: (party: string, from: string) => `${party} · Empresa del grupo desde ${date(from)}`,
    loading: 'los catálogos de unidades y sistemas',
    unit: 'Unidad de negocio',
    unitHelp: 'Las activas del catálogo que la empresa no tiene en esas fechas.',
    unitFixed: 'Unidad de negocio',
    validFrom: 'Desde',
    validFromHelp: (from: string) => `No antes del ${date(from)}, inicio del rol Empresa del grupo.`,
    validTo: 'Hasta',
    validToRequiredHelp: (to: string) => `Obligatorio: el rol Empresa del grupo termina el ${date(to)}.`,
    validToHelp: 'Déjalo vacío si no tiene fecha de fin.',
    systems: 'Sistemas que usa',
    systemsHelp: 'Los de la suite y los del grupo que están activos, hasta 20. Opcional.',
    noSystems: 'Ningún sistema',
    instance: (system: string) => `Instancia de ${system} (opcional)`,
    noInstance: 'Sin instancia',
    keptSystem: (system: string) => `${system} está inactivo o pasó a ser de clientes: se conserva mientras no lo quites, pero no se podría añadir de nuevo.`,
    changeDate: 'Fecha de los cambios de sistemas',
    changeDateHelp: 'Primer día de uso de los sistemas que añadas y primer día sin uso de los que quites.',
    observations: 'Observaciones (opcional)',
    noUnits: 'No hay unidades de negocio activas en el catálogo. Pide a quien administra los catálogos que las registre.',
    noAssignableSystems: 'No hay sistemas de la suite ni del grupo activos. Pide a quien administra los catálogos que los registre o los clasifique en «Sistemas».',
    goToUnits: 'Ir a Unidades de negocio',
    goToSystems: 'Ir a Sistemas',
    fixed: (label: string, value: string) => `${label}: ${value}`,
    suiteSuffix: 'de la suite',
    groupSuffix: 'del grupo',
    keptSuffix: 'se conserva',
    assigned: (unit: string) => `Unidad ${unit} asignada.`,
    saved: 'Cambios guardados.',
    conflict: 'Otra persona cambió este socio de negocio mientras editabas. Tus cambios siguen aquí.',
    endTitle: (unit: string, party: string) => `¿Terminar ${unit} en ${party}?`,
    endBody: 'La unidad deja de estar vigente desde la fecha que indiques y sus sistemas quedan como historia. No se puede reactivar: para volver a operarla, asígnala de nuevo.',
    endDate: 'Termina el',
    endDateHelp: 'Último día de la unidad. Una programada que termina antes de empezar queda anulada.',
    reason: 'Motivo (opcional)',
    endConfirm: 'Terminar',
    ended: (unit: string) => `Unidad ${unit} terminada.`,
  },
  en: {
    assignTitle: 'Assign business unit',
    editTitle: (unit: string) => `Edit ${unit}`,
    assignSubmit: 'Assign',
    save: 'Save',
    intro: (party: string, from: string) => `${party} · Group company since ${date(from)}`,
    loading: 'the unit and system catalogs',
    unit: 'Business unit',
    unitHelp: "Active units in the catalog that the company doesn't have on those dates.",
    unitFixed: 'Business unit',
    validFrom: 'From',
    validFromHelp: (from: string) => `Not before ${date(from)}, start of the Group company role.`,
    validTo: 'To',
    validToRequiredHelp: (to: string) => `Required: the Group company role ends on ${date(to)}.`,
    validToHelp: 'Leave it empty if there is no end date.',
    systems: 'Systems used',
    systemsHelp: 'Active suite and group systems, up to 20. Optional.',
    noSystems: 'No systems',
    instance: (system: string) => `${system} instance (optional)`,
    noInstance: 'No instance',
    keptSystem: (system: string) => `${system} is inactive or became customer-owned: it's kept until you remove it, but it couldn't be added again.`,
    changeDate: 'Date of system changes',
    changeDateHelp: 'First day of use for systems you add and first day without use for systems you remove.',
    observations: 'Notes (optional)',
    noUnits: 'There are no active business units in the catalog. Ask the catalog administrator to register them.',
    noAssignableSystems: 'There are no active suite or group systems. Ask the catalog administrator to register them or classify them in «Systems».',
    goToUnits: 'Go to Business units',
    goToSystems: 'Go to Systems',
    fixed: (label: string, value: string) => `${label}: ${value}`,
    suiteSuffix: 'suite',
    groupSuffix: 'group',
    keptSuffix: 'kept',
    assigned: (unit: string) => `Unit ${unit} assigned.`,
    saved: 'Changes saved.',
    conflict: 'Someone else changed this business partner while you were editing. Your changes are still here.',
    endTitle: (unit: string, party: string) => `End ${unit} in ${party}?`,
    endBody: "The unit stops being current from the date you enter and its systems become history. It can't be reactivated: to operate it again, assign it again.",
    endDate: 'Ends on',
    endDateHelp: 'Last day of the unit. A scheduled unit that ends before it starts is annulled.',
    reason: 'Reason (optional)',
    endConfirm: 'End',
    ended: (unit: string) => `Unit ${unit} ended.`,
  },
});

const MESSAGES = localized<Readonly<Record<AssignmentField, (issue: AssignmentIssue) => string>>>({
  es: {
    businessUnitCode: (issue) =>
      issue.kind === 'overlap'
        ? `La empresa ya tiene esta unidad ${issue.validTo === null ? `desde el ${date(issue.validFrom)}` : `entre el ${date(issue.validFrom)} y el ${date(issue.validTo)}`}. Cambia las fechas o termina esa asignación.`
        : 'Elige la unidad de negocio.',
    validFrom: (issue) => dateMessage(issue, 'Escribe la fecha de inicio.'),
    validTo: (issue) => dateMessage(issue, 'Escribe la fecha de fin.'),
    systems: () => 'Elige como máximo 20 sistemas.',
    changeDate: (issue) => (issue.kind === 'outside_assignment' ? 'La fecha de los cambios debe caer dentro de la vigencia de la unidad.' : dateMessage(issue, 'Escribe la fecha de los cambios.')),
    observations: () => 'Las observaciones admiten hasta 500 caracteres.',
  },
  en: {
    businessUnitCode: (issue) =>
      issue.kind === 'overlap'
        ? `The company already has this unit ${issue.validTo === null ? `from ${date(issue.validFrom)}` : `between ${date(issue.validFrom)} and ${date(issue.validTo)}`}. Change the dates or end that assignment.`
        : 'Choose the business unit.',
    validFrom: (issue) => dateMessage(issue, 'Enter the start date.'),
    validTo: (issue) => dateMessage(issue, 'Enter the end date.'),
    systems: () => 'Choose up to 20 systems.',
    changeDate: (issue) => (issue.kind === 'outside_assignment' ? "The date of the changes must fall within the unit's validity." : dateMessage(issue, 'Enter the date of the changes.')),
    observations: () => 'Notes can be up to 500 characters.',
  },
});

/** Textos de las fechas que no dependen del campo (`required` lo pone cada campo). */
const DATE_TEXTS = localized({
  es: {
    requiredByRole: (to: string) => `Escribe la fecha de fin: el rol Empresa del grupo termina el ${date(to)}.`,
    beforeFrom: 'La fecha de fin no puede ser anterior a la de inicio.',
    outsideRoleOpen: (from: string) => `La vigencia debe estar dentro de la del rol Empresa del grupo (desde ${date(from)}).`,
    outsideRole: (from: string, to: string) => `La vigencia debe estar dentro de la del rol Empresa del grupo (del ${date(from)} al ${date(to)}).`,
    outsideAssignment: 'La fecha debe estar entre el día anterior al inicio y la fecha de fin de la unidad.',
    invalid: 'Escribe una fecha válida, con el formato dd/mm/aaaa.',
    endRequired: 'Escribe la fecha de término.',
  },
  en: {
    requiredByRole: (to: string) => `Enter the end date: the Group company role ends on ${date(to)}.`,
    beforeFrom: "The end date can't be earlier than the start date.",
    outsideRoleOpen: (from: string) => `The validity must fall within that of the Group company role (from ${date(from)}).`,
    outsideRole: (from: string, to: string) => `The validity must fall within that of the Group company role (from ${date(from)} to ${date(to)}).`,
    outsideAssignment: "The date must be between the day before the unit's start and its end date.",
    invalid: 'Enter a valid date, in dd/mm/yyyy format.',
    endRequired: 'Enter the end date.',
  },
});

function dateMessage(issue: AssignmentIssue, required: string): string {
  switch (issue.kind) {
    case 'required':
      return required;
    case 'required_by_role':
      return DATE_TEXTS.requiredByRole(issue.to);
    case 'before_from':
      return DATE_TEXTS.beforeFrom;
    case 'outside_role':
      return issue.to === null ? DATE_TEXTS.outsideRoleOpen(issue.from) : DATE_TEXTS.outsideRole(issue.from, issue.to);
    case 'outside_assignment':
      return DATE_TEXTS.outsideAssignment;
    default:
      return DATE_TEXTS.invalid;
  }
}

/** Mensaje de un campo del formulario: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function assignmentFieldMessage(field: AssignmentField, issue: AssignmentIssue): string {
  return MESSAGES[field](issue);
}

/** Mensaje de «Termina el» (D-MDM-22). */
export function endDateMessage(issue: AssignmentIssue): string {
  return dateMessage(issue, DATE_TEXTS.endRequired);
}
