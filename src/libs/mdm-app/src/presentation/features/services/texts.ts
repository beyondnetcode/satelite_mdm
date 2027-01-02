import type { ServiceStatus, ServiceUsageAssignmentEstablishment, UsageKind, UsageStatus } from '@mdm/contracts';
import { formatCivilDate, localized } from '@suite/ui';
import type { ServiceIssue } from '../../../domain/service-form.ts';

/**
 * Microcopy de «Servicios» (UI-MDM-003). Propuesta sin revisión de UX ni de negocio (SU-UI-SRV-04, G-685): «el
 * servicio» es masculino. Los códigos del contrato (`eventType`, `unmetRequirements`) se traducen aquí; uno nuevo cae a
 * su texto genérico (enumeraciones abiertas).
 */

export const USAGE_LABEL = localized<Readonly<Record<UsageKind, string>>>({ es: { SALE: 'Venta', PURCHASE: 'Compra' }, en: { SALE: 'Sale', PURCHASE: 'Purchase' } });

export const SERVICE_STATUS_LABEL = localized<Readonly<Record<ServiceStatus, string>>>({
  es: {
    Draft: 'Borrador',
    Active: 'Activo',
    Blocked: 'Bloqueado',
    Discontinued: 'Descontinuado',
    Discarded: 'Descartado',
  },
  en: {
    Draft: 'Draft',
    Active: 'Active',
    Blocked: 'Blocked',
    Discontinued: 'Discontinued',
    Discarded: 'Discarded',
  },
});

export const USAGE_STATUS_LABEL = localized<Readonly<Record<UsageStatus, string>>>({ es: { Open: 'Abierto', Blocked: 'Bloqueado' }, en: { Open: 'Open', Blocked: 'Blocked' } });

export const SERVICES_TEXTS = localized({
  es: {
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
  },
  en: {
    title: 'Services',
    newService: 'New service',
    searchLabel: 'Search by code or name',
    textField: 'Code or name',
    sheetField: 'See all services in the full grid',
    sheetFieldHelp: 'A grid with every service; the other criteria narrow it down.',
    placeFieldHelp: 'From the applied internal company. Cleared if you change company.',
    textSuggestion: (text: string) => `Search “${text}” in code and name`,
    suggestionsTitle: 'Matching services',
    usageChip: 'Usage',
    anyUsage: 'All usages',
    statusChip: 'Status',
    anyStatus: 'All except discarded',
    categoryChip: 'Category',
    anyCategory: 'All categories',
    measureChip: 'Unit of measure',
    anyMeasure: 'All',
    integratedChip: 'Integrated service',
    anyIntegrated: 'All',
    integratedYes: 'Yes',
    integratedNo: 'No',
    /** Insignia de la columna «SIL»; el lector la anuncia completa. */
    integratedBadge: 'SIL',
    integratedBadgeLabel: 'Integrated logistics service',
    pendingChip: 'Pending approval',
    sheet: 'All',
    clear: 'Clear',
    count: (total: number) => (total === 1 ? '1 service' : `${total} services`),
    loading: 'services',
    caption: (total: number) => `Services, ${total} ${total === 1 ? 'result' : 'results'}`,
    empty: 'No services match these criteria',
    companyChip: 'Internal company',
    anyCompany: 'No company',
    unitChip: 'Business unit',
    anyUnit: 'No unit',
    siteChip: 'Site',
    anySite: 'No site',
    idleTitle: 'Search for a service to see results.',
    idleHelp: '“All” shows every service in a grid. Filters combine to narrow it down.',
    sheetCaption: (total: number) => `All services, ${total} ${total === 1 ? 'result' : 'results'}`,
    sheetPartial: 'The “All” view shows only the first batch. Refine a filter to see the rest.',
    noSite: 'No site',
    /** La API no informa la sede de la asociación (G-1256). */
    siteUnknown: 'No data',
    sliceEmptyCompany: 'No current service is assigned to that company.',
    sliceEmptyUnit: 'No current service is assigned to that business unit of the company.',
    sliceEmptySite: 'No current service is assigned to that site.',
    sliceEmptyJoint: 'No current service matches these criteria.',
    sliceEmptyMeasure: 'No current service with that unit of measure is assigned to that company.',
    sliceCaption: (total: number) => `Company services, ${total} ${total === 1 ? 'result' : 'results'}`,
    loadMore: 'Load more',
    usageBlocked: (usage: string) => `${usage} blocked`,
    noValidity: 'No validity',
    validity: (from: string | null, to: string | null) =>
      from === null ? 'No validity' : to === null ? `From ${formatCivilDate(from)}` : `${formatCivilDate(from)} – ${formatCivilDate(to)}`,
  },
});

