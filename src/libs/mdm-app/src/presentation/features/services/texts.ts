import type { ServiceStatus, ServiceUsageAssignmentEstablishment, UsageKind, UsageStatus } from '@mdm/contracts';
import { formatCivilDate } from '@suite/ui';
import type { ServiceIssue } from '../../../domain/service-form.ts';

/**
 * Microcopy de «Servicios» (UI-MDM-003). Propuesta sin revisión de UX ni de negocio (SU-UI-SRV-04, G-685): «el
 * servicio» es masculino. Los códigos del contrato (`eventType`, `unmetRequirements`) se traducen aquí; uno nuevo cae a
 * su texto genérico (enumeraciones abiertas).
 */

export const USAGE_LABEL: Readonly<Record<UsageKind, string>> = { SALE: 'Venta', PURCHASE: 'Compra' };

export const SERVICE_STATUS_LABEL: Readonly<Record<ServiceStatus, string>> = {
  Draft: 'Borrador',
  Active: 'Activo',
  Blocked: 'Bloqueado',
  Discontinued: 'Descontinuado',
  Discarded: 'Descartado',
};

export const USAGE_STATUS_LABEL: Readonly<Record<UsageStatus, string>> = { Open: 'Abierto', Blocked: 'Bloqueado' };

export const SERVICES_TEXTS = {
  title: 'Servicios',
  newService: 'Nuevo servicio',
  searchLabel: 'Buscar por código o nombre',
  textField: 'Código o nombre',
  sheetField: 'Ver todos los servicios en la sábana',
  sheetFieldHelp: 'Una grilla con todos los servicios; los demás criterios la acotan.',
  placeFieldHelp: 'De la empresa interna aplicada. Si cambias de empresa, se quita.',
  textSuggestion: (text: string) => `Buscar «${text}» en código y nombre`,
  suggestionsTitle: 'Servicios que coinciden',
  usageChip: 'Uso',
  anyUsage: 'Todos los usos',
  statusChip: 'Estado',
  anyStatus: 'Todos menos descartados',
  categoryChip: 'Categoría',
  anyCategory: 'Todas las categorías',
  measureChip: 'Unidad de medida',
  anyMeasure: 'Todas',
  integratedChip: 'Servicio integral',
  anyIntegrated: 'Todos',
  integratedYes: 'Sí',
  integratedNo: 'No',
  /** Insignia de la columna «SIL»; el lector la anuncia completa. */
  integratedBadge: 'SIL',
  integratedBadgeLabel: 'Servicio integral logístico',
  pendingChip: 'Pendientes de aprobación',
  sheet: 'Todos',
  clear: 'Limpiar',
  count: (total: number) => (total === 1 ? '1 servicio' : `${total} servicios`),
  loading: 'los servicios',
  caption: (total: number) => `Servicios, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  empty: 'No hay servicios con esos criterios',
  companyChip: 'Empresa interna',
  anyCompany: 'Sin empresa',
  unitChip: 'Unidad de negocio',
  anyUnit: 'Sin unidad',
  siteChip: 'Sede',
  anySite: 'Sin sede',
  idleTitle: 'Busca un servicio para ver resultados.',
  idleHelp: '«Todos» muestra todos los servicios en una grilla. Los filtros se combinan y la acotan.',
  sheetCaption: (total: number) => `Todos los servicios, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  sheetPartial: 'La vista «Todos» muestra solo el primer tramo. Afina un filtro para ver el resto.',
  noSite: 'Sin sede',
  /** La API no informa la sede de la asociación (G-1256). */
  siteUnknown: 'Sin dato',
  sliceEmptyCompany: 'Ningún servicio vigente está asignado a esa empresa.',
  sliceEmptyUnit: 'Ningún servicio vigente está asignado a esa unidad de la empresa.',
  sliceEmptySite: 'Ningún servicio vigente está asignado a esa sede.',
  sliceEmptyJoint: 'Ningún servicio vigente coincide con esos criterios.',
  sliceEmptyMeasure: 'Ningún servicio vigente de esa unidad de medida está asignado a esa empresa.',
  sliceCaption: (total: number) => `Servicios de la empresa, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  loadMore: 'Cargar más',
  usageBlocked: (usage: string) => `${usage} bloqueada`,
  noValidity: 'Sin vigencia',
  validity: (from: string | null, to: string | null) =>
    from === null ? 'Sin vigencia' : to === null ? `Desde ${formatCivilDate(from)}` : `${formatCivilDate(from)} – ${formatCivilDate(to)}`,
} as const;

export const COLUMN_TEXTS = {
  code: 'Código',
  name: 'Nombre',
  category: 'Categoría',
  unit: 'Unidad',
  usages: 'Usos',
  /** Columna «SIL»: el encabezado visible es la sigla y el accesible, el nombre completo. */
  integrated: 'SIL',
  integratedLabel: 'Servicio integral logístico',
  status: 'Estado',
  validity: 'Vigencia',
} as const;

export const STATE_TEXTS = {
  draft: 'Borrador',
  pending: 'Pendiente de aprobación',
  active: 'Activo',
  outOfValidity: 'Fuera de vigencia',
  starts: (date: string) => `empieza el ${formatCivilDate(date)}`,
  ended: (date: string) => `venció el ${formatCivilDate(date)}`,
  blocked: 'Bloqueado',
  discontinued: 'Descontinuado',
  discarded: 'Descartado',
} as const;

export const DETAIL_TEXTS = {
  back: 'Servicios',
  loadingSubject: 'el servicio',
  notFound: 'No encontramos este servicio. Puede que el enlace esté mal.',
  actions: 'Acciones',
  sections: 'Secciones del servicio',
  tabData: 'Datos',
  tabUsages: 'Usos y tributación',
  tabAssignments: 'Empresas y unidades',
  tabReferences: 'Referencias externas',
  tabHistory: 'Historial',
  sectionHeading: (tab: string, code: string) => `${tab} de ${code}`,
  pendingTitle: 'Pendiente de aprobación',
  pendingBody: (by: string, at: string) => `Solicitada por ${by} el ${at}.`,
  pendingComment: (comment: string) => `Comentario: «${comment}»`,
  selfApprovalNote: 'La activación debe aprobarla otra persona: tú diste de alta o solicitaste este servicio.',
  approve: 'Aprobar activación',
  reject: 'Rechazar',
  withdraw: 'Retirar solicitud',
  blockedNotice: 'Bloqueado: no se usa en líneas nuevas.',
  discontinuedNotice: (date: string | null) => (date === null ? 'Descontinuado: solo lectura.' : `Descontinuado el ${formatCivilDate(date)}: solo lectura.`),
  discardedNotice: 'Borrador descartado: solo lectura. El código no se reutiliza.',
  conflict: 'Otra persona cambió este servicio. Recarga para ver la versión actual.',
  reload: 'Recargar',
  requestActivation: 'Solicitar activación',
  discard: 'Descartar borrador',
  block: 'Bloquear',
  unblock: 'Desbloquear',
  discontinue: 'Descontinuar',
  blockedByPending: 'Hay una solicitud de activación pendiente: retírala o espera la respuesta.',
  edit: 'Editar',
} as const;

export const DATA_TEXTS = {
  code: 'Código',
  name: 'Nombre',
  invoiceDescription: 'Descripción de comprobante',
  category: 'Categoría',
  unit: 'Unidad de medida',
  profile: 'Perfil de datos adicionales',
  integrated: 'Servicio integral logístico',
  integratedYes: 'Sí: se puede usar como servicio integral logístico (SIL)',
  integratedNo: 'No',
  validity: 'Vigencia',
  none: 'Sin dato',
  created: 'Alta',
  updated: 'Último cambio',
  activated: (at: string, requestedBy: string, approvedBy: string) => `Activado el ${at} · solicitó ${requestedBy} · aprobó ${approvedBy}`,
  activation: 'Activación',
  notActivated: 'Aún no se activó',
  lockedHelp: 'Fija desde la activación',
  inactive: (name: string) => `${name} (desactivada)`,
} as const;

export const USAGE_TEXTS = {
  intro: 'El precio vive en el tarifario y la cuenta contable en el ERP: aquí solo se define para qué se usa el servicio y cómo tributa.',
  heading: (usage: string) => usage,
  supplierRole: 'Tipo de rol exigido al proveedor',
  noSupplierRole: 'Cualquier proveedor',
  changeSupplierRole: 'Cambiar tipo de rol',
  treatmentsCaption: (usage: string) => `Tratamientos tributarios de ${usage}`,
  country: 'País',
  affectation: 'Afectación del IGV',
  detraction: 'Detracción',
  noDetraction: 'Sin detracción',
  from: 'Desde',
  to: 'Hasta',
  current: 'Vigente',
  yes: 'Sí',
  no: 'No',
  noEnd: 'Sin fecha de fin',
  noTreatments: 'Sin tratamiento tributario.',
  addTreatment: 'Añadir tratamiento',
  blockUsage: 'Bloquear uso',
  unblockUsage: 'Desbloquear uso',
  removeUsage: 'Retirar uso',
  addUsage: 'Añadir uso',
  endTreatment: 'Vencer',
  removeTreatment: 'Eliminar',
  rowActions: (affectation: string) => `Acciones del tratamiento ${affectation}`,
  /** Hoja de detalles de solo lectura del tratamiento (la afectación de la fila la abre). */
  viewTitle: (affectation: string) => `Tratamiento tributario ${affectation}`,
  usage: 'Uso',
  usageBlockedWarning: (usage: string) => `El uso ${usage} está bloqueado: no se usa en líneas nuevas.`,
  rate: (name: string, rate: number | null) => (rate === null ? name : `${name} · ${rate} %`),
  usageBlockedOk: (usage: string) => `Uso ${usage} bloqueado.`,
  usageUnblockedOk: (usage: string) => `Uso ${usage} desbloqueado.`,
} as const;

export const REFERENCE_TEXTS = {
  caption: 'Referencias externas del servicio',
  system: 'Sistema',
  instance: 'Instancia',
  objectType: 'Tipo de objeto',
  key: 'Clave',
  syncStatus: 'Estado de sincronización',
  empty: 'Este servicio aún no está vinculado con ningún sistema externo.',
  link: 'Vincular con un sistema externo',
  /** 0.5.0 de API-MDM-004 (G-763): la clave no casa con el catálogo de sistemas externos. */
  unreconciled: 'Sin conciliar',
  unreconciledTitle: (count: number) =>
    count === 1 ? 'Una referencia está sin conciliar con el catálogo de sistemas externos.' : `${count} referencias están sin conciliar con el catálogo de sistemas externos.`,
  unreconciledBody:
    'Su sistema, su instancia o su tipo de objeto no figuran en el catálogo. Siguen siendo válidas y no se pierde nada, pero no se pueden corregir en el lugar: desvincula la referencia y vuélvela a vincular eligiendo los valores del catálogo.',
  unlink: 'Desvincular',
  rowActions: (key: string) => `Acciones de la referencia ${key}`,
  /** Título de la hoja de detalles de solo lectura de la referencia (la clave la abre). */
  viewTitle: (key: string) => `Clave externa ${key}`,
  loading: 'las referencias externas',
  noInstance: 'Sin instancia',
} as const;

/**
 * Pestaña «Empresas y unidades» de la ficha (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1.3, D-976): por uso, qué empresas
 * del grupo y qué unidades de negocio tienen habilitado el servicio. Microcopy propuesta, sin validar con usuarios.
 */
export const ASSIGNMENT_TEXTS = {
  usageFilter: 'Uso',
  add: 'Asociar empresa y unidad',
  loading: 'las empresas y unidades del servicio',
  caption: (usage: string, total: number) => `Empresas y unidades de la ${usage.toLowerCase()}, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  /** `usage`: solo en la hoja de detalles (en la lista es el filtro de la pestaña). */
  columns: { usage: 'Uso', company: 'Empresa', unit: 'Unidad de negocio', sites: 'Sedes', validity: 'Vigencia', status: 'Estado' },
  /** Título de la hoja de detalles de solo lectura de la asociación (la empresa la abre). */
  viewTitle: (company: string, unit: string) => `${company} · ${unit}`,
  noSites: 'Sin sede',
  rowActions: 'Acciones',
  moreActions: (company: string, unit: string) => `Acciones de ${company} · ${unit}`,
  end: 'Terminar',
  empty: (usage: string) => `Ninguna empresa del grupo tiene habilitada la ${usage.toLowerCase()} de este servicio.`,
  emptyCanAdd: 'Asócialo a la empresa del grupo y a la unidad de negocio que lo ofrecen.',
  readOnly: 'Solo lectura: asociar y terminar exigen el permiso de aprobar servicios.',
  noUsages: 'El servicio no tiene usos: añade la venta o la compra en «Usos y tributación».',
  status: {
    current: 'Vigente',
    not_effective: 'No efectiva',
    scheduled: 'Programada',
    expired: 'Vencida',
    ended: 'Terminada',
    annulled: 'Anulada',
  },
  notEffectiveHelp: 'La unidad ya no está vigente en esa empresa: la asociación no cuenta.',
  endedBy: (actor: string) => `Terminada por ${actor}`,
} as const;

