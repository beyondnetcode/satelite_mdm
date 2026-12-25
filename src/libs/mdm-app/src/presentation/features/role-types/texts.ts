import type { PartyType, RoleNature } from '@mdm/contracts';
import type { RoleTypeField, RoleTypeIssue } from '../../../domain/role-type-form.ts';
import { localized } from '@suite/ui';

/**
 * Microcopy de P-MDM-04 «Tipos de rol» (UX-MDM-001 §5.7, US-MDM-014, D-046). Propuesta sin validar con usuarios
 * (SU-MDM-15).
 */
export const ROLE_TYPE_TEXTS = localized({
  es: {
    title: 'Tipos de rol',
    showInactive: 'Mostrar inactivos',
    showInactiveHelp: 'Incluye los tipos desactivados.',
    newRoleType: 'Nuevo tipo de rol',
    loading: 'los tipos de rol',
    count: (total: number) => (total === 1 ? '1 tipo de rol' : `${total} tipos de rol`),
    caption: (total: number) => `Tipos de rol, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    none: 'No hay tipos de rol activos.',
    noneAtAll: 'Aún no hay tipos de rol.',
    moreActions: (name: string) => `Más acciones del tipo de rol ${name}`,
    /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita). */
    viewTitle: (name: string) => `Tipo de rol ${name}`,
    noDescription: 'Sin descripción',
    rowActions: 'Acciones',
    active: 'Activo',
    inactive: 'Inactivo',
    yes: 'Sí',
    no: 'No',
    noCode: 'Sin código',
    edit: 'Editar',
    deactivate: 'Desactivar',
    activate: 'Reactivar',
  },
  en: {
    title: 'Role types',
    showInactive: 'Show inactive',
    showInactiveHelp: 'Includes deactivated types.',
    newRoleType: 'New role type',
    loading: 'the role types',
    count: (total: number) => (total === 1 ? '1 role type' : `${total} role types`),
    caption: (total: number) => `Role types, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no active role types.',
    noneAtAll: 'There are no role types yet.',
    moreActions: (name: string) => `More actions for role type ${name}`,
    /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita). */
    viewTitle: (name: string) => `Role type ${name}`,
    noDescription: 'No description',
    rowActions: 'Actions',
    active: 'Active',
    inactive: 'Inactive',
    yes: 'Yes',
    no: 'No',
    noCode: 'No code',
    edit: 'Edit',
    deactivate: 'Deactivate',
    activate: 'Reactivate',
  },
});

export const ROLE_TYPE_COLUMNS = localized({
  es: {
    code: 'Código',
    name: 'Nombre',
    /** Solo en la hoja de detalles: en la tabla va bajo el nombre. */
    description: 'Descripción',
    edifact: 'UN/EDIFACT 3035',
    partyTypes: 'Tipos de parte',
    fiscal: 'Exige identificador fiscal',
    /** D-074: papel estable o función en una operación. */
    nature: 'Uso',
    status: 'Estado',
  },
  en: {
    code: 'Code',
    name: 'Name',
    /** Solo en la hoja de detalles: en la tabla va bajo el nombre. */
    description: 'Description',
    edifact: 'UN/EDIFACT 3035',
    partyTypes: 'Party types',
    fiscal: 'Requires tax identifier',
    nature: 'Use',
    status: 'Status',
  },
});

export const PARTY_TYPE_LABEL = localized<Readonly<Record<PartyType, string>>>({
  es: {
    ORGANIZATION: 'Organización',
    PERSON: 'Persona',
  },
  en: {
    ORGANIZATION: 'Organization',
    PERSON: 'Person',
  },
});

/** Naturaleza del tipo de rol (D-074). */
export const NATURE_LABEL = localized<Readonly<Record<RoleNature, string>>>({
  es: { STANDING: 'Estable', TRANSACTIONAL: 'Por operación' },
  en: { STANDING: 'Standing', TRANSACTIONAL: 'Per operation' },
});