export const COLUMN_TEXTS = localized({
  es: {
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
  },
  en: {
    code: 'Code',
    name: 'Name',
    category: 'Category',
    unit: 'Unit',
    usages: 'Usages',
    /** Columna «SIL»: el encabezado visible es la sigla y el accesible, el nombre completo. */
    integrated: 'SIL',
    integratedLabel: 'Integrated logistics service',
    status: 'Status',
    validity: 'Validity',
  },
});

export const STATE_TEXTS = localized({
  es: {
    draft: 'Borrador',
    pending: 'Pendiente de aprobación',
    active: 'Activo',
    outOfValidity: 'Fuera de vigencia',
    starts: (date: string) => `empieza el ${formatCivilDate(date)}`,
    ended: (date: string) => `venció el ${formatCivilDate(date)}`,
    blocked: 'Bloqueado',
    discontinued: 'Descontinuado',
    discarded: 'Descartado',
  },
  en: {
    draft: 'Draft',
    pending: 'Pending approval',
    active: 'Active',
    outOfValidity: 'Out of validity',
    starts: (date: string) => `starts on ${formatCivilDate(date)}`,
    ended: (date: string) => `expired on ${formatCivilDate(date)}`,
    blocked: 'Blocked',
    discontinued: 'Discontinued',
    discarded: 'Discarded',
  },
});

export const DETAIL_TEXTS = localized({
  es: {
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
    pendingBody: (by: string, at: string) => `Solicitada el ${at} por ${by}.`,
    pendingComment: (comment: string) => `Comentario: «${comment}»`,
    selfApprovalNote: 'La activación debe aprobarla otra persona: tú diste de alta, editaste o solicitaste este servicio.',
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
    /** Título de la pestaña mientras carga la ficha. */
    documentTitle: 'Ficha del servicio',
    /** Una pestaña de la dirección que no existe. */
    unknownTab: 'La dirección que abriste no existe en MDM.',
  },
  en: {
    back: 'Services',
    loadingSubject: 'the service',
    notFound: 'We couldn’t find this service. The link may be wrong.',
    actions: 'Actions',
    sections: 'Service sections',
    tabData: 'Data',
    tabUsages: 'Usages and taxes',
    tabAssignments: 'Companies and units',
    tabReferences: 'External references',
    tabHistory: 'History',
    sectionHeading: (tab: string, code: string) => `${tab} of ${code}`,
    pendingTitle: 'Pending approval',
    pendingBody: (by: string, at: string) => `Requested on ${at} by ${by}.`,
    pendingComment: (comment: string) => `Comment: “${comment}”`,
    selfApprovalNote: 'Someone else must approve the activation: you created, edited or requested this service.',
    approve: 'Approve activation',
    reject: 'Reject',
    withdraw: 'Withdraw request',
    blockedNotice: 'Blocked: not used on new lines.',
    discontinuedNotice: (date: string | null) => (date === null ? 'Discontinued: read-only.' : `Discontinued on ${formatCivilDate(date)}: read-only.`),
    discardedNotice: 'Discarded draft: read-only. The code is not reused.',
    conflict: 'Someone else changed this service. Reload to see the current version.',
    reload: 'Reload',
    requestActivation: 'Request activation',
    discard: 'Discard draft',
    block: 'Block',
    unblock: 'Unblock',
    discontinue: 'Discontinue',
    blockedByPending: 'There is a pending activation request: withdraw it or wait for the response.',
    edit: 'Edit',
    /** Título de la pestaña mientras carga la ficha. */
    documentTitle: 'Service record',
    /** Una pestaña de la dirección que no existe. */
    unknownTab: 'The address you opened doesn’t exist in MDM.',
  },
});

export const DATA_TEXTS = localized({
  es: {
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
  },
  en: {
    code: 'Code',
    name: 'Name',
    invoiceDescription: 'Invoice description',
    category: 'Category',
    unit: 'Unit of measure',
    profile: 'Additional data profile',
    integrated: 'Integrated logistics service',
    integratedYes: 'Yes: can be used as an integrated logistics service (SIL)',
    integratedNo: 'No',
    validity: 'Validity',
    none: 'No data',
    created: 'Created',
    updated: 'Last change',
    activated: (at: string, requestedBy: string, approvedBy: string) => `Activated on ${at} · requested by ${requestedBy} · approved by ${approvedBy}`,
    activation: 'Activation',
    notActivated: 'Not activated yet',
    lockedHelp: 'Locked since activation',
    inactive: (name: string) => `${name} (deactivated)`,
  },
});