/**
 * Sedes de la asociación, separadas por comas: «Sin dato» si la API no las informa (G-1256) y `empty` si no tiene ninguna
 * (cada vista decide qué pinta entonces).
 */
export function sitesText(establishments: readonly ServiceUsageAssignmentEstablishment[] | null, empty: string): string {
  if (establishments === null) return SERVICES_TEXTS.siteUnknown;
  return establishments.length === 0 ? empty : establishments.map((site) => site.name).join(', ');
}

/** Hoja «Asociar empresa y unidad» (S-26) y confirmación «Terminar» (S-27). */
export const ASSIGNMENT_DIALOG_TEXTS = {
  addTitle: (usage: string) => `Asociar la ${usage.toLowerCase()} a una empresa y unidad`,
  addConfirm: 'Asociar',
  unit: 'Unidad de negocio',
  unitHelp: 'Las activas del catálogo.',
  company: 'Empresa del grupo',
  companyHelp: 'Las empresas que tienen asignada esta unidad hoy o desde una fecha futura.',
  companyPending: 'Elige primero la unidad de negocio.',
  companyLoading: 'las empresas de la unidad',
  noCompanies: 'Ninguna empresa del grupo tiene asignada esta unidad. Asígnala en la pestaña «Unidades de negocio» de la organización.',
  companyOption: (name: string, code: string, from: string, to: string | null) => `${name} (${code}) · ${to === null ? `desde ${from}` : `${from} – ${to}`}`,
  validFrom: 'Desde',
  validFromHelp: 'Primer día en que la unidad ofrece el servicio. Debe caer dentro de la vigencia de la unidad en la empresa.',
  validTo: 'Hasta (opcional)',
  validToHelp: 'Déjalo vacío si no tiene fecha de fin.',
  added: (company: string, unit: string) => `Servicio asociado a ${company} · ${unit}.`,
  catalogLoading: 'las unidades de negocio',
  endTitle: (company: string, unit: string) => `¿Terminar la asociación con ${company} · ${unit}?`,
  endBody: 'La unidad deja de ofrecer el servicio desde el día siguiente a la fecha que indiques. No se puede reactivar: para volver a ofrecerlo, asócialo de nuevo.',
  endDate: 'Termina el',
  endDateHelp: 'Último día en que cuenta. Una programada que termina antes de empezar queda anulada.',
  endConfirm: 'Terminar',
  ended: 'Asociación terminada.',
} as const;

