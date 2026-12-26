import type { CorrectionIssue, VesselField, VesselIssue } from '../../../domain/vessel-product-form.ts';
import { localized } from '@suite/ui';

/**
 * Microcopy de «Naves» (API-MDM-005 0.8.0 §3.12, PROP-MDM-009 §9.1): la lista que abre vacía y filtra (ADR-0283), la ficha,
 * el alta, la edición, el estado y la corrección del IMO. Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const VESSEL_TEXTS = localized({
  es: {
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
  },
  en: {
    title: 'Vessels',
    newVessel: 'New vessel',
    text: 'Search by IMO number or name',
    textTooShort: 'Type at least 3 characters.',
    shippingLine: 'Shipping line',
    flag: 'Flag',
    flagAny: 'Any flag',
    ineligible: 'With an ineligible shipping line',
    ineligibleHelp: 'Vessels whose shipping line is no longer active or lost the «Shipping line» role: they need to be reassigned.',
    status: 'Status',
    statusAny: 'All',
    statusActive: 'Active',
    statusInactive: 'Inactive',
    clear: 'Clear filters',
    searchOptions: 'Search options',
    searchOptionsApplied: (applied: number) => (applied === 0 ? 'Search options' : `Search options, ${String(applied)} applied`),
    searchSubmit: 'Search',
    reset: 'Reset',
    textField: 'IMO number or name',
    textFieldHelp: 'The IMO starts with the text or the name contains it. At least 3 characters.',
    ineligibleField: 'Only vessels with an ineligible shipping line',
    shippingLineChip: (line: string) => `Shipping line: ${line}`,
    removeShippingLine: (line: string) => `Remove the shipping line filter ${line}`,
    flagChip: (flag: string) => `Flag: ${flag}`,
    removeFlag: (flag: string) => `Remove the flag filter ${flag}`,
    idle: 'Type at least 3 characters of the IMO or the name, or choose a shipping line, a flag or «With an ineligible shipping line» to see vessels.',
    serverFilterRequired: 'Add a filter to narrow the search: type at least 3 characters or choose a shipping line, a flag or «With an ineligible shipping line».',
    none: 'No vessels match these filters',
    loadMore: 'Load more',
    loading: 'Loading…',
    loadingSubject: 'Loading vessels',
    loadSubject: 'the vessels',
    caption: 'Vessels found',
    shown: (count: number, more: boolean) => `${String(count)} ${count === 1 ? 'vessel' : 'vessels'}${more ? ' (more available)' : ''}`,
    active: 'Active',
    inactive: 'Deactivated',
    unavailable: 'Unavailable',
    notEligible: 'Ineligible shipping line',
    notEligibleHelp: 'The shipping line is not active or no longer holds the «Shipping line» role. The vessel is unavailable in SIL until it is reassigned to another shipping line.',
    rowActions: 'Actions',
    moreActions: (imo: string) => `More actions for vessel ${imo}`,
    view: 'View details',
    edit: 'Edit',
    correctImo: 'Correct the IMO',
    deactivate: 'Deactivate',
    activate: 'Reactivate',
  },
});

export const VESSEL_COLUMNS = localized({
  es: {
    imo: 'IMO',
    name: 'Nombre',
    flag: 'Bandera',
    shippingLine: 'Naviera',
    callSign: 'Distintivo',
    mmsi: 'MMSI',
    status: 'Estado',
  },
  en: {
    imo: 'IMO',
    name: 'Name',
    flag: 'Flag',
    shippingLine: 'Shipping line',
    callSign: 'Call sign',
    mmsi: 'MMSI',
    status: 'Status',
  },
});

/** Textos del combobox de navieras (alta, edición y filtro). */
export const SHIPPING_LINE_PICKER_TEXTS = localized({
  es: {
    label: 'Naviera',
    help: 'Escribe al menos 2 caracteres del código, del nombre o del RUC. Solo socios de negocio activos con el rol «Naviera» vigente.',
    none: 'Ninguna naviera activa coincide.',
    count: (count: number) => `${String(count)} ${count === 1 ? 'naviera' : 'navieras'}`,
  },
  en: {
    label: 'Shipping line',
    help: 'Type at least 2 characters of the code, name or RUC. Only active business partners with a current «Shipping line» role.',
    none: 'No active shipping line matches.',
    count: (count: number) => `${String(count)} ${count === 1 ? 'shipping line' : 'shipping lines'}`,
  },
});