export const USAGE_TEXTS = localized({
  es: {
    intro: 'El precio vive en el tarifario y la cuenta contable en el ERP: aquí solo se define para qué se usa el servicio y cómo tributa.',
    heading: (usage: string) => usage,
    supplierRole: 'Tipo de rol exigido al proveedor',
    noSupplierRole: 'Cualquier proveedor',
    changeSupplierRole: 'Cambiar tipo de rol',
    treatmentsCaption: (usage: string) => `Tratamientos tributarios de ${usage}`,
    country: 'País',
    affectation: 'Afectación tributaria',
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
    rowActionsLabel: 'Acciones',
  },
  en: {
    intro: 'Prices live in the rate card and the ledger account in the ERP: here you only define what the service is used for and how it is taxed.',
    heading: (usage: string) => usage,
    supplierRole: 'Role type required of the supplier',
    noSupplierRole: 'Any supplier',
    changeSupplierRole: 'Change role type',
    treatmentsCaption: (usage: string) => `${usage} tax treatments`,
    country: 'Country',
    affectation: 'Tax category',
    detraction: 'Detraction',
    noDetraction: 'No detraction',
    from: 'From',
    to: 'To',
    current: 'Current',
    yes: 'Yes',
    no: 'No',
    noEnd: 'No end date',
    noTreatments: 'No tax treatment.',
    addTreatment: 'Add treatment',
    blockUsage: 'Block usage',
    unblockUsage: 'Unblock usage',
    removeUsage: 'Remove usage',
    addUsage: 'Add usage',
    endTreatment: 'Expire',
    removeTreatment: 'Delete',
    rowActions: (affectation: string) => `Actions for treatment ${affectation}`,
    /** Hoja de detalles de solo lectura del tratamiento (la afectación de la fila la abre). */
    viewTitle: (affectation: string) => `Tax treatment ${affectation}`,
    usage: 'Usage',
    usageBlockedWarning: (usage: string) => `The ${usage} usage is blocked: not used on new lines.`,
    rate: (name: string, rate: number | null) => (rate === null ? name : `${name} · ${rate} %`),
    usageBlockedOk: (usage: string) => `${usage} usage blocked.`,
    usageUnblockedOk: (usage: string) => `${usage} usage unblocked.`,
    rowActionsLabel: 'Actions',
  },
});

export const REFERENCE_TEXTS = localized({
  es: {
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
    rowActionsLabel: 'Acciones',
  },
  en: {
    caption: 'Service external references',
    system: 'System',
    instance: 'Instance',
    objectType: 'Object type',
    key: 'Key',
    syncStatus: 'Sync status',
    empty: 'This service is not linked to any external system yet.',
    link: 'Link to an external system',
    /** 0.5.0 de API-MDM-004 (G-763): la clave no casa con el catálogo de sistemas externos. */
    unreconciled: 'Unreconciled',
    unreconciledTitle: (count: number) =>
      count === 1 ? 'One reference is not reconciled with the external systems catalog.' : `${count} references are not reconciled with the external systems catalog.`,
    unreconciledBody:
      'Their system, instance or object type is not in the catalog. They are still valid and nothing is lost, but they can’t be fixed in place: unlink the reference and link it again choosing values from the catalog.',
    unlink: 'Unlink',
    rowActions: (key: string) => `Actions for reference ${key}`,
    /** Título de la hoja de detalles de solo lectura de la referencia (la clave la abre). */
    viewTitle: (key: string) => `External key ${key}`,
    loading: 'external references',
    noInstance: 'No instance',
    rowActionsLabel: 'Actions',
  },
});

/**
 * Pestaña «Empresas y unidades» de la ficha (API-MDM-004 0.12.0, `organizacion_arch#ADR-0296` D1.3, D-976): por uso, qué empresas
 * del grupo y qué unidades de negocio tienen habilitado el servicio. Microcopy propuesta, sin validar con usuarios.
 */
export const ASSIGNMENT_TEXTS = localized({
  es: {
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
    unitInactive: (code: string) => `${code} · desactivada en el catálogo`,
  },
  en: {
    usageFilter: 'Usage',
    add: 'Assign company and unit',
    loading: 'the service’s companies and units',
    caption: (usage: string, total: number) => `${usage} companies and units, ${total} ${total === 1 ? 'result' : 'results'}`,
    /** `usage`: solo en la hoja de detalles (en la lista es el filtro de la pestaña). */
    columns: { usage: 'Usage', company: 'Company', unit: 'Business unit', sites: 'Sites', validity: 'Validity', status: 'Status' },
    /** Título de la hoja de detalles de solo lectura de la asociación (la empresa la abre). */
    viewTitle: (company: string, unit: string) => `${company} · ${unit}`,
    noSites: 'No site',
    rowActions: 'Actions',
    moreActions: (company: string, unit: string) => `Actions for ${company} · ${unit}`,
    end: 'End',
    empty: (usage: string) => `No group company has the ${usage.toLowerCase()} usage of this service enabled.`,
    emptyCanAdd: 'Assign it to the group company and business unit that offer it.',
    readOnly: 'Read-only: assigning and ending require permission to approve services.',
    noUsages: 'The service has no usages: add sale or purchase in “Usages and taxes”.',
    status: {
      current: 'Current',
      not_effective: 'Not effective',
      scheduled: 'Scheduled',
      expired: 'Expired',
      ended: 'Ended',
      annulled: 'Annulled',
    },
    notEffectiveHelp: 'The unit is no longer current in that company: the assignment doesn’t count.',
    endedBy: (actor: string) => `Ended by ${actor}`,
    unitInactive: (code: string) => `${code} · deactivated in the catalog`,
  },
});

