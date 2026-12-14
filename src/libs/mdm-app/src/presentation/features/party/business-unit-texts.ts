import { formatCivilDate } from '@suite/ui';
import type { AssignBlock, AssignmentField, AssignmentIssue } from '../../../domain/business-unit-assignment.ts';

/**
 * Microcopy de la pestaña «Unidades de negocio» de la ficha y de sus hojas D-MDM-20 a D-MDM-22 (PROP-MDM-006 §9.1 y §9.2).
 * Propuesta sin validar con usuarios (SU-MDM-15).
 */
const date = (value: string) => formatCivilDate(value);

export const BUSINESS_UNIT_TAB_TEXTS = {
  filter: 'Mostrar',
  filters: { current: 'Vigentes', scheduled: 'Programadas', history: 'Historia', all: 'Todas' },
  assign: 'Asignar unidad de negocio',
  loadingSubject: 'las unidades de negocio',
  roleSuspended: (role: string) => `El rol ${role} está suspendido: sus unidades no están efectivas y no se pueden asignar otras.`,
  partySuspended: 'La organización está suspendida: sus unidades no están efectivas y no se pueden asignar otras.',
  historyOnly: 'Esta organización ya no es empresa del grupo. Sus unidades de negocio se muestran como historia.',
  blocked: {
    party_suspended: 'No disponible mientras la organización esté suspendida.',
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
} as const;

/**
 * Servicios ya asociados a la unidad, en la pestaña «Unidades de negocio» (API-MDM-004 0.12.0 S-28, `organizacion_arch#ADR-0296` D1.3):
 * solo lectura. Desde la organización no se asocian ni se terminan. Microcopy propuesta, sin validar con usuarios.
 */
export const UNIT_SERVICES_TEXTS = {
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
} as const;

export const BUSINESS_UNIT_DIALOG_TEXTS = {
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
  conflict: 'Otra persona cambió esta organización mientras editabas. Tus cambios siguen aquí.',
  endTitle: (unit: string, party: string) => `¿Terminar ${unit} en ${party}?`,
  endBody: 'La unidad deja de estar vigente desde la fecha que indiques y sus sistemas quedan como historia. No se puede reactivar: para volver a operarla, asígnala de nuevo.',
  endDate: 'Termina el',
  endDateHelp: 'Último día de la unidad. Una programada que termina antes de empezar queda anulada.',
  reason: 'Motivo (opcional)',
  endConfirm: 'Terminar',
  ended: (unit: string) => `Unidad ${unit} terminada.`,
} as const;

const MESSAGES: Readonly<Record<AssignmentField, (issue: AssignmentIssue) => string>> = {
  businessUnitCode: (issue) =>
    issue.kind === 'overlap'
      ? `La empresa ya tiene esta unidad ${issue.validTo === null ? `desde el ${date(issue.validFrom)}` : `entre el ${date(issue.validFrom)} y el ${date(issue.validTo)}`}. Cambia las fechas o termina esa asignación.`
      : 'Elige la unidad de negocio.',
  validFrom: (issue) => dateMessage(issue, 'Escribe la fecha de inicio.'),
  validTo: (issue) => dateMessage(issue, 'Escribe la fecha de fin.'),
  systems: () => 'Elige como máximo 20 sistemas.',
  changeDate: (issue) => (issue.kind === 'outside_assignment' ? 'La fecha de los cambios debe caer dentro de la vigencia de la unidad.' : dateMessage(issue, 'Escribe la fecha de los cambios.')),
  observations: () => 'Las observaciones admiten hasta 500 caracteres.',
};

function dateMessage(issue: AssignmentIssue, required: string): string {
  switch (issue.kind) {
    case 'required':
      return required;
    case 'required_by_role':
      return `Escribe la fecha de fin: el rol Empresa del grupo termina el ${date(issue.to)}.`;
    case 'before_from':
      return 'La fecha de fin no puede ser anterior a la de inicio.';
    case 'outside_role':
      return issue.to === null
        ? `La vigencia debe estar dentro de la del rol Empresa del grupo (desde ${date(issue.from)}).`
        : `La vigencia debe estar dentro de la del rol Empresa del grupo (del ${date(issue.from)} al ${date(issue.to)}).`;
    case 'outside_assignment':
      return 'La fecha debe estar entre el día anterior al inicio y la fecha de fin de la unidad.';
    default:
      return 'Escribe una fecha válida, con el formato dd/mm/aaaa.';
  }
}

/** Mensaje de un campo del formulario: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function assignmentFieldMessage(field: AssignmentField, issue: AssignmentIssue): string {
  return MESSAGES[field](issue);
}

/** Mensaje de «Termina el» (D-MDM-22). */
export function endDateMessage(issue: AssignmentIssue): string {
  return dateMessage(issue, 'Escribe la fecha de término.');
}
