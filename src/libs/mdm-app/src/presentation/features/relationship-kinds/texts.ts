/**
 * Microcopy de P-MDM-07 «Tipos de relación» (UX-MDM-001 §5.8, US-MDM-015; API-MDM-002 0.21.0 §3.9.1, D-971). Propuesta sin validar
 * con usuarios (SU-MDM-15).
 */
export const RELATIONSHIP_KIND_TEXTS = {
  title: 'Tipos de relación',
  noPermission: 'Esta pantalla es para quien administra los catálogos de MDM. Pide el permiso al responsable de datos maestros.',
  loading: 'los tipos de relación',
  count: (total: number) => (total === 1 ? '1 tipo de relación' : `${total} tipos de relación`),
  caption: (total: number) => `Tipos de relación, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  none: 'Aún no hay tipos de relación.',
  anyOrganization: 'Cualquier organización',
  requiredEnd: 'Exige al menos un rol',
  inactiveRole: (name: string) => `${name} (desactivado)`,
  editRoles: 'Editar roles',
  editRolesOf: (name: string) => `Editar roles de ${name}`,
  /** Título de la hoja de detalles de solo lectura que abre el código (el tipo no se edita, G-555). */
  viewTitle: (name: string) => `Tipo de relación ${name}`,
  rowActions: 'Acciones',
} as const;

export const RELATIONSHIP_KIND_COLUMNS = {
  kind: 'Tipo de relación',
  /** Solo en la hoja de detalles: en la tabla, nombre y código van juntos bajo «Tipo de relación». */
  code: 'Código',
  name: 'Nombre',
  from: 'Origen',
  to: 'Destino',
} as const;

/** Textos del diálogo de edición de la regla (C-24, con el contraste previo de C-25). */
export const ROLE_RULES_DIALOG_TEXTS = {
  title: (name: string) => `Roles admitidos en «${name}»`,
  save: 'Guardar',
  code: (code: string) => `Código: ${code}. El tipo de relación no se edita aquí.`,
  endLegend: (end: string, label: string) => `${end}: ${label}`,
  anyHelp: 'Sin roles marcados, admite cualquier organización.',
  requiredHelp: 'Este extremo exige al menos un rol.',
  requiredError: 'Marca al menos un rol en este extremo.',
  noRoles: 'No hay tipos de rol activos para organizaciones.',
  saved: 'Roles admitidos guardados.',
  conflict: 'Otra persona cambió los roles de este tipo de relación mientras editabas. Tus cambios siguen aquí.',
  checking: 'Comprobando las relaciones vigentes…',
  /** C-25: extremos que dejarían de cumplir la regla. */
  blockedTitle: (affected: number) =>
    affected === 1
      ? '1 relación vigente depende de un rol que quitas.'
      : `${affected} relaciones vigentes dependen de los roles que quitas.`,
  blockedBody:
    'Sus organizaciones dejarían de cumplir la regla. Asígnales otro rol admitido o termina esas relaciones antes de quitarlo; mientras tanto, no se puede guardar.',
  blockedItem: (legalName: string, end: string, roles: string) => `${legalName} (${end}), con ${roles}`,
  blockedMore: (shown: number, total: number) => `Se muestran ${shown} de ${total}.`,
  ends: { from: 'Origen', to: 'Destino' },
} as const;