/**
 * Sedes de la asociación, separadas por comas: «Sin dato» si la API no las informa (G-1256) y `empty` si no tiene ninguna
 * (cada vista decide qué pinta entonces).
 */
export function sitesText(establishments: readonly ServiceUsageAssignmentEstablishment[] | null, empty: string): string {
  if (establishments === null) return SERVICES_TEXTS.siteUnknown;
  return establishments.length === 0 ? empty : establishments.map((site) => site.name).join(', ');
}

/** Hoja «Asociar empresa y unidad» (S-26) y confirmación «Terminar» (S-27). */
export const ASSIGNMENT_DIALOG_TEXTS = localized({
  es: {
    addTitle: (usage: string) => `Asociar la ${usage.toLowerCase()} a una empresa y unidad`,
    addConfirm: 'Asociar',
    unit: 'Unidad de negocio',
    unitHelp: 'Las activas del catálogo.',
    company: 'Empresa del grupo',
    companyHelp: 'Las empresas que tienen asignada esta unidad hoy o desde una fecha futura.',
    companyPending: 'Elige primero la unidad de negocio.',
    companyLoading: 'las empresas de la unidad',
    noCompanies: 'Ninguna empresa del grupo tiene asignada esta unidad. Asígnala en la pestaña «Unidades de negocio» del socio de negocio.',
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
    unitRequired: 'Elige la unidad de negocio.',
  companyRequired: 'Elige la empresa del grupo.',
  fromRequired: 'Escribe la fecha de inicio.',
  dateInvalid: 'Escribe una fecha válida, con el formato dd/mm/aaaa.',
  beforeFrom: 'La fecha de fin no puede ser anterior a la de inicio.',
    fromOpen: (from: string) => `La unidad está asignada a la empresa desde el ${from}: elige una fecha desde ese día.`,
    fromRange: (from: string, to: string) => `La unidad está asignada a la empresa del ${from} al ${to}: elige una fecha dentro de ese periodo.`,
  },
  en: {
    addTitle: (usage: string) => `Assign the ${usage.toLowerCase()} usage to a company and unit`,
    addConfirm: 'Assign',
    unit: 'Business unit',
    unitHelp: 'Active ones in the catalog.',
    company: 'Group company',
    companyHelp: 'Companies that have this unit assigned today or from a future date.',
    companyPending: 'Choose the business unit first.',
    companyLoading: 'the unit’s companies',
    noCompanies: 'No group company has this unit assigned. Assign it in the business partner’s “Business units” tab.',
    companyOption: (name: string, code: string, from: string, to: string | null) => `${name} (${code}) · ${to === null ? `from ${from}` : `${from} – ${to}`}`,
    validFrom: 'From',
    validFromHelp: 'First day the unit offers the service. Must fall within the unit’s validity in the company.',
    validTo: 'To (optional)',
    validToHelp: 'Leave empty if there is no end date.',
    added: (company: string, unit: string) => `Service assigned to ${company} · ${unit}.`,
    catalogLoading: 'business units',
    endTitle: (company: string, unit: string) => `End the assignment with ${company} · ${unit}?`,
    endBody: 'The unit stops offering the service from the day after the date you enter. It can’t be reactivated: to offer it again, assign it again.',
    endDate: 'Ends on',
    endDateHelp: 'Last day it counts. A scheduled assignment that ends before it starts is annulled.',
    endConfirm: 'End',
    ended: 'Assignment ended.',
    unitRequired: 'Choose the business unit.',
  companyRequired: 'Choose the group company.',
  fromRequired: 'Enter the start date.',
  dateInvalid: 'Enter a valid date in dd/mm/yyyy format.',
  beforeFrom: 'The end date can’t be earlier than the start date.',
    fromOpen: (from: string) => `The unit is assigned to the company from ${from}: choose a date on or after that day.`,
    fromRange: (from: string, to: string) => `The unit is assigned to the company from ${from} to ${to}: choose a date within that period.`,
  },
});

export const HISTORY_TEXTS = localized({
  es: {
    list: (code: string) => `Historial de ${code}`,
    loading: 'el historial',
    loadMore: 'Cargar más',
    by: (actor: string) => `por ${actor}`,
    reason: (reason: string) => `Motivo: ${reason}`,
    comment: (comment: string) => `Comentario: ${comment}`,
    empty: 'Sin cambios registrados.',
  },
  en: {
    list: (code: string) => `History of ${code}`,
    loading: 'the history',
    loadMore: 'Load more',
    by: (actor: string) => `by ${actor}`,
    reason: (reason: string) => `Reason: ${reason}`,
    comment: (comment: string) => `Comment: ${comment}`,
    empty: 'No recorded changes.',
  },
});

