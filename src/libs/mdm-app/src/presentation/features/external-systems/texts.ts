import type { ExternalSystemEntry } from '@mdm/contracts';
import type { ExternalSystemIssue } from '../../../domain/external-system-form.ts';
import { localized } from '@suite/ui';

/**
 * Microcopy de P-MDM-05 «Sistemas» (G-564, §3.7 de API-MDM-002): el catálogo sistema → instancias → tipos de
 * objeto contra el que se valida la referencia externa. Propuesta sin validar con usuarios (SU-MDM-15).
 */
export const EXTERNAL_SYSTEM_TEXTS = localized({
  es: {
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
  },
  en: {
    title: 'Systems',
    originFilter: 'Origin',
    originAny: 'All origins',
    noneWithOrigin: 'There are no systems with this origin.',
    showInactive: 'Show inactive',
    showInactiveHelp: 'Includes deactivated systems.',
    newSystem: 'New system',
    loading: 'the systems',
    count: (total: number) => (total === 1 ? '1 system' : `${total} systems`),
    caption: (total: number) => `Systems, ${total} ${total === 1 ? 'result' : 'results'}`,
    none: 'There are no active systems.',
    noneAtAll: 'There are no systems yet. Without them, external references cannot be linked.',
    moreActions: (name: string) => `More actions for system ${name}`,
    /** Título de la hoja de detalles de solo lectura (el «ver» de quien no edita). */
    viewTitle: (name: string) => `System ${name}`,
    noDescription: 'No description',
    yes: 'Yes',
    no: 'No',
    rowActions: 'Actions',
    active: 'Active',
    inactive: 'Inactive',
    edit: 'Edit',
    deactivate: 'Deactivate',
    activate: 'Reactivate',
    noInstances: 'No instances',
    noObjectTypes: 'No object types',
    inactiveEntry: (name: string) => `${name} (inactive)`,
    inactiveObjectType: (name: string) => `${name} (inactive)`,
    /** PROP-MDM-006 §9.3: BU-06 `?systemCode=`. */
    viewUnits: 'View business units that use it',
    noReferences: 'Does not accept references',
  },
});

export const EXTERNAL_SYSTEM_COLUMNS = localized({
  es: {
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
  },
  en: {
    code: 'Code',
    name: 'Name',
    /** Solo en la hoja de detalles: en la tabla va bajo el nombre. */
    description: 'Description',
    origin: 'Origin',
    /** Solo en la hoja de detalles: el dato del formulario «Admite referencias externas». */
    acceptsReferences: 'Accepts external references',
    instances: 'Instances',
    objectTypes: 'Object types',
    status: 'Status',
    /** API-MDM-002 0.25.0 (`organizacion_arch#ADR-0296` D4): el identificador que acuña MDM y que viaja en los eventos. */
    id: 'Identifier',
  },
});

/** Procedencia del sistema (PROP-MDM-006 §9.3, DA-18). */
export const ORIGIN_LABELS = localized({
  es: {
    INTERNAL: 'De la suite',
    GROUP: 'Del grupo',
    CUSTOMER: 'De clientes',
  },
  en: {
    INTERNAL: 'Suite',
    GROUP: 'Group',
    CUSTOMER: 'Customers',
  },
});

/** «Producción, Calidad (inactiva)»: lo que se ve de una lista de entradas en la tabla. */
export function entriesText(entries: readonly ExternalSystemEntry[], empty: string, inactive: (name: string) => string): string {
  if (entries.length === 0) return empty;
  return entries.map((entry) => (entry.isActive ? entry.name : inactive(entry.name))).join(', ');
}

