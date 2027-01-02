import { formatCivilDate, localized } from '@suite/ui';

/**
 * Microcopy de P-MDM-07 «Tipos de relación» (UX-MDM-001 §5.8, US-MDM-015; API-MDM-002 0.21.0 §3.9.1, D-971). Propuesta sin validar
 * con usuarios (SU-MDM-15).
 */
export const RELATIONSHIP_KIND_TEXTS = localized({
  es: {
    title: 'Tipos de relación',
    noPermission: 'Esta pantalla es para quien administra los catálogos de MDM. Pide el permiso al responsable de datos maestros.',
    loading: 'los tipos de relación',
    count: (total: number) => (total === 1 ? '1 tipo de relación' : `${total} tipos de relación`),
    caption: (total: number) => `Tipos de relación, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
    none: 'Aún no hay tipos de relación.',
    anyOrganization: 'Cualquier socio de negocio',
    requiredEnd: 'Exige al menos un rol',
    inactiveRole: (name: string) => `${name} (desactivado)`,
    editRoles: 'Editar roles',
    editRolesOf: (name: string) => `Editar roles de ${name}`,
    /** Título de la hoja de detalles de solo lectura que abre el código (el tipo no se edita, G-555). */
    viewTitle: (name: string) => `Tipo de relación ${name}`,
    rowActions: 'Acciones',
  },
  en: {
    title: 'Relationship kinds',
    noPermission: 'This screen is for whoever manages the MDM catalogs. Ask the master data owner for permission.',
    loading: 'the relationship kinds',
    count: (total: number) => (total === 1 ? '1 relationship kind' : `${total} relationship kinds`),
    caption: (total: number) => `Relationship kinds, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no relationship kinds yet.',
    anyOrganization: 'Any business partner',
    requiredEnd: 'Requires at least one role',
    inactiveRole: (name: string) => `${name} (deactivated)`,
    editRoles: 'Edit roles',
    editRolesOf: (name: string) => `Edit roles of ${name}`,
    /** Título de la hoja de detalles de solo lectura que abre el código (el tipo no se edita, G-555). */
    viewTitle: (name: string) => `Relationship kind ${name}`,
    rowActions: 'Actions',
  },
});

export const RELATIONSHIP_KIND_COLUMNS = localized({
  es: {
    kind: 'Tipo de relación',
    /** Solo en la hoja de detalles: en la tabla, nombre y código van juntos bajo «Tipo de relación». */
    code: 'Código',
    name: 'Nombre',
    from: 'Origen',
    to: 'Destino',
  },
  en: {
    kind: 'Relationship kind',
    /** Solo en la hoja de detalles: en la tabla, nombre y código van juntos bajo «Tipo de relación». */
    code: 'Code',
    name: 'Name',
    from: 'Source',
    to: 'Target',
  },
});

/** Textos del diálogo de edición de la regla (C-24, con el contraste previo de C-25). */
export const ROLE_RULES_DIALOG_TEXTS = localized({
  es: {
    title: (name: string) => `Roles admitidos en «${name}»`,
    save: 'Guardar',
    code: (code: string) => `Código: ${code}. El tipo de relación no se edita aquí.`,
    endLegend: (end: string, label: string) => `${end}: ${label}`,
    anyHelp: 'Sin roles marcados, admite cualquier socio de negocio.',
    requiredHelp: 'Este extremo exige al menos un rol.',
    requiredError: 'Marca al menos un rol en este extremo.',
    noRoles: 'No hay tipos de rol activos para socios de negocio.',
    saved: 'Roles admitidos guardados.',
    conflict: 'Otra persona cambió los roles de este tipo de relación mientras editabas. Tus cambios siguen aquí.',
    checking: 'Comprobando las relaciones…',
    /** C-25: extremos que dejarían de cumplir la regla. */
    blockedTitle: (affected: number) =>
      affected === 1
        ? '1 relación vigente o por empezar depende de un rol que quitas.'
        : `${affected} relaciones vigentes o por empezar dependen de los roles que quitas.`,
    blockedBody:
      'Sus socios de negocio dejarían de cumplir la regla. Asígnales otro rol admitido, o termina esas relaciones (anúlalas, si aún no empiezan), antes de quitarlo; mientras tanto, no se puede guardar.',
    blockedItem: (legalName: string, end: string, roles: string) => `${legalName} (${end}), con ${roles}`,
    /** La relación aún no empieza (D-141): va detrás de la línea anterior. */
    blockedUpcoming: (date: string) => `; empieza el ${formatCivilDate(date)}`,
    blockedMore: (shown: number) => (shown === 1 ? 'Hay más en tu empresa: solo se muestra el primer socio.' : `Hay más en tu empresa: solo se muestran los ${shown} primeros.`),
    /** Relaciones de otros tenants: cuántas, sin nombrarlas (G-788). */
    blockedOthers: (others: number) =>
      others === 1
        ? '1 es de otra empresa de la suite. No se muestra de quién, y solo esa empresa puede cambiarla.'
        : `${others} son de otras empresas de la suite. No se muestra de quién, y solo esas empresas pueden cambiarlas.`,
    ends: { from: 'Origen', to: 'Destino' },
  },
  en: {
    title: (name: string) => `Roles allowed in «${name}»`,
    save: 'Save',
    code: (code: string) => `Code: ${code}. The relationship kind is not edited here.`,
    endLegend: (end: string, label: string) => `${end}: ${label}`,
    anyHelp: 'With no roles checked, any business partner is allowed.',
    requiredHelp: 'This end requires at least one role.',
    requiredError: 'Check at least one role for this end.',
    noRoles: 'There are no active role types for business partners.',
    saved: 'Allowed roles saved.',
    conflict: 'Someone else changed the roles of this relationship kind while you were editing. Your changes are still here.',
    checking: 'Checking relationships…',
    /** C-25: extremos que dejarían de cumplir la regla. */
    blockedTitle: (affected: number) =>
      affected === 1
        ? '1 current or upcoming relationship depends on a role you are removing.'
        : `${affected} current or upcoming relationships depend on the roles you are removing.`,
    blockedBody:
      'Their business partners would no longer meet the rule. Assign them another allowed role, or end those relationships (annul them if they have not started), before removing it; until then, it cannot be saved.',
    blockedItem: (legalName: string, end: string, roles: string) => `${legalName} (${end}), with ${roles}`,
    blockedUpcoming: (date: string) => `; starts on ${formatCivilDate(date)}`,
    blockedMore: (shown: number) => (shown === 1 ? 'There are more in your company: only the first partner is shown.' : `There are more in your company: only the first ${shown} are shown.`),
    /** Relaciones de otros tenants: cuántas, sin nombrarlas (G-788). */
    blockedOthers: (others: number) =>
      others === 1
        ? '1 belongs to another company in the suite. Its name is not shown, and only that company can change it.'
        : `${others} belong to other companies in the suite. Their names are not shown, and only those companies can change them.`,
    ends: { from: 'Source', to: 'Target' },
  },
});