/** Texto de cada `eventType` (DOM-MDM-003 §7 y API-MDM-004 §9); uno desconocido es «Cambio en el servicio». */
const EVENT_TEXTS = localized<Readonly<Record<string, (usage: string | null) => string>>>({
  es: {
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
  },
  en: {
    ServiceDrafted: () => 'Created as draft',
    ServiceActivationRequested: () => 'Requested activation',
    ServiceActivationRequestWithdrawn: () => 'Withdrew the activation request',
    ServiceActivationRejected: () => 'Rejected activation',
    ServiceActivated: () => 'Approved activation',
    ServiceRenamed: () => 'Changed the name',
    ServiceDescriptionChanged: () => 'Changed the invoice description',
    ServiceCategoryChanged: () => 'Changed the category',
    ServiceUnitOfMeasureChanged: () => 'Changed the unit of measure',
    ServiceAdditionalDataProfileChanged: () => 'Changed the additional data profile',
    ServiceValidityChanged: () => 'Changed the validity',
    ServiceDiscarded: () => 'Discarded the draft',
    ServiceBlocked: () => 'Blocked the service',
    ServiceUnblocked: () => 'Unblocked the service',
    ServiceDiscontinued: () => 'Discontinued the service',
    ServiceUsageEnabled: (usage) => (usage === null ? 'Added a usage' : `Added the ${usage} usage`),
    ServiceUsageChanged: (usage) => (usage === null ? 'Changed the role type of a usage' : `Changed the role type of the ${usage} usage`),
    ServiceUsageRemoved: (usage) => (usage === null ? 'Removed a usage' : `Removed the ${usage} usage`),
    ServiceUsageBlocked: (usage) => (usage === null ? 'Blocked a usage' : `Blocked the ${usage} usage`),
    ServiceUsageUnblocked: (usage) => (usage === null ? 'Unblocked a usage' : `Unblocked the ${usage} usage`),
    ServiceTaxTreatmentSet: (usage) => (usage === null ? 'Added a tax treatment' : `Added a tax treatment to ${usage}`),
    ServiceTaxTreatmentEnded: (usage) => (usage === null ? 'Expired a tax treatment' : `Expired a tax treatment of ${usage}`),
    ServiceTaxTreatmentRemoved: (usage) => (usage === null ? 'Deleted a tax treatment' : `Deleted a tax treatment of ${usage}`),
    // 0.12.0 (`organizacion_arch#ADR-0296` D1): asociación del uso con una empresa del grupo y una de sus unidades.
    ServiceUsageAssigned: (usage) => (usage === null ? 'Assigned the service to a company and unit' : `Assigned the ${usage.toLowerCase()} usage to a company and unit`),
    ServiceUsageAssignmentEnded: (usage) => (usage === null ? 'Ended an assignment with a company and unit' : `Ended an assignment of the ${usage.toLowerCase()} usage with a company and unit`),
  },
});

const FALLBACK_TEXTS = localized({
  es: {
    event: 'Cambio en el servicio',
    field: 'este dato',
  },
  en: {
    event: 'Change to the service',
    field: 'this field',
  },
});

export function eventText(eventType: string, usage: UsageKind | null): string {
  const text = Object.hasOwn(EVENT_TEXTS, eventType) ? EVENT_TEXTS[eventType] : undefined;
  return text === undefined ? FALLBACK_TEXTS.event : text(usage === null ? null : USAGE_LABEL[usage]);
}