/** Textos de los diálogos de P-MDM-05. */
export const EXTERNAL_SYSTEM_DIALOG_TEXTS = localized({
  es: {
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
      'Márcalo si en este sistema viven claves de los socios de negocio o los servicios. Sin referencias no hacen falta tipos de objeto; el sistema solo se usa en las unidades de negocio.',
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
    appliesToHelp: 'Marca a qué se puede vincular este tipo: un socio de negocio, una sede o un servicio.',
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
    checkField: 'Revisa este campo.',
  },
  en: {
    createTitle: 'New system',
    editTitle: (name: string) => `Edit system ${name}`,
    create: 'Create',
    save: 'Save',
    code: 'Code',
    codeHelp: 'Uppercase letters, numbers and underscore, for example ERP or WMS_CALLAO. It cannot be changed later.',
    codePreview: (code: string) => `It will be saved as ${code}. It cannot be changed later.`,
    codeFixed: (code: string) => `Code: ${code}. It cannot be changed.`,
    origin: 'Origin',
    originInternal: 'Suite: a system with a suite acronym (SIL, WMS, TMS…)',
    originGroup: 'Group: a third-party system the group operates, such as the corporate ERP',
    originCustomer: 'Customers: a system belonging to a customer or another third party outside the group',
    originHelp: 'Only suite and group systems can be used in business units. «Suite» cannot be changed later.',
    originEditHelp: 'Correct whether it belongs to the group or to customers. Only group systems can be used in business units.',
    originFixed: (origin: string) => `Origin: ${origin}. It cannot be changed.`,
    toCustomerNotice:
      'When switching to «Customers», business units that already use it keep it with a warning, but it cannot be added to others.',
    acceptsReferences: 'Accepts external references',
    acceptsReferencesHelp:
      'Check it if this system holds keys for business partners or services. Without references no object types are needed; the system is only used in business units.',
    name: 'Name',
    description: 'Description (optional)',
    created: (code: string) => `System ${code} created.`,
    saved: 'Changes saved.',
    conflict: 'Someone else changed this system while you were editing. Your changes are still here.',
    instancesLegend: 'Instances',
    instancesHelp:
      'The environment or installation of the system (production, QA…). If you declare any, every reference to this system must choose one. If you declare none, references carry no instance.',
    objectTypesLegend: 'Object types',
    objectTypesHelp:
      'Which kinds of object the system stores (company, site, sales service…) and what each applies to. Every reference must choose one that matches what it links. An active system needs at least one active type.',
    addInstance: 'Add instance',
    addObjectType: 'Add object type',
    removeNew: 'Remove',
    noEntries: 'There are none yet.',
    fixedEntriesNote: 'Existing items are not removed: they are deactivated.',
    instanceCode: (position: number) => `Instance ${position} code`,
    instanceName: (position: number) => `Instance ${position} name`,
    instanceActive: (position: number) => `Instance ${position} active`,
    instanceFixed: (code: string) => `Instance ${code}`,
    instanceRemove: (position: number) => `Remove instance ${position}`,
    objectTypeCode: (position: number) => `Object type ${position} code`,
    objectTypeName: (position: number) => `Object type ${position} name`,
    objectTypeActive: (position: number) => `Object type ${position} active`,
    objectTypeFixed: (code: string) => `Object type ${code}`,
    objectTypeRemove: (position: number) => `Remove object type ${position}`,
    appliesToLegend: (position: number) => `Applies to (object type ${position})`,
    appliesToHelp: 'Check what this type can be linked to: a business partner, a site or a service.',
    deactivateTitle: (name: string) => `Deactivate system ${name}?`,
    deactivateBody:
      'New references can no longer be linked to this system. References that already use it are kept. You can reactivate it.',
    deactivateConfirm: 'Deactivate',
    deactivated: (name: string) => `System ${name} deactivated.`,
    activateTitle: (name: string) => `Reactivate system ${name}?`,
    activateBody: 'New references can be linked to this system.',
    activateConfirm: 'Reactivate',
    activated: (name: string) => `System ${name} reactivated.`,
    toggleConflict: 'Someone else changed this system while you were viewing it.',
    checkField: 'Check this field.',
  },
});

type Messages = Partial<Record<ExternalSystemIssue['kind'], string>>;

/**
 * Mensajes por alcance y campo: `system.*` son los del formulario (`code`, `name`, `description`, `objectTypes`) y `entry.*`
 * los de una fila de instancia o de tipo de objeto (`instances.0.code`, `objectTypes.1.appliesTo`…).
 */
const MESSAGES = localized<Readonly<Record<string, Messages>>>({
  es: {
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
    'entry.appliesTo': { applies_required: 'Marca al menos un objeto: socio de negocio, rol, sede o servicio.' },
  },
  en: {
    'system.code': {
      required: 'Enter a code.',
      code_format: 'The code starts with a letter and has only letters, numbers and underscore, 2 to 50 characters. For example, ERP.',
      taken: 'A system with this code already exists, even if deactivated. Use another code.',
    },
    'system.name': { required: 'Enter the name.', too_long: 'The name allows up to 200 characters.' },
    'system.description': { too_long: 'The description allows up to 500 characters.' },
    'system.objectTypes': {
      type_required: 'An active system that accepts references needs at least one active object type. Add one, uncheck «Accepts external references» or deactivate the system.',
    },
    'system.origin': { internal_code_unknown: 'Only a system with a suite acronym (DT, CNS, TMS, WMS, MDM, CMS, YMS, SIL, UMS or XMS) is «Suite». Choose «Group» or «Customers».' },
    'entry.code': {
      required: 'Enter the code.',
      code_format: 'The code has only letters, numbers, hyphen and underscore, up to 50 characters. For example, PROD.',
      duplicate: 'This code is already in the list. Use another.',
    },
    'entry.name': { required: 'Enter the name.', too_long: 'The name allows up to 200 characters.' },
    'entry.appliesTo': { applies_required: 'Check at least one object: business partner, role, site or service.' },
  },
});

/** Etiqueta de cada objeto de MDM en «Se aplica a». */
export const APPLIES_TO_LABELS = localized({
  es: {
    PARTY: 'Socio de negocio',
    PARTY_ROLE: 'Rol del socio de negocio',
    ESTABLISHMENT: 'Sede',
    SERVICE: 'Servicio',
  },
  en: {
    PARTY: 'Business partner',
    PARTY_ROLE: 'Business partner role',
    ESTABLISHMENT: 'Site',
    SERVICE: 'Service',
  },
});

/** Mensaje de un error de campo (`code`, `name`, `description`, `instances.0.code`…): dice qué falta y cómo corregirlo. */
export function externalSystemFieldMessage(key: string, issue: ExternalSystemIssue): string {
  const parts = key.split('.');
  const scope = parts.length === 1 ? 'system' : 'entry';
  return MESSAGES[`${scope}.${parts.at(-1) ?? ''}`]?.[issue.kind] ?? EXTERNAL_SYSTEM_DIALOG_TEXTS.checkField;
}