export const HISTORY_TEXTS = {
  list: (code: string) => `Historial de ${code}`,
  loading: 'el historial',
  loadMore: 'Cargar más',
  by: (actor: string) => `por ${actor}`,
  reason: (reason: string) => `Motivo: ${reason}`,
  comment: (comment: string) => `Comentario: ${comment}`,
  empty: 'Sin cambios registrados.',
} as const;

/** Texto de cada `eventType` (DOM-MDM-003 §7 y API-MDM-004 §9); uno desconocido es «Cambio en el servicio». */
const EVENT_TEXTS: Readonly<Record<string, (usage: string | null) => string>> = {
  ServiceDrafted: () => 'Alta como borrador',
  ServiceActivationRequested: () => 'Solicitó la activación',
  ServiceActivationRequestWithdrawn: () => 'Retiró la solicitud de activación',
  ServiceActivationRejected: () => 'Rechazó la activación',
  ServiceActivated: () => 'Aprobó la activación',
  ServiceRenamed: () => 'Cambió el nombre',
  ServiceDescriptionChanged: () => 'Cambió la descripción de comprobante',
  ServiceCategoryChanged: () => 'Cambió la categoría',
  ServiceUnitOfMeasureChanged: () => 'Cambió la unidad de medida',
  ServiceAdditionalDataProfileChanged: () => 'Cambió el perfil de datos adicionales',
  ServiceValidityChanged: () => 'Cambió la vigencia',
  ServiceDiscarded: () => 'Descartó el borrador',
  ServiceBlocked: () => 'Bloqueó el servicio',
  ServiceUnblocked: () => 'Desbloqueó el servicio',
  ServiceDiscontinued: () => 'Descontinuó el servicio',
  ServiceUsageEnabled: (usage) => `Añadió el uso ${usage ?? ''}`.trim(),
  ServiceUsageChanged: (usage) => `Cambió el tipo de rol del uso ${usage ?? ''}`.trim(),
  ServiceUsageRemoved: (usage) => `Retiró el uso ${usage ?? ''}`.trim(),
  ServiceUsageBlocked: (usage) => `Bloqueó el uso ${usage ?? ''}`.trim(),
  ServiceUsageUnblocked: (usage) => `Desbloqueó el uso ${usage ?? ''}`.trim(),
  ServiceTaxTreatmentSet: (usage) => (usage === null ? 'Añadió un tratamiento tributario' : `Añadió un tratamiento tributario a ${usage}`),
  ServiceTaxTreatmentEnded: (usage) => (usage === null ? 'Venció un tratamiento tributario' : `Venció un tratamiento tributario de ${usage}`),
  ServiceTaxTreatmentRemoved: (usage) => (usage === null ? 'Eliminó un tratamiento tributario' : `Eliminó un tratamiento tributario de ${usage}`),
  // 0.12.0 (`organizacion_arch#ADR-0296` D1): asociación del uso con una empresa del grupo y una de sus unidades.
  ServiceUsageAssigned: (usage) => (usage === null ? 'Asoció el servicio a una empresa y unidad' : `Asoció la ${usage.toLowerCase()} a una empresa y unidad`),
  ServiceUsageAssignmentEnded: (usage) => (usage === null ? 'Terminó una asociación con empresa y unidad' : `Terminó una asociación de la ${usage.toLowerCase()} con empresa y unidad`),
};