/** `unmetRequirements` (API-MDM-004 §6.2) en texto, con la pestaña que lo corrige. */
const REQUIREMENT_TEXTS = localized({
  es: {
    validFromMissing: 'Falta la fecha de inicio de la vigencia.',
    categoryInactive: 'La categoría está desactivada: elige otra.',
    unitOfMeasureInactive: 'La unidad de medida está desactivada: elige otra.',
    noOpenUsage: 'Ningún uso está abierto.',
    taxMissing: (usages: readonly string[]) =>
      usages.length === 0
        ? 'Un uso no tiene tributación vigente hoy o, si el servicio aún no empezó, en su fecha de inicio.'
        : `${usages.map((usage) => `El uso ${usage}`).join(' y ')} no tiene tributación vigente hoy o, si el servicio aún no empezó, en su fecha de inicio.`,
    withdrawnCode:
      'El uso lleva una afectación o una detracción desactivada y nunca se ha publicado: no se puede abrir con ella. Vence ese tratamiento y añade otro con un código activo.',
    taxCodeInactive: 'Un tratamiento usa una afectación o una detracción desactivada.',
    other: 'Falta un requisito de activación.',
    untaxedUsage: (usages: readonly string[]) =>
      `${usages.length === 0 ? 'El uso' : usages.map((usage) => `El uso ${usage}`).join(' y ')} no tiene tributación vigente hoy o, si el servicio aún no empezó, en su fecha de inicio. Añade un tratamiento que cubra ese día.`,
  },
  en: {
    validFromMissing: 'The validity start date is missing.',
    categoryInactive: 'The category is deactivated: choose another.',
    unitOfMeasureInactive: 'The unit of measure is deactivated: choose another.',
    noOpenUsage: 'No usage is open.',
    taxMissing: (usages: readonly string[]) =>
      usages.length === 0
        ? 'A usage has no taxes in force today or, if the service hasn’t started yet, on its start date.'
        : `${usages.map((usage) => `The ${usage} usage`).join(' and ')} ${usages.length === 1 ? 'has' : 'have'} no taxes in force today or, if the service hasn’t started yet, on its start date.`,
    withdrawnCode:
      'The usage has a deactivated tax category or detraction and has never been published: it can’t be opened with it. End that treatment and add another with an active code.',
    taxCodeInactive: 'A treatment uses a deactivated tax category or detraction.',
    other: 'An activation requirement is missing.',
    untaxedUsage: (usages: readonly string[]) =>
      `${usages.length === 0 ? 'The usage' : usages.map((usage) => `The ${usage} usage`).join(' and ')} has no taxes in force today or, if the service hasn’t started yet, on its start date. Add a treatment that covers that day.`,
  },
});

/** Un uso que se abre en un servicio publicado sin tributación el día que cuenta (S-13 y S-17, G-785). */
export function untaxedUsageText(usages: readonly UsageKind[]): string {
  return REQUIREMENT_TEXTS.untaxedUsage(usages.map((kind) => USAGE_LABEL[kind]));
}

/** Un uso que se abriría por primera vez con un código tributario desactivado (S-17, G-785). */
export function withdrawnCodeText(): string {
  return REQUIREMENT_TEXTS.withdrawnCode;
}

export function requirementText(requirement: string, usages: readonly UsageKind[]): { readonly text: string; readonly tab: 'details' | 'usages' } {
  const T = REQUIREMENT_TEXTS;
  switch (requirement) {
    case 'valid_from_missing':
      return { text: T.validFromMissing, tab: 'details' };
    case 'category_inactive':
      return { text: T.categoryInactive, tab: 'details' };
    case 'unit_of_measure_inactive':
      return { text: T.unitOfMeasureInactive, tab: 'details' };
    case 'no_open_usage':
      return { text: T.noOpenUsage, tab: 'usages' };
    case 'usage_tax_treatment_missing':
      return { text: T.taxMissing(usages.map((kind) => USAGE_LABEL[kind])), tab: 'usages' };
    case 'tax_code_inactive':
      return { text: T.taxCodeInactive, tab: 'usages' };
    default:
      return { text: T.other, tab: 'details' };
  }
}

export const FORM_TEXTS = localized({
  es: {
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
    affectation: 'Afectación tributaria',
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
    lockedHelp: 'Fija desde la activación',
    countryWithoutCatalog: (country: string) => `${country} aún no tiene catálogo tributario. Elige otro país o pide que lo carguen en «Afectaciones tributarias».`,
    select: 'Seleccionar',
    noPermission: 'No tienes permiso para dar de alta servicios.',
  },
  en: {
    newTitle: 'New service',
    editTitle: (code: string) => `Edit ${code}`,
    dataLegend: 'Service data',
    usagesLegend: 'Usages',
    taxLegend: 'Taxes by usage',
    taxHelp: 'Optional when creating; required to request activation.',
    code: 'Code',
    codeHelp: 'Uppercase letters, numbers and hyphens; up to 20; can’t be changed.',
    name: 'Name',
    invoiceDescription: 'Invoice description',
    category: 'Category',
    unit: 'Unit of measure',
    profile: 'Additional data profile',
    noProfile: 'No profile',
    integrated: 'Integrated logistics service',
    integratedHelp: 'Can be used as an integrated logistics service (SIL).',
    integratedLockedHelp: 'On an active service, only someone who approves services can change this flag.',
    validFrom: 'Valid from',
    validFromHelp: 'Required to request activation.',
    validTo: 'Valid to',
    validToHelp: 'Empty: no end date.',
    sale: 'Sold to customers',
    purchase: 'Purchased from suppliers',
    supplierRole: 'Role type required of the supplier',
    supplierRoleHelp: 'Optional: only suppliers with this role currently valid.',
    anySupplier: 'Any supplier',
    taxFor: (usage: string) => `${usage} taxes`,
    country: 'Country',
    affectation: 'Tax category',
    noAffectation: 'No treatment for now',
    detraction: 'Detraction',
    noDetraction: 'No detraction',
    taxFrom: 'From',
    taxFromHelp: 'Empty: from the service start date.',
    save: 'Save draft',
    saving: 'Saving…',
    cancel: 'Cancel',
    saved: 'Service saved as a draft. To activate it, request approval.',
    updated: (code: string) => `Service ${code} updated.`,
    catalogsLoading: 'the service catalogs',
    discardTitle: 'Discard the service without saving?',
    discardBody: 'What you typed will be lost.',
    discard: 'Discard',
    lockedHelp: 'Locked since activation',
    countryWithoutCatalog: (country: string) => `${country} has no tax catalog yet. Choose another country or ask for its catalog to be loaded.`,
    select: 'Select',
    noPermission: 'You don’t have permission to create services.',
  },
});

