import type { ExternalSystemEntry } from '@mdm/contracts';
import type { ExternalSystemIssue } from '../../../domain/external-system-form.ts';

/**
 * Microcopy de P-MDM-05 «Sistemas» (G-564, §3.7 de API-MDM-002): el catálogo sistema → instancias → tipos de
 * objeto contra el que se valida la referencia externa. Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const EXTERNAL_SYSTEM_TEXTS = {
  title: 'Sistemas',
  originFilter: 'Procedencia',
  originAny: 'Todas las procedencias',
  noneWithOrigin: 'No hay sistemas con esta procedencia.',
  showInactive: 'Mostrar inactivos',
  showInactiveHelp: 'Incluye los sistemas desactivados.',
  newSystem: 'Nuevo sistema',
  loading: 'los sistemas',
  count: (total: number) => (total === 1 ? '1 sistema' : `${total} sistemas`),
  caption: (total: number) => `Sistemas, ${total} ${total === 1 ? 'resultado' : 'resultados'}`,
  none: 'No hay sistemas activos.',
  noneAtAll: 'Aún no hay sistemas. Sin ellos no se pueden vincular referencias externas.',
  moreActions: (name: string) => `Más acciones del sistema ${name}`,
  /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita). */
  viewTitle: (name: string) => `Sistema ${name}`,
  noDescription: 'Sin descripción',
  yes: 'Sí',
  no: 'No',
  rowActions: 'Acciones',
  active: 'Activo',
  inactive: 'Inactivo',
  edit: 'Editar',
  deactivate: 'Desactivar',
  activate: 'Reactivar',
  noInstances: 'Sin instancias',
  noObjectTypes: 'Sin tipos de objeto',
  inactiveEntry: (name: string) => `${name} (inactiva)`,
  inactiveObjectType: (name: string) => `${name} (inactivo)`,
  /** PROP-MDM-006 §9.3: BU-06 `?systemCode=`. */
  viewUnits: 'Ver unidades que lo usan',
  noReferences: 'No admite referencias',
} as const;

export const EXTERNAL_SYSTEM_COLUMNS = {
  code: 'Código',
  name: 'Nombre',
  /** Solo en la hoja de detalles: en la tabla va bajo el nombre. */
  description: 'Descripción',
  origin: 'Procedencia',
  /** Solo en la hoja de detalles: el dato del formulario «Admite referencias externas». */
  acceptsReferences: 'Admite referencias externas',
  instances: 'Instancias',
  objectTypes: 'Tipos de objeto',
  status: 'Estado',
  /** API-MDM-002 0.25.0 (`organizacion_arch#ADR-0296` D4): el identificador que acuña MDM y que viaja en los eventos. */
  id: 'Identificador',
} as const;

/** Procedencia del sistema (PROP-MDM-006 §9.3, DA-18). */
export const ORIGIN_LABELS = { INTERNAL: 'De la suite', GROUP: 'Del grupo', CUSTOMER: 'De clientes' } as const;

/** «Producción, Calidad (inactiva)»: lo que se ve de una lista de entradas en la tabla. */
export function entriesText(entries: readonly ExternalSystemEntry[], empty: string, inactive: (name: string) => string): string {
  if (entries.length === 0) return empty;
  return entries.map((entry) => (entry.isActive ? entry.name : inactive(entry.name))).join(', ');
}