/** Textos de las hojas «Nueva nave», «Editar», «Corregir el IMO» y la ficha. */
export const VESSEL_FORM_TEXTS = localized({
  es: {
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
  },
  en: {
    newTitle: 'New vessel',
    editTitle: (imo: string) => `Edit vessel ${imo}`,
    correctTitle: (imo: string) => `Correct the IMO of ${imo}`,
    viewTitle: (imo: string) => `Vessel ${imo}`,
    create: 'Create vessel',
    save: 'Save',
    correct: 'Correct the IMO',
    imo: 'IMO number',
    imoHelp: '7 digits; the last one is a check digit. It cannot be edited later.',
    newImo: 'Correct IMO number',
    reason: 'Reason for the correction',
    reasonHelp: '10 to 500 characters. It is kept in the record next to the previous IMO.',
    correctNote: 'Correcting the IMO changes the identifier other systems use to recognize the vessel. Only do it if the saved number is wrong.',
    name: 'Name',
    flag: 'Flag',
    callSign: 'Call sign (optional)',
    callSignHelp: 'Letters and numbers, up to 10.',
    mmsi: 'MMSI (optional)',
    mmsiHelp: '9 digits.',
    imoFixed: 'The IMO number cannot be edited. If it is wrong, the MDM Owner can correct it.',
    /** La naviera guardada perdió el rol o no está activa: la nave no se ofrece en SIL hasta reasignarla. */
    lineNotEligible: (line: string) =>
      `${line} no longer holds the «Shipping line» role: this vessel is unavailable in SIL. Choose another shipping line to use it again.`,
    created: (imo: string) => `Vessel ${imo} created.`,
    saved: (imo: string) => `Vessel ${imo} saved.`,
    corrected: (imo: string) => `IMO corrected: the vessel is now ${imo}.`,
    conflict: 'Someone else changed this vessel while you were editing. Your changes are still here.',
    previousImo: 'Previous IMO',
    correctionReason: 'Reason for the correction',
    correctionsTitle: 'IMO corrections',
    correctionsHelp: 'From newest to oldest.',
    correctionsEmpty: 'This vessel has no corrections: it keeps the IMO number it was registered with.',
    correctionChange: (previous: string, next: string) => `From ${previous} to ${next}`,
    createdAt: 'Created',
    updatedAt: 'Last modified',
    none: 'No data',
    loadSubject: 'the vessel',
  },
});

const VESSEL_REQUIRED: Readonly<Record<VesselField, string>> = localized({
  es: {
    imoNumber: 'Escribe el número IMO.',
    name: 'Escribe el nombre de la nave.',
    flag: 'Elige la bandera.',
    shippingLine: 'Elige la naviera.',
    callSign: 'Escribe el distintivo de llamada.',
    mmsi: 'Escribe el MMSI.',
  },
  en: {
    imoNumber: 'Enter the IMO number.',
    name: 'Enter the vessel name.',
    flag: 'Choose the flag.',
    shippingLine: 'Choose the shipping line.',
    callSign: 'Enter the call sign.',
    mmsi: 'Enter the MMSI.',
  },
});