export function eventText(eventType: string, usage: UsageKind | null): string {
  const text = Object.hasOwn(EVENT_TEXTS, eventType) ? EVENT_TEXTS[eventType] : undefined;
  return text === undefined ? 'Cambio en el servicio' : text(usage === null ? null : USAGE_LABEL[usage]);
}

/** `unmetRequirements` (API-MDM-004 §6.2) en texto, con la pestaña que lo corrige. */
export function requirementText(requirement: string, usages: readonly UsageKind[]): { readonly text: string; readonly tab: 'datos' | 'usos' } {
  switch (requirement) {
    case 'valid_from_missing':
      return { text: 'Falta la fecha de inicio de la vigencia.', tab: 'datos' };
    case 'category_inactive':
      return { text: 'La categoría está desactivada: elige otra.', tab: 'datos' };
    case 'unit_of_measure_inactive':
      return { text: 'La unidad de medida está desactivada: elige otra.', tab: 'datos' };
    case 'no_open_usage':
      return { text: 'Ningún uso está abierto.', tab: 'usos' };
    case 'usage_tax_treatment_missing':
      return {
        text:
          usages.length === 0
            ? 'Un uso no tiene tributación vigente para Perú en la fecha de inicio.'
            : `${usages.map((kind) => `El uso ${USAGE_LABEL[kind]}`).join(' y ')} no tiene tributación vigente para Perú en la fecha de inicio.`,
        tab: 'usos',
      };
    case 'tax_code_inactive':
      return { text: 'Un tratamiento usa una afectación o una detracción desactivada.', tab: 'usos' };
    default:
      return { text: 'Falta un requisito de activación.', tab: 'datos' };
  }
}