/** Textos de los diálogos de P-MDM-05. */
export const EXTERNAL_SYSTEM_DIALOG_TEXTS = {
  createTitle: 'Nuevo sistema',
  editTitle: (name: string) => `Editar el sistema ${name}`,
  create: 'Crear',
  save: 'Guardar',
  code: 'Código',
  codeHelp: 'Mayúsculas, números y guion bajo, por ejemplo ERP o WMS_CALLAO. No se puede cambiar después.',
  codePreview: (code: string) => `Se guardará como ${code}. No se puede cambiar después.`,
  codeFixed: (code: string) => `Código: ${code}. No se puede cambiar.`,
  origin: 'Procedencia',
  originInternal: 'De la suite: un sistema con sigla de la suite (SIL, WMS, TMS…)',
  originGroup: 'Del grupo: un sistema de terceros que opera el grupo, como el ERP corporativo',
  originCustomer: 'De clientes: el sistema de un cliente u otro tercero ajeno al grupo',
  originHelp: 'Solo los de la suite y los del grupo se pueden usar en las unidades de negocio. «De la suite» no se puede cambiar después.',
  originEditHelp: 'Corrige si es del grupo o de clientes. Solo los del grupo se pueden usar en las unidades de negocio.',
  originFixed: (origin: string) => `Procedencia: ${origin}. No se puede cambiar.`,
  toCustomerNotice:
    'Al pasar a «De clientes», las unidades de negocio que ya lo usan lo conservan con un aviso, pero no se podrá añadir a otras.',
  acceptsReferences: 'Admite referencias externas',
  acceptsReferencesHelp:
    'Márcalo si en este sistema viven claves de las organizaciones o los servicios. Sin referencias no hacen falta tipos de objeto; el sistema solo se usa en las unidades de negocio.',
  name: 'Nombre',
  description: 'Descripción (opcional)',
  created: (code: string) => `Sistema ${code} creado.`,
  saved: 'Cambios guardados.',
  conflict: 'Otra persona cambió este sistema mientras editabas. Tus cambios siguen aquí.',
  instancesLegend: 'Instancias',
  instancesHelp:
    'El entorno o la instalación del sistema (producción, calidad…). Si declaras alguna, toda referencia a este sistema debe elegir una. Si no declaras ninguna, las referencias no llevan instancia.',
  objectTypesLegend: 'Tipos de objeto',
  objectTypesHelp:
    'Qué clases de objeto guarda el sistema (empresa, sede, servicio de venta…) y a qué se aplica cada una. Toda referencia debe elegir uno que corresponda a lo que vincula. Un sistema activo necesita al menos un tipo activo.',
  addInstance: 'Agregar instancia',
  addObjectType: 'Agregar tipo de objeto',
  removeNew: 'Quitar',
  noEntries: 'Aún no hay ninguno.',
  fixedEntriesNote: 'Lo que ya existe no se quita: se desactiva.',
  instanceCode: (position: number) => `Código de la instancia ${position}`,
  instanceName: (position: number) => `Nombre de la instancia ${position}`,
  instanceActive: (position: number) => `Instancia ${position} activa`,
  instanceFixed: (code: string) => `Instancia ${code}`,
  instanceRemove: (position: number) => `Quitar la instancia ${position}`,
  objectTypeCode: (position: number) => `Código del tipo de objeto ${position}`,
  objectTypeName: (position: number) => `Nombre del tipo de objeto ${position}`,
  objectTypeActive: (position: number) => `Tipo de objeto ${position} activo`,
  objectTypeFixed: (code: string) => `Tipo de objeto ${code}`,
  objectTypeRemove: (position: number) => `Quitar el tipo de objeto ${position}`,
  appliesToLegend: (position: number) => `Se aplica a (tipo de objeto ${position})`,
  appliesToHelp: 'Marca a qué se puede vincular este tipo: una organización, una sede o un servicio.',
  deactivateTitle: (name: string) => `¿Desactivar el sistema ${name}?`,
  deactivateBody:
    'Ya no se podrán vincular referencias nuevas con este sistema. Las referencias que ya lo usan se conservan. Podrás reactivarlo.',
  deactivateConfirm: 'Desactivar',
  deactivated: (name: string) => `Sistema ${name} desactivado.`,
  activateTitle: (name: string) => `¿Reactivar el sistema ${name}?`,
  activateBody: 'Se podrán vincular referencias nuevas con este sistema.',
  activateConfirm: 'Reactivar',
  activated: (name: string) => `Sistema ${name} reactivado.`,
  toggleConflict: 'Otra persona cambió este sistema mientras lo veías.',
} as const;

type Messages = Partial<Record<ExternalSystemIssue['kind'], string>>;

/**
 * Mensajes por alcance y campo: `system.*` son los del formulario (`code`, `name`, `description`, `objectTypes`) y `entry.*`
 * los de una fila de instancia o de tipo de objeto (`instances.0.code`, `objectTypes.1.appliesTo`…).
 */
const MESSAGES: Readonly<Record<string, Messages>> = {
  'system.code': {
    required: 'Escribe un código.',
    code_format: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres. Por ejemplo, ERP.',
    taken: 'Ya existe un sistema con este código, aunque esté desactivado. Usa otro código.',
  },
  'system.name': { required: 'Escribe el nombre.', too_long: 'El nombre admite hasta 200 caracteres.' },
  'system.description': { too_long: 'La descripción admite hasta 500 caracteres.' },
  // 0.13.0 (G-770): un sistema activo necesita al menos un tipo de objeto activo.
  'system.objectTypes': {
    type_required: 'Un sistema activo que admite referencias necesita al menos un tipo de objeto activo. Agrega uno, desmarca «Admite referencias externas» o desactiva el sistema.',
  },
  // PROP-MDM-001 O-2: solo las siglas de la suite son «De la suite».
  'system.origin': { internal_code_unknown: 'Solo un sistema con sigla de la suite (DT, CNS, TMS, WMS, MDM, CMS, YMS, SIL, UMS o XMS) es «De la suite». Elige «Del grupo» o «De clientes».' },
  'entry.code': {
    required: 'Escribe el código.',
    code_format: 'El código lleva solo letras, números, guion y guion bajo, hasta 50 caracteres. Por ejemplo, PROD.',
    duplicate: 'Este código ya está en la lista. Usa otro.',
  },
  'entry.name': { required: 'Escribe el nombre.', too_long: 'El nombre admite hasta 200 caracteres.' },
  // 0.13.0 (G-763): «Se aplica a» de un tipo de objeto.
  'entry.appliesTo': { applies_required: 'Marca al menos un objeto: organización, sede o servicio.' },
};

/** Etiqueta de cada objeto de MDM en «Se aplica a». */
export const APPLIES_TO_LABELS = { PARTY: 'Organización', ESTABLISHMENT: 'Sede', SERVICE: 'Servicio' } as const;

/** Mensaje de un error de campo (`code`, `name`, `description`, `instances.0.code`…): dice qué falta y cómo corregirlo. */
export function externalSystemFieldMessage(key: string, issue: ExternalSystemIssue): string {
  const parts = key.split('.');
  const scope = parts.length === 1 ? 'system' : 'entry';
  return MESSAGES[`${scope}.${parts.at(-1) ?? ''}`]?.[issue.kind] ?? 'Revisa este campo.';
}