const VESSEL_ISSUE = localized({
  es: {
    tooLong: 'El nombre admite hasta 120 caracteres.',
    imoInvalid: 'El número IMO tiene 7 dígitos y el último es de control: este no cuadra. Revísalo en el certificado de la nave.',
    callSignInvalid: 'El distintivo de llamada lleva letras y números, hasta 10.',
    mmsiInvalid: 'El MMSI tiene 9 dígitos.',
  } satisfies Record<Exclude<VesselIssue, 'required'>, string>,
  en: {
    tooLong: 'The name allows up to 120 characters.',
    imoInvalid: 'The IMO number has 7 digits and the last one is a check digit: this one does not match. Check it on the vessel certificate.',
    callSignInvalid: 'The call sign has letters and numbers, up to 10.',
    mmsiInvalid: 'The MMSI has 9 digits.',
  } satisfies Record<Exclude<VesselIssue, 'required'>, string>,
});

/** Mensaje de cada problema de campo de la nave. */
export function vesselIssueText(field: VesselField, issue: VesselIssue): string {
  return issue === 'required' ? VESSEL_REQUIRED[field] : VESSEL_ISSUE[issue];
}

const CORRECTION_ISSUE = localized({
  es: {
    imoRequired: 'Escribe el número IMO correcto.',
    reasonRequired: 'Escribe el motivo de la corrección.',
    imoInvalid: 'El número IMO tiene 7 dígitos y el último es de control: este no cuadra.',
    sameImo: 'Es el mismo número que ya tiene la nave.',
    reasonShort: 'Explica el motivo con al menos 10 caracteres.',
    reasonLong: 'El motivo admite hasta 500 caracteres.',
  } satisfies Record<Exclude<CorrectionIssue, 'required'> | 'imoRequired' | 'reasonRequired', string>,
  en: {
    imoRequired: 'Enter the correct IMO number.',
    reasonRequired: 'Enter the reason for the correction.',
    imoInvalid: 'The IMO number has 7 digits and the last one is a check digit: this one does not match.',
    sameImo: 'It is the same number the vessel already has.',
    reasonShort: 'Explain the reason in at least 10 characters.',
    reasonLong: 'The reason allows up to 500 characters.',
  } satisfies Record<Exclude<CorrectionIssue, 'required'> | 'imoRequired' | 'reasonRequired', string>,
});

/** Mensaje de cada problema de la corrección del IMO. */
export function correctionIssueText(field: 'imoNumber' | 'reason', issue: CorrectionIssue): string {
  if (issue !== 'required') return CORRECTION_ISSUE[issue];
  return field === 'imoNumber' ? CORRECTION_ISSUE.imoRequired : CORRECTION_ISSUE.reasonRequired;
}

/** Textos de la confirmación de desactivar o reactivar. */
export const VESSEL_TOGGLE_TEXTS = localized({
  es: {
    deactivateTitle: (imo: string) => `¿Desactivar la nave ${imo}?`,
    deactivateBody: 'Dejará de ofrecerse para elegir. No se borra: queda en la lista como desactivada y podrás reactivarla.',
    deactivateConfirm: 'Desactivar',
    deactivated: (imo: string) => `Nave ${imo} desactivada.`,
    activateTitle: (imo: string) => `¿Reactivar la nave ${imo}?`,
    activateBody: 'Se ofrecerá de nuevo para elegir. Para reactivarla, su naviera debe estar activa y con el rol «Naviera» vigente.',
    activateConfirm: 'Reactivar',
    activated: (imo: string) => `Nave ${imo} reactivada.`,
    conflict: 'Otra persona cambió esta nave hace un momento. Recarga para ver su estado.',
  },
  en: {
    deactivateTitle: (imo: string) => `Deactivate vessel ${imo}?`,
    deactivateBody: 'It will no longer be offered for selection. It is not deleted: it stays in the list as deactivated and you can reactivate it.',
    deactivateConfirm: 'Deactivate',
    deactivated: (imo: string) => `Vessel ${imo} deactivated.`,
    activateTitle: (imo: string) => `Reactivate vessel ${imo}?`,
    activateBody: 'It will be offered for selection again. To reactivate it, its shipping line must be active and hold a current «Shipping line» role.',
    activateConfirm: 'Reactivate',
    activated: (imo: string) => `Vessel ${imo} reactivated.`,
    conflict: 'Someone else changed this vessel a moment ago. Reload to see its status.',
  },
});