/** «Organización, persona». */
export function partyTypesText(types: readonly PartyType[]): string {
  const text = types.map((type) => PARTY_TYPE_LABEL[type].toLowerCase()).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Textos de los diálogos de P-MDM-04 (UX-MDM-001 §5.6 y §6.2). */
export const ROLE_TYPE_DIALOG_TEXTS = localized({
  es: {
    createTitle: 'Nuevo tipo de rol',
    editTitle: (name: string) => `Editar el tipo de rol ${name}`,
    create: 'Crear',
    save: 'Guardar',
    code: 'Código',
    codeHelp: 'Mayúsculas, números y guion bajo, por ejemplo AGENTE_DE_CARGA. No se puede cambiar después.',
    codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
    codeFixed: (code: string) => `Código: ${code}. No se puede cambiar.`,
    name: 'Nombre',
    description: 'Descripción (opcional)',
    edifact: 'Código UN/EDIFACT 3035 (opcional)',
    edifactHelp: 'Dos letras del calificador de parte, por ejemplo CN para consignatario.',
    partyTypes: 'Tipos de parte admitidos (obligatorio)',
    nature: 'Uso del rol',
    natureHelp: 'Estable: es así siempre, como cliente. Por operación: cambia en cada embarque, como consignatario.',
    fiscal: 'Exige identificador fiscal vigente',
    fiscalHelp: 'Solo se asigna a un socio de negocio con un identificador fiscal vigente, como la empresa del grupo.',
    created: (code: string) => `Tipo de rol ${code} creado.`,
    saved: 'Cambios guardados.',
    conflict: 'Otra persona cambió este tipo de rol mientras editabas. Tus cambios siguen aquí.',
    /** 0.13.0 (G-604): organizaciones que ya tienen el rol y dejarían de cumplir la regla nueva. */
    impactTitle: (affected: number, total: number) =>
      affected === 1
        ? `1 de ${total} ${total === 1 ? 'socio de negocio con este rol dejaría' : 'socios de negocio con este rol dejaría'} de cumplir la regla nueva.`
        : `${affected} de ${total} socios de negocio con este rol dejarían de cumplir la regla nueva.`,
    impactBody:
      'El cambio no las bloquea ni les quita el rol: quedan para que las revises. Descarga la lista, corrige lo que falte y, si estás de acuerdo, guarda de todos modos.',
    impactDownload: 'Descargar lista (CSV)',
    impactDownloading: 'Preparando la lista…',
    impactDownloadFailed: 'No se pudo preparar la lista. Inténtalo de nuevo.',
    saveAnyway: 'Guardar de todos modos',
    impactFile: (code: string) => `socios-de-negocio-afectados-${code.toLowerCase()}.csv`,
    deactivateTitle: (name: string) => `¿Desactivar el tipo de rol ${name}?`,
    deactivateBody:
      'Ya no se podrá asignar a roles nuevos ni elegir en el alta de socios de negocio. Los roles que ya lo usan se conservan con su vigencia. Podrás reactivarlo.',
    deactivateConfirm: 'Desactivar',
    deactivated: (name: string) => `Tipo de rol ${name} desactivado.`,
    activateTitle: (name: string) => `¿Reactivar el tipo de rol ${name}?`,
    activateBody: 'Se podrá asignar de nuevo a roles nuevos y elegir en el alta de socios de negocio.',
    activateConfirm: 'Reactivar',
    activated: (name: string) => `Tipo de rol ${name} reactivado.`,
    toggleConflict: 'Otra persona cambió este tipo de rol mientras lo veías.',
    checkField: 'Revisa este campo.',
  },
  en: {
    createTitle: 'New role type',
    editTitle: (name: string) => `Edit role type ${name}`,
    create: 'Create',
    save: 'Save',
    code: 'Code',
    codeHelp: 'Uppercase letters, numbers and underscore, for example FREIGHT_FORWARDER. It cannot be changed later.',
    codePreview: (code: string) => `It will be saved as ${code}. It cannot be changed later.`,
    codeFixed: (code: string) => `Code: ${code}. It cannot be changed.`,
    name: 'Name',
    description: 'Description (optional)',
    edifact: 'UN/EDIFACT 3035 code (optional)',
    edifactHelp: 'Two letters of the party qualifier, for example CN for consignee.',
    partyTypes: 'Allowed party types (required)',
    nature: 'Role use',
    natureHelp: 'Standing: it always applies, like customer. Per operation: it changes in each shipment, like consignee.',
    fiscal: 'Requires a current tax identifier',
    fiscalHelp: 'It is only assigned to a business partner with a current tax identifier, such as the group company.',
    created: (code: string) => `Role type ${code} created.`,
    saved: 'Changes saved.',
    conflict: 'Someone else changed this role type while you were editing. Your changes are still here.',
    /** 0.13.0 (G-604): organizaciones que ya tienen el rol y dejarían de cumplir la regla nueva. */
    impactTitle: (affected: number, total: number) =>
      affected === 1
        ? `1 of ${total} ${total === 1 ? 'business partner with this role' : 'business partners with this role'} would no longer meet the new rule.`
        : `${affected} of ${total} business partners with this role would no longer meet the new rule.`,
    impactBody:
      'The change does not block them or remove the role: they are left for you to review. Download the list, fix what is missing and, if you agree, save anyway.',
    impactDownload: 'Download list (CSV)',
    impactDownloading: 'Preparing the list…',
    impactDownloadFailed: 'The list could not be prepared. Try again.',
    saveAnyway: 'Save anyway',
    impactFile: (code: string) => `affected-organizations-${code.toLowerCase()}.csv`,
    deactivateTitle: (name: string) => `Deactivate role type ${name}?`,
    deactivateBody:
      'It can no longer be assigned to new roles or chosen when registering business partners. Roles that already use it are kept with their validity. You can reactivate it.',
    deactivateConfirm: 'Deactivate',
    deactivated: (name: string) => `Role type ${name} deactivated.`,
    activateTitle: (name: string) => `Reactivate role type ${name}?`,
    activateBody: 'It can be assigned to new roles and chosen when registering business partners again.',
    activateConfirm: 'Reactivate',
    activated: (name: string) => `Role type ${name} reactivated.`,
    toggleConflict: 'Someone else changed this role type while you were viewing it.',
    checkField: 'Check this field.',
  },
});

const MESSAGES = localized<Readonly<Record<RoleTypeField, Partial<Record<RoleTypeIssue['kind'], string>>>>>({
  es: {
    code: {
      required: 'Escribe un código.',
      code_format: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres. Por ejemplo, AGENTE_DE_CARGA.',
      taken: 'Ya existe un tipo de rol con este código, aunque esté desactivado. Usa otro código.',
    },
    name: { required: 'Escribe el nombre.', too_long: 'El nombre admite hasta 200 caracteres.' },
    description: { too_long: 'La descripción admite hasta 500 caracteres.' },
    unEdifact3035Code: { edifact_format: 'El código UN/EDIFACT 3035 son dos letras, por ejemplo CN.' },
    allowedPartyTypes: { required: 'Elige al menos un tipo de parte.' },
  },
  en: {
    code: {
      required: 'Enter a code.',
      code_format: 'The code starts with a letter and has only letters, numbers and underscore, 2 to 50 characters. For example, FREIGHT_FORWARDER.',
      taken: 'A role type with this code already exists, even if deactivated. Use another code.',
    },
    name: { required: 'Enter the name.', too_long: 'The name allows up to 200 characters.' },
    description: { too_long: 'The description allows up to 500 characters.' },
    unEdifact3035Code: { edifact_format: 'The UN/EDIFACT 3035 code is two letters, for example CN.' },
    allowedPartyTypes: { required: 'Choose at least one party type.' },
  },
});

/** Mensaje de un campo: dice qué falta y cómo corregirlo (UX-MDM-001 §6.3). */
export function roleTypeFieldMessage(field: RoleTypeField, issue: RoleTypeIssue): string {
  return MESSAGES[field][issue.kind] ?? ROLE_TYPE_DIALOG_TEXTS.checkField;
}
