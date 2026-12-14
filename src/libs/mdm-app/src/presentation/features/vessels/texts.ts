import type { CorrectionIssue, VesselField, VesselIssue } from '../../../domain/vessel-product-form.ts';

/**
 * Microcopy de «Naves» (API-MDM-005 0.8.0 §3.12, PROP-MDM-009 §9.1): la lista que abre vacía y filtra (ADR-0283), la ficha,
 * el alta, la edición, el estado y la corrección del IMO. Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const VESSEL_TEXTS = {
  title: 'Naves',
  newVessel: 'Nueva nave',
  text: 'Buscar por número IMO o nombre',
  textTooShort: 'Escribe al menos 3 caracteres.',
  shippingLine: 'Naviera',
  flag: 'Bandera',
  flagAny: 'Cualquier bandera',
  ineligible: 'Con naviera no elegible',
  ineligibleHelp: 'Naves cuya naviera ya no está activa o perdió el rol «Naviera»: hay que reasignarlas.',
  status: 'Estado',
  statusAny: 'Todas',
  statusActive: 'Activas',
  statusInactive: 'Inactivas',
  clear: 'Quitar filtros',
  searchOptions: 'Opciones de búsqueda',
  searchOptionsApplied: (applied: number) => (applied === 0 ? 'Opciones de búsqueda' : `Opciones de búsqueda, ${String(applied)} ${applied === 1 ? 'aplicado' : 'aplicados'}`),
  searchSubmit: 'Buscar',
  reset: 'Restablecer',
  textField: 'Número IMO o nombre',
  textFieldHelp: 'El IMO empieza por lo escrito o el nombre lo contiene. Al menos 3 caracteres.',
  ineligibleField: 'Solo naves con naviera no elegible',
  shippingLineChip: (line: string) => `Naviera: ${line}`,
  removeShippingLine: (line: string) => `Quitar el filtro de naviera ${line}`,
  flagChip: (flag: string) => `Bandera: ${flag}`,
  removeFlag: (flag: string) => `Quitar el filtro de bandera ${flag}`,
  idle: 'Escribe al menos 3 caracteres del IMO o del nombre, o elige una naviera, una bandera o «Con naviera no elegible» para ver naves.',
  serverFilterRequired: 'Falta un filtro que acote la búsqueda: escribe al menos 3 caracteres o elige una naviera, una bandera o «Con naviera no elegible».',
  none: 'Ninguna nave coincide con estos filtros',
  loadMore: 'Cargar más',
  loading: 'Cargando…',
  loadingSubject: 'Cargando naves',
  loadSubject: 'las naves',
  caption: 'Naves encontradas',
  shown: (count: number, more: boolean) => `${String(count)} ${count === 1 ? 'nave' : 'naves'}${more ? ' (hay más)' : ''}`,
  active: 'Activa',
  inactive: 'Desactivada',
  unavailable: 'No disponible',
  notEligible: 'Naviera no elegible',
  notEligibleHelp: 'La naviera no está activa o ya no tiene vigente el rol «Naviera». La nave no está disponible en SIL hasta reasignarla a otra naviera.',
  rowActions: 'Acciones',
  moreActions: (imo: string) => `Más acciones de la nave ${imo}`,
  view: 'Ver ficha',
  edit: 'Editar',
  correctImo: 'Corregir el IMO',
  deactivate: 'Desactivar',
  activate: 'Reactivar',
} as const;

export const VESSEL_COLUMNS = {
  imo: 'IMO',
  name: 'Nombre',
  flag: 'Bandera',
  shippingLine: 'Naviera',
  callSign: 'Distintivo',
  mmsi: 'MMSI',
  status: 'Estado',
} as const;

/** Textos del combobox de navieras (alta, edición y filtro). */
export const SHIPPING_LINE_PICKER_TEXTS = {
  label: 'Naviera',
  help: 'Escribe al menos 2 caracteres del código, del nombre o del RUC. Solo organizaciones activas con el rol «Naviera» vigente.',
  none: 'Ninguna naviera activa coincide.',
  count: (count: number) => `${String(count)} ${count === 1 ? 'naviera' : 'navieras'}`,
} as const;