const FIELD_NAMES = localized<Readonly<Record<string, string>>>({
  es: {
    code: 'el código',
    name: 'el nombre',
    invoiceDescription: 'la descripción de comprobante',
    categoryCode: 'la categoría',
    unitOfMeasureCode: 'la unidad de medida',
    isIntegratedLogisticsService: '«Servicio integral logístico»',
    validFrom: 'la fecha de inicio',
    validTo: 'la fecha de fin',
    taxAffectationTypeCode: 'la afectación tributaria',
    supplierRoleTypeCode: 'el tipo de rol',
  },
  en: {
    code: 'the code',
    name: 'the name',
    invoiceDescription: 'the invoice description',
    categoryCode: 'the category',
    unitOfMeasureCode: 'the unit of measure',
    isIntegratedLogisticsService: '“Integrated logistics service”',
    validFrom: 'the start date',
    validTo: 'the end date',
    taxAffectationTypeCode: 'the tax category',
    supplierRoleTypeCode: 'the role type',
  },
});

/** Mensaje de un problema de campo de los formularios del servicio. */
const ISSUE_TEXTS = localized({
  es: {
    required: (name: string) => `Indica ${name}.`,
    tooLong: (max: number) => `Usa como máximo ${max} caracteres.`,
    codeFormat: 'Usa de 2 a 20 caracteres: mayúsculas, números y guiones, sin empezar por guion.',
    dateInvalid: 'Escribe una fecha válida (dd/mm/aaaa).',
    before: (from: string) => `La fecha de fin no puede ser anterior al ${formatCivilDate(from)}.`,
    usageRequired: 'Marca al menos un uso: venta, compra o ambos.',
    affectationRequired: 'Indica la afectación tributaria para registrar la detracción.',
  },
  en: {
    required: (name: string) => `Enter ${name}.`,
    tooLong: (max: number) => `Use at most ${max} characters.`,
    codeFormat: 'Use 2 to 20 characters: uppercase letters, numbers and hyphens, not starting with a hyphen.',
    dateInvalid: 'Enter a valid date (dd/mm/yyyy).',
    before: (from: string) => `The end date can’t be earlier than ${formatCivilDate(from)}.`,
    usageRequired: 'Select at least one usage: sale, purchase or both.',
    affectationRequired: 'Enter the tax category to record the detraction.',
  },
});

export function issueText(field: string, issue: ServiceIssue): string {
  const name = FIELD_NAMES[field.split('.').at(-1) ?? field] ?? FALLBACK_TEXTS.field;
  switch (issue.kind) {
    case 'required':
      return ISSUE_TEXTS.required(name);
    case 'too_long':
      return ISSUE_TEXTS.tooLong(issue.max);
    case 'code_format':
      return ISSUE_TEXTS.codeFormat;
    case 'date_invalid':
      return ISSUE_TEXTS.dateInvalid;
    case 'before':
      return ISSUE_TEXTS.before(issue.from);
    case 'usage_required':
      return ISSUE_TEXTS.usageRequired;
    case 'affectation_required':
      return ISSUE_TEXTS.affectationRequired;
  }
}