export const FORM_TEXTS = {
  newTitle: 'Nuevo servicio',
  editTitle: (code: string) => `Editar ${code}`,
  dataLegend: 'Datos del servicio',
  usagesLegend: 'Usos',
  taxLegend: 'Tributación por uso',
  taxHelp: 'Opcional en el alta; hace falta para solicitar la activación.',
  code: 'Código',
  codeHelp: 'Mayúsculas, números y guiones; hasta 20; no se puede cambiar.',
  name: 'Nombre',
  invoiceDescription: 'Descripción de comprobante',
  category: 'Categoría',
  unit: 'Unidad de medida',
  profile: 'Perfil de datos adicionales',
  noProfile: 'Sin perfil',
  integrated: 'Servicio integral logístico',
  integratedHelp: 'Se puede usar como servicio integral logístico (SIL).',
  integratedLockedHelp: 'En un servicio activo, esta marca la cambia quien aprueba servicios.',
  validFrom: 'Vigencia desde',
  validFromHelp: 'Obligatoria para solicitar la activación.',
  validTo: 'Vigencia hasta',
  validToHelp: 'Vacía: sin fecha de fin.',
  sale: 'Se vende a clientes',
  purchase: 'Se compra a proveedores',
  supplierRole: 'Tipo de rol exigido al proveedor',
  supplierRoleHelp: 'Opcional: solo los proveedores con este rol vigente.',
  anySupplier: 'Cualquier proveedor',
  taxFor: (usage: string) => `Tributación de ${usage}`,
  country: 'País',
  affectation: 'Afectación del IGV',
  noAffectation: 'Sin tratamiento por ahora',
  detraction: 'Detracción',
  noDetraction: 'Sin detracción',
  taxFrom: 'Desde',
  taxFromHelp: 'Vacía: desde el inicio del servicio.',
  save: 'Guardar borrador',
  saving: 'Guardando…',
  cancel: 'Cancelar',
  saved: 'Servicio guardado como borrador. Para activarlo, solicita la aprobación.',
  updated: (code: string) => `Servicio ${code} actualizado.`,
  catalogsLoading: 'los catálogos del servicio',
  discardTitle: '¿Descartar el servicio sin guardar?',
  discardBody: 'Se perderá lo que escribiste.',
  discard: 'Descartar',
} as const;

