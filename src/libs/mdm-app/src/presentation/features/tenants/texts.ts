import { formatInstant } from '@suite/ui';
import type { TenantStatus } from '@mdm/contracts';

/**
 * Microcopy de «Inquilinos» (API-MDM-001 1.0.0; ADR-0270, D-078). «Inquilino» es el nombre en español del `Tenant`
 * (glosario de la suite). Propuesta sin validar con usuarios, como el resto de MDM (SU-MDM-15).
 */

export const TENANT_TEXTS = {
  title: 'Inquilinos',
  searchLabel: 'Buscar por código o nombre',
  textField: 'Código o nombre',
  statusLabel: 'Estado',
  statusAny: 'Activos y suspendidos',
  originLabel: 'Origen',
  originAny: 'Todos',
  originLinked: 'Vinculados a una organización',
  originManual: 'Manuales',
  clear: 'Limpiar',
  emptyTitle: 'Busca un inquilino para ver resultados.',
  emptyBody: 'Escribe parte de su código o nombre y pulsa Intro, o elige un estado o un origen.',
  none: 'Ningún inquilino cumple estos filtros.',
  noneHint: 'Prueba con otro texto o quita un filtro.',
  loading: 'los inquilinos',
  newTenant: 'Nuevo inquilino',
  more: 'Ver más',
  count: (shown: number, more: boolean) => `${String(shown)} ${shown === 1 ? 'inquilino' : 'inquilinos'}${more ? ' (hay más)' : ''}`,
  caption: 'Inquilinos encontrados',
  columns: { code: 'Código', name: 'Nombre', origin: 'Origen', identifier: 'Identificador', status: 'Estado' },
  originLinkedTo: (code: string) => `Vinculado a ${code}`,
  originOwn: 'Manual',
  proposalPending: 'Propuesta de sedes pendiente',
} as const;

export const TENANT_STATUS_TEXT: Readonly<Record<TenantStatus, string>> = {
  Active: 'Activo',
  Suspended: 'Suspendido',
  Archived: 'Archivado',
};

export const TENANT_PAGE_TEXTS = {
  back: 'Inquilinos',
  notFound: 'No encontramos este inquilino. Puede que el enlace esté mal.',
  loading: 'el inquilino',
  tabs: { datos: 'Datos', sedes: 'Sedes' },
  tabsLabel: 'Secciones del inquilino',
  moreActions: 'Más acciones del inquilino',
  edit: 'Editar datos',
  link: 'Vincular a organización',
  unlink: 'Desvincular',
  suspend: 'Suspender',
  activate: 'Reactivar',
  archive: 'Archivar',
  archivedNotice: 'Este inquilino está archivado: es de solo lectura.',
  suspendedNotice: 'Este inquilino está suspendido: no se pueden abrir ni reactivar sedes.',
  dataGroup: 'Datos publicados',
  code: 'Código',
  name: 'Nombre',
  identifier: 'Identificador',
  noIdentifier: 'Sin identificador',
  origin: 'Origen',
  linkedTo: 'Vinculado a la organización',
  manualOrigin: 'Manual: nombre, identificador y sedes propios.',
  linkedHelp: 'El nombre, el identificador y las sedes son los de la organización y se editan en ella.',
  parent: 'Inquilino padre',
  noParent: 'Sin padre',
  /** Van antes de `<AuditStamp>` (fecha y hora del navegador · quién, D-1072). */
  created: 'Creado el ',
  updated: 'Última modificación el ',
  proposalTitle: 'Propuesta de sedes pendiente',
  proposalBody: (at: string, by: string) =>
    `El ${formatInstant(at)}, ${by} vinculó este inquilino a la organización cuando aún tenía sedes propias abiertas. Mientras no se decida, siguen rigiendo las sedes propias.`,
  proposalConfirm: 'Usar las sedes de la organización',
  proposalReject: 'Mantener las sedes propias',
} as const;

export const TENANT_BRANCH_TEXTS = {
  heading: 'Sedes',
  fromOrganization: (code: string) => `Las sedes son los establecimientos de la organización ${code}. Se editan en la organización.`,
  openEstablishments: 'Ver los establecimientos en la organización',
  own: 'Sedes propias del inquilino.',
  proposalOwn: 'Rigen las sedes propias hasta que se decida la propuesta de sedes.',
  open: 'Abrir sede',
  openBlockedSuspended: 'El inquilino está suspendido: reactívalo para abrir sedes.',
  none: 'Este inquilino no tiene sedes.',
  caption: 'Sedes del inquilino',
  columns: { code: 'Código', name: 'Nombre', kind: 'Tipo', address: 'Dirección', status: 'Estado' },
  moreActions: (code: string) => `Más acciones de la sede ${code}`,
  /** Título de la hoja de detalles de solo lectura de la sede (el «ver» de quien no la edita). */
  viewTitle: (code: string) => `Sede ${code}`,
  rowActions: 'Acciones',
  edit: 'Editar',
  deactivate: 'Desactivar',
  reactivate: 'Reactivar',
  close: 'Cerrar',
  deactivated: (code: string) => `Sede ${code} desactivada.`,
  reactivated: (code: string) => `Sede ${code} reactivada.`,
  closed: (code: string) => `Sede ${code} cerrada.`,
  closePrincipal: 'Es la sede principal: al cerrarla, el inquilino queda sin sede principal.',
  openTitle: 'Abrir sede',
  editTitle: (code: string) => `Editar la sede ${code}`,
  opened: 'Sede abierta.',
  codeHelp: 'No se podrá cambiar ni reutilizar, aunque la sede se cierre.',
  principalHelp: 'Marca la sede principal del inquilino; solo puede haber una activa.',
} as const;