/** Textos de las hojas «Nueva nave», «Editar», «Corregir el IMO» y la ficha. */
export const VESSEL_FORM_TEXTS = {
  newTitle: 'Nueva nave',
  editTitle: (imo: string) => `Editar la nave ${imo}`,
  correctTitle: (imo: string) => `Corregir el IMO de ${imo}`,
  viewTitle: (imo: string) => `Nave ${imo}`,
  create: 'Crear nave',
  save: 'Guardar',
  correct: 'Corregir el IMO',
  imo: 'Número IMO',
  imoHelp: '7 dígitos; el último es de control. No se podrá editar después.',
  newImo: 'Número IMO correcto',
  reason: 'Motivo de la corrección',
  reasonHelp: 'De 10 a 500 caracteres. Queda en la ficha junto al IMO anterior.',
  correctNote: 'Corregir el IMO cambia el identificador con el que los demás sistemas reconocen la nave. Hazlo solo si el número guardado está mal.',
  name: 'Nombre',
  flag: 'Bandera',
  callSign: 'Distintivo de llamada (opcional)',
  callSignHelp: 'Letras y números, hasta 10.',
  mmsi: 'MMSI (opcional)',
  mmsiHelp: '9 dígitos.',
  imoFixed: 'El número IMO no se edita. Si está mal, el Responsable de MDM puede corregirlo.',
  /** La naviera guardada perdió el rol o no está activa: la nave no se ofrece en SIL hasta reasignarla. */
  lineNotEligible: (line: string) =>
    `${line} ya no tiene vigente el rol «Naviera»: esta nave no está disponible en SIL. Elige otra naviera para volver a usarla.`,
  created: (imo: string) => `Nave ${imo} creada.`,
  saved: (imo: string) => `Nave ${imo} guardada.`,
  corrected: (imo: string) => `IMO corregido: la nave es ahora ${imo}.`,
  conflict: 'Otra persona cambió esta nave mientras editabas. Tus cambios siguen aquí.',
  previousImo: 'IMO anterior',
  correctionReason: 'Motivo de la corrección',
  correctionsTitle: 'Correcciones del IMO',
  correctionsHelp: 'De la más reciente a la más antigua.',
  correctionsEmpty: 'Esta nave no tiene correcciones: conserva el número IMO con el que se registró.',
  correctionChange: (previous: string, next: string) => `De ${previous} a ${next}`,
  createdAt: 'Creada',
  updatedAt: 'Última modificación',
  none: 'Sin dato',
  loadSubject: 'la nave',
} as const;

const VESSEL_REQUIRED: Readonly<Record<VesselField, string>> = {
  imoNumber: 'Escribe el número IMO.',
  name: 'Escribe el nombre de la nave.',
  flag: 'Elige la bandera.',
  shippingLine: 'Elige la naviera.',
  callSign: 'Escribe el distintivo de llamada.',
  mmsi: 'Escribe el MMSI.',
};

/** Mensaje de cada problema de campo de la nave. */
export function vesselIssueText(field: VesselField, issue: VesselIssue): string {
  switch (issue) {
    case 'required':
      return VESSEL_REQUIRED[field];
    case 'tooLong':
      return 'El nombre admite hasta 120 caracteres.';
    case 'imoInvalid':
      return 'El número IMO tiene 7 dígitos y el último es de control: este no cuadra. Revísalo en el certificado de la nave.';
    case 'callSignInvalid':
      return 'El distintivo de llamada lleva letras y números, hasta 10.';
    case 'mmsiInvalid':
      return 'El MMSI tiene 9 dígitos.';
  }
}

/** Mensaje de cada problema de la corrección del IMO. */
export function correctionIssueText(field: 'imoNumber' | 'reason', issue: CorrectionIssue): string {
  switch (issue) {
    case 'required':
      return field === 'imoNumber' ? 'Escribe el número IMO correcto.' : 'Escribe el motivo de la corrección.';
    case 'imoInvalid':
      return 'El número IMO tiene 7 dígitos y el último es de control: este no cuadra.';
    case 'sameImo':
      return 'Es el mismo número que ya tiene la nave.';
    case 'reasonShort':
      return 'Explica el motivo con al menos 10 caracteres.';
    case 'reasonLong':
      return 'El motivo admite hasta 500 caracteres.';
  }
}

/** Textos de la confirmación de desactivar o reactivar. */
export const VESSEL_TOGGLE_TEXTS = {
  deactivateTitle: (imo: string) => `¿Desactivar la nave ${imo}?`,
  deactivateBody: 'Dejará de ofrecerse para elegir. No se borra: queda en la lista como desactivada y podrás reactivarla.',
  deactivateConfirm: 'Desactivar',
  deactivated: (imo: string) => `Nave ${imo} desactivada.`,
  activateTitle: (imo: string) => `¿Reactivar la nave ${imo}?`,
  activateBody: 'Se ofrecerá de nuevo para elegir. Para reactivarla, su naviera debe estar activa y con el rol «Naviera» vigente.',
  activateConfirm: 'Reactivar',
  activated: (imo: string) => `Nave ${imo} reactivada.`,
  conflict: 'Otra persona cambió esta nave hace un momento. Recarga para ver su estado.',
} as const;