const FIELD_NAMES: Readonly<Record<string, string>> = {
  code: 'el código',
  name: 'el nombre',
  invoiceDescription: 'la descripción de comprobante',
  categoryCode: 'la categoría',
  unitOfMeasureCode: 'la unidad de medida',
  isIntegratedLogisticsService: '«Servicio integral logístico»',
  validFrom: 'la fecha de inicio',
  validTo: 'la fecha de fin',
  taxAffectationTypeCode: 'la afectación del IGV',
  supplierRoleTypeCode: 'el tipo de rol',
};

/** Mensaje de un problema de campo de los formularios del servicio. */
export function issueText(field: string, issue: ServiceIssue): string {
  const name = FIELD_NAMES[field.split('.').at(-1) ?? field] ?? 'este dato';
  switch (issue.kind) {
    case 'required':
      return `Indica ${name}.`;
    case 'too_long':
      return `Usa como máximo ${issue.max} caracteres.`;
    case 'code_format':
      return 'Usa de 2 a 20 caracteres: mayúsculas, números y guiones, sin empezar por guion.';
    case 'date_invalid':
      return 'Escribe una fecha válida (dd/mm/aaaa).';
    case 'before':
      return `La fecha de fin no puede ser anterior al ${formatCivilDate(issue.from)}.`;
    case 'usage_required':
      return 'Marca al menos un uso: venta, compra o ambos.';
    case 'affectation_required':
      return 'Indica la afectación del IGV para registrar la detracción.';
  }
}