export const TENANT_DIALOG_TEXTS = {
  newTitle: 'Nuevo inquilino',
  editTitle: (code: string) => `Editar los datos de ${code}`,
  create: 'Crear',
  save: 'Guardar',
  created: (code: string) => `Inquilino ${code} creado.`,
  saved: 'Cambios guardados.',
  originLegend: 'Origen de los datos',
  originManual: 'Manual: escribo el nombre y abro sus sedes',
  originLinked: 'Vinculado a una organización de MDM',
  originHelp: 'Vinculado, el nombre, el RUC y las sedes los pone la organización y se mantienen en ella.',
  code: 'Código',
  codeHelp: 'Por ejemplo, ORG. No se podrá cambiar ni reutilizar, aunque el inquilino se archive.',
  name: 'Nombre',
  scheme: 'Tipo de documento',
  schemeNone: 'Sin identificador',
  schemeHelp: 'Opcional. El identificador propio del inquilino manual.',
  value: 'Número',
  organization: 'Organización',
  organizationHelp: 'Búscala por código, razón social o RUC. Una organización solo puede ser un inquilino.',
  noMatches: 'Ninguna organización activa o suspendida coincide.',
  matches: (count: number) => `${String(count)} ${count === 1 ? 'organización' : 'organizaciones'}`,
  schemesLoading: 'los tipos de documento',
  linkTitle: (code: string) => `Vincular ${code} a una organización`,
  linkSubmit: 'Vincular',
  linked: (code: string) => `Inquilino ${code} vinculado.`,
  linkBody: 'El nombre, el identificador y las sedes del inquilino pasarán a ser los de la organización.',
  linkPendingNotice: (count: number) =>
    `El inquilino tiene ${String(count)} ${count === 1 ? 'sede propia abierta' : 'sedes propias abiertas'}: no se reemplazan al vincular. Quedará una propuesta de sedes que tendrás que confirmar o rechazar.`,
} as const;

/** Confirmaciones de la ficha: título en forma de pregunta, efecto y verbo exacto (UX-MDM-001 §5.6). */
export const TENANT_CONFIRM_TEXTS = {
  unlink: {
    title: (code: string) => `¿Desvincular ${code} de su organización?`,
    body: (organization: string) =>
      `Las sedes de ${organization} pasarán a ser sedes propias del inquilino, con el mismo código, y desde entonces se editarán aquí. El nombre y el identificador actuales quedarán como propios. La organización no cambia.`,
    confirm: 'Desvincular',
    done: (code: string) => `Inquilino ${code} desvinculado. Sus sedes ahora son propias.`,
  },
  suspend: {
    title: (code: string) => `¿Suspender ${code}?`,
    body: 'Mientras esté suspendido no se podrán abrir ni reactivar sedes. Se puede reactivar en cualquier momento.',
    confirm: 'Suspender',
    done: (code: string) => `Inquilino ${code} suspendido.`,
  },
  activate: {
    title: (code: string) => `¿Reactivar ${code}?`,
    body: 'El inquilino vuelve a estar activo.',
    confirm: 'Reactivar',
    done: (code: string) => `Inquilino ${code} reactivado.`,
  },
  archive: {
    title: (code: string) => `¿Archivar ${code}?`,
    body: 'Archivar es definitivo: el inquilino quedará de solo lectura y su código no se podrá reutilizar.',
    confirm: 'Archivar',
    done: (code: string) => `Inquilino ${code} archivado.`,
  },
  confirmProposal: {
    title: '¿Usar las sedes de la organización?',
    body: (count: number) =>
      `Las ${String(count)} sedes propias abiertas se cerrarán (su código no se reutiliza) y las sedes del inquilino pasarán a ser los establecimientos de la organización.`,
    confirm: 'Usar las de la organización',
    done: 'Ahora las sedes son las de la organización.',
  },
  rejectProposal: {
    title: '¿Mantener las sedes propias?',
    body: 'Se deshará la vinculación con la organización: el inquilino vuelve a ser manual, con sus sedes y sus datos propios.',
    confirm: 'Mantener las propias',
    done: 'Se mantuvieron las sedes propias y se deshizo la vinculación.',
  },
  deactivateBranch: {
    title: (code: string) => `¿Desactivar la sede ${code}?`,
    body: 'Se puede reactivar después.',
    confirm: 'Desactivar',
  },
  reactivateBranch: {
    title: (code: string) => `¿Reactivar la sede ${code}?`,
    body: 'La sede vuelve a estar activa.',
    confirm: 'Reactivar',
  },
  closeBranch: {
    title: (code: string) => `¿Cerrar la sede ${code}?`,
    body: (code: string) => `Cerrar es definitivo e irreversible: la sede no se podrá modificar ni reactivar, y el código ${code} no se reutiliza.`,
    confirm: 'Cerrar',
  },
} as const;