export const DIALOG_TEXTS = localized({
  es: {
    requestTitle: (code: string) => `¿Solicitar la activación de ${code}?`,
    requestBody: 'Otra persona con permiso de aprobación revisará el servicio. Mientras tanto, no se puede editar.',
    requestComment: 'Comentario para quien aprueba',
    requestConfirm: 'Solicitar',
    requested: (code: string) => `Activación de ${code} solicitada.`,
    requirementsTitle: 'Antes de solicitar la activación, completa:',
    goTo: (tab: 'details' | 'usages'): string => (tab === 'details' ? 'Ir a Datos' : 'Ir a Usos y tributación'),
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
    addUsageActiveHelp: 'El servicio está activo: el uso nuevo necesita su tributación.',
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
  requiredKey: 'Completa este dato.',
  },
  en: {
    requestTitle: (code: string) => `Request activation of ${code}?`,
    requestBody: 'Someone else with approval permission will review the service. Meanwhile, it can’t be edited.',
    requestComment: 'Comment for the approver',
    requestConfirm: 'Request',
    requested: (code: string) => `Activation of ${code} requested.`,
    requirementsTitle: 'Before requesting activation, complete:',
    goTo: (tab: 'details' | 'usages'): string => (tab === 'details' ? 'Go to Data' : 'Go to Usages and taxes'),
    approveTitle: (code: string) => `Activate ${code}?`,
    approveBody: (from: string | null) =>
      from === null ? 'It will be available for billing.' : `It will be available for billing from ${formatCivilDate(from)}.`,
    approveComment: 'Comment',
    approveConfirm: 'Approve activation',
    approved: (code: string) => `Service ${code} activated.`,
    summaryUsage: (usage: string, treatment: string) => `${usage}: ${treatment}`,
    summaryNoTax: 'no current taxes',
    rejectTitle: (code: string) => `Reject activation of ${code}?`,
    rejectBody: 'The service goes back to an editable draft, and the rejection is recorded in the history.',
    rejectReason: 'Rejection reason',
    rejectConfirm: 'Reject',
    rejected: (code: string) => `Activation of ${code} rejected.`,
    withdrawTitle: (code: string) => `Withdraw the request for ${code}?`,
    withdrawBody: 'The draft becomes editable again. You can request it again later.',
    withdrawConfirm: 'Withdraw request',
    withdrawn: (code: string) => `Request for ${code} withdrawn.`,
    discardTitle: (code: string) => `Discard draft ${code}?`,
    discardBody: 'This is permanent: the service becomes read-only and its code is not reused.',
    discardConfirm: 'Discard',
    discarded: (code: string) => `Draft ${code} discarded.`,
    blockTitle: (code: string) => `Block ${code}?`,
    blockBody: 'It won’t be used on new lines; lines already issued are kept. It can be unblocked.',
    blockConfirm: 'Block',
    blocked: (code: string) => `Service ${code} blocked.`,
    unblockTitle: (code: string) => `Unblock ${code}?`,
    unblockBody: 'It becomes available for new lines again.',
    unblockConfirm: 'Unblock',
    unblocked: (code: string) => `Service ${code} unblocked.`,
    discontinueTitle: (code: string) => `Discontinue ${code}?`,
    discontinueBody: 'This is permanent: it stops being valid today and the record becomes read-only.',
    discontinueConfirm: 'Discontinue',
    discontinued: (code: string) => `Service ${code} discontinued.`,
    reason: 'Reason',
    reasonRequired: 'Enter the reason.',
    reasonOptional: 'Reason (optional)',
    removeUsageTitle: (usage: string) => `Remove the ${usage} usage?`,
    removeUsageBody: 'It was never active: it is deleted along with its treatments.',
    removeUsageConfirm: 'Remove',
    usageRemoved: (usage: string) => `${usage} usage removed.`,
    blockUsageTitle: (usage: string) => `Block the ${usage} usage?`,
    blockUsageBody: 'The other usage doesn’t change. It can be unblocked.',
    unblockUsageTitle: (usage: string) => `Unblock the ${usage} usage?`,
    unblockUsageBody: 'It becomes available for new lines again.',
    endTitle: (affectation: string) => `Expire treatment ${affectation}?`,
    endBody: 'Treatments aren’t edited: to change one from a date, expire it the day before and add another.',
    endDate: 'Expires on',
    endDateHelp: 'Defaults to today.',
    endConfirm: 'Expire',
    ended: 'Treatment expired.',
    removeTreatmentTitle: (affectation: string) => `Delete treatment ${affectation}?`,
    removeTreatmentBody: 'The service is a draft: the treatment was never published.',
    removeTreatmentConfirm: 'Delete',
    treatmentRemoved: 'Treatment deleted.',
    addTreatmentTitle: (usage: string) => `Add treatment to ${usage}`,
    addTreatmentConfirm: 'Add',
    treatmentAdded: 'Treatment added.',
    addUsageTitle: 'Add usage',
    addUsageConfirm: 'Add',
    usageAdded: (usage: string) => `${usage} usage added.`,
    addUsageActiveHelp: 'The service is active: the new usage needs its taxes.',
    supplierRoleTitle: 'Role type required of the supplier',
    supplierRoleConfirm: 'Save',
    supplierRoleSaved: 'Role type updated.',
    linkTitle: 'Link to an external system',
    linkConfirm: 'Link',
    /** El nombre del sistema elegido en el catálogo; «el sistema externo» si no hay. */
    linked: (system: string) => `Service linked to ${system}.`,
    externalKey: (system: string) => `Key in ${system}`,
    externalSystemFallback: 'the external system',
    unlinkTitle: (key: string) => `Unlink key ${key}?`,
    unlinkBody: 'This is permanent: the key can’t be reused for another object.',
    unlinkConfirm: 'Unlink',
    unlinked: 'Reference unlinked.',
  requiredKey: 'Complete this field.',
  },
});