export const DIALOG_TEXTS = {
  requestTitle: (code: string) => `¿Solicitar la activación de ${code}?`,
  requestBody: 'Otra persona con permiso de aprobación revisará el servicio. Mientras tanto, no se puede editar.',
  requestComment: 'Comentario para quien aprueba',
  requestConfirm: 'Solicitar',
  requested: (code: string) => `Activación de ${code} solicitada.`,
  requirementsTitle: 'Antes de solicitar la activación, completa:',
  goTo: (tab: 'datos' | 'usos') => (tab === 'datos' ? 'Ir a Datos' : 'Ir a Usos y tributación'),
  approveTitle: (code: string) => `¿Activar ${code}?`,
  approveBody: (from: string | null) =>
    from === null ? 'Quedará disponible para la liquidación.' : `Quedará disponible para la liquidación desde el ${formatCivilDate(from)}.`,
  approveComment: 'Comentario',
  approveConfirm: 'Aprobar activación',
  approved: (code: string) => `Servicio ${code} activado.`,
  summaryUsage: (usage: string, treatment: string) => `${usage}: ${treatment}`,
  summaryNoTax: 'sin tributación vigente',
  rejectTitle: (code: string) => `¿Rechazar la activación de ${code}?`,
  rejectBody: 'El servicio vuelve a borrador, editable, y el rechazo queda en el historial.',
  rejectReason: 'Motivo del rechazo',
  rejectConfirm: 'Rechazar',
  rejected: (code: string) => `Activación de ${code} rechazada.`,
  withdrawTitle: (code: string) => `¿Retirar la solicitud de ${code}?`,
  withdrawBody: 'El borrador vuelve a ser editable. Podrás solicitarla otra vez.',
  withdrawConfirm: 'Retirar solicitud',
  withdrawn: (code: string) => `Solicitud de ${code} retirada.`,
  discardTitle: (code: string) => `¿Descartar el borrador ${code}?`,
  discardBody: 'Es definitivo: el servicio queda en solo lectura y su código no se reutiliza.',
  discardConfirm: 'Descartar',
  discarded: (code: string) => `Borrador ${code} descartado.`,
  blockTitle: (code: string) => `¿Bloquear ${code}?`,
  blockBody: 'No se usará en líneas nuevas; las ya emitidas se conservan. Se puede desbloquear.',
  blockConfirm: 'Bloquear',
  blocked: (code: string) => `Servicio ${code} bloqueado.`,
  unblockTitle: (code: string) => `¿Desbloquear ${code}?`,
  unblockBody: 'Vuelve a estar disponible para líneas nuevas.',
  unblockConfirm: 'Desbloquear',
  unblocked: (code: string) => `Servicio ${code} desbloqueado.`,
  discontinueTitle: (code: string) => `¿Descontinuar ${code}?`,
  discontinueBody: 'Es definitivo: deja de estar vigente desde hoy y la ficha queda en solo lectura.',
  discontinueConfirm: 'Descontinuar',
  discontinued: (code: string) => `Servicio ${code} descontinuado.`,
  reason: 'Motivo',
  reasonRequired: 'Indica el motivo.',
  reasonOptional: 'Motivo (opcional)',
  removeUsageTitle: (usage: string) => `¿Retirar el uso ${usage}?`,
  removeUsageBody: 'Nunca estuvo activo: se borra con sus tratamientos.',
  removeUsageConfirm: 'Retirar',
  usageRemoved: (usage: string) => `Uso ${usage} retirado.`,
  blockUsageTitle: (usage: string) => `¿Bloquear el uso ${usage}?`,
  blockUsageBody: 'El otro uso no cambia. Se puede desbloquear.',
  unblockUsageTitle: (usage: string) => `¿Desbloquear el uso ${usage}?`,
  unblockUsageBody: 'Vuelve a estar disponible para líneas nuevas.',
  endTitle: (affectation: string) => `¿Vencer el tratamiento ${affectation}?`,
  endBody: 'No se edita: para cambiarlo desde una fecha, véncelo el día anterior y añade otro.',
  endDate: 'Vence el',
  endDateHelp: 'Por defecto, hoy.',
  endConfirm: 'Vencer',
  ended: 'Tratamiento vencido.',
  removeTreatmentTitle: (affectation: string) => `¿Eliminar el tratamiento ${affectation}?`,
  removeTreatmentBody: 'El servicio es un borrador: el tratamiento nunca se publicó.',
  removeTreatmentConfirm: 'Eliminar',
  treatmentRemoved: 'Tratamiento eliminado.',
  addTreatmentTitle: (usage: string) => `Añadir tratamiento a ${usage}`,
  addTreatmentConfirm: 'Añadir',
  treatmentAdded: 'Tratamiento añadido.',
  addUsageTitle: 'Añadir uso',
  addUsageConfirm: 'Añadir',
  usageAdded: (usage: string) => `Uso ${usage} añadido.`,
  addUsageActiveHelp: 'El servicio está activo: el uso nuevo necesita su tributación para Perú.',
  supplierRoleTitle: 'Tipo de rol exigido al proveedor',
  supplierRoleConfirm: 'Guardar',
  supplierRoleSaved: 'Tipo de rol actualizado.',
  linkTitle: 'Vincular con un sistema externo',
  linkConfirm: 'Vincular',
  /** El nombre del sistema elegido en el catálogo; «el sistema externo» si no hay. */
  linked: (system: string) => `Servicio vinculado con ${system}.`,
  externalKey: (system: string) => `Clave en ${system}`,
  externalSystemFallback: 'el sistema externo',
  unlinkTitle: (key: string) => `¿Desvincular la clave ${key}?`,
  unlinkBody: 'Es definitivo: la clave no se puede volver a usar para otro objeto.',
  unlinkConfirm: 'Desvincular',
  unlinked: 'Referencia desvinculada.',
} as const;
