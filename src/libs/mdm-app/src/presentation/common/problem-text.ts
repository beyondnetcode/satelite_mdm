import { MdmNetworkError, problemFrom, type MdmErrorCode, type PartyStatus } from '@mdm/contracts';
import { formatCivilDate, getLocale, localized } from '@suite/ui';
import { GatewayThrottledError } from '../../application/gateway-errors.ts';
import { EN_ENTRIES, EN_NETWORK, EN_UNEXPECTED, EN_VALIDATION_DETAIL, enThrottledText, englishRoleList } from './problem-text-en.ts';

/**
 * Microcopy de los errores del contrato (UX-MDM-001 §6.1). El `code` y el `instance` no se muestran: se registran.
 * Los datos entre llaves salen de lo cargado en la interfaz, nunca del `detail` del servidor. Propuesta sin validar
 * con usuarios (SU-MDM-15).
 */

/** Lo que algunos mensajes necesitan de lo cargado. */
export interface ProblemContext {
  readonly partyStatus?: PartyStatus;
  /** Nombre del país del identificador («Perú»). */
  readonly countryName?: string;
  /** Esquema del identificador y la pista de su formato. */
  readonly scheme?: { readonly name: string; readonly hint: string };
  /** «PE-RUC 20100412447»: el primario vigente. */
  readonly currentPrimary?: string;
  /** Rol cargado con el que choca el que se asigna (`party.role.overlap`, SU-MDM-16). */
  readonly overlappingRole?: { readonly name: string; readonly validFrom: string; readonly validTo: string | null };
  /** Principal activo cargado (`establishment.principal_exists`). */
  readonly principal?: { readonly code: string; readonly name: string };
  /** Estado del establecimiento tras recargar (`establishment.already_*`). */
  readonly establishmentActive?: boolean;
  /** Qué no se encontró (`common.not_found`): por defecto, «la organización». */
  readonly notFoundSubject?: 'el socio de negocio' | 'el establecimiento' | 'el rol' | 'la relación' | 'la clasificación' | 'la referencia' | 'el tipo de rol' | 'el contacto' | 'el tipo de contacto' | 'el lugar de llenado' | 'la zona de llenado' | 'el sistema externo' | 'el tipo de documento' | 'el servicio' | 'el tipo de operación' | 'el régimen' | 'el tipo de contenedor' | 'el tamaño de contenedor' | 'la tecnología de contenedor' | 'el tipo de producto' | 'el tipo de embarque' | 'la categoría IMO' | 'el IMO' | 'el lugar' | 'el país' | 'el puerto' | 'la importación' | 'la sucesión' | 'la zona postal' | 'el esquema' | 'la fuente' | 'la categoría' | 'la unidad de medida' | 'el tipo de relación' | 'el tipo de afectación' | 'el código de detracción' | 'el inquilino' | 'la sede' | 'la unidad de negocio' | 'la asociación' | 'la nave' | 'el producto' | 'el sitio';
  /** Nombre del principal cargado del tipo (`party_contact.primary_exists`). */
  readonly contactPrimary?: string;
  /** Nombre del tipo de relación del borrador (`party_relationship.overlap`). */
  readonly relationshipKindName?: string;
  /**
   * Organización y roles de un 422 de roles de una relación (0.8.0, G-790): sus nombres salen de lo cargado (la ficha,
   * el buscador y el catálogo C-02), nunca de los códigos del Problem Details.
   */
  readonly relationshipRoles?: RelationshipRolesContext | undefined;
  /** Clave y sistema del borrador (`external_reference.key_duplicate`). */
  readonly externalKey?: { readonly key: string; readonly system: string };
  /** Objeto que se quería vincular (`external_reference.target_not_active`). */
  readonly referenceTarget?: 'PARTY' | 'ESTABLISHMENT';
}

/** Qué roles exigía el tipo y, si se conoce, cuál tiene la organización y por qué no vale en la fecha de inicio. */
export interface RelationshipRolesContext {
  readonly partyName: string;
  /** Nombres de los roles de los que debía tener alguno. */
  readonly roleNames: readonly string[];
  readonly held?: { readonly name: string; readonly lapse: 'suspended' | 'terminated' | 'expired' | 'future' };
}

/** «A», «A o B», «A, B o C» (en inglés, «A or B»). */
export function roleListText(names: readonly string[]): string {
  if (getLocale() === 'en') return englishRoleList(names);
  const [last, ...rest] = names.toReversed();
  if (last === undefined) return '';
  return rest.length === 0 ? last : `${rest.toReversed().join(', ')} o ${last}`;
}

const LAPSE_TEXT = { suspended: 'está suspendido', terminated: 'está terminado', expired: 'está vencido', future: 'aún no empieza' } as const;

function roleRequiredMessage({ relationshipRoles: roles }: ProblemContext): string {
  if (roles === undefined || roles.roleNames.length === 0) return 'Uno de los dos socios de negocio no tiene el rol que esta relación exige.';
  return roles.roleNames.length === 1
    ? `“${roles.partyName}” no tiene el rol ${roleListText(roles.roleNames)}, que esta relación exige.`
    : `“${roles.partyName}” no tiene ninguno de los roles ${roleListText(roles.roleNames)}, que esta relación exige.`;
}

function roleRequiredHint({ relationshipRoles: roles }: ProblemContext): string {
  return roles !== undefined && roles.roleNames.length > 1
    ? 'Asígnale uno de ellos en su ficha, pestaña Roles, o elige otro socio de negocio.'
    : 'Asígnaselo primero en su ficha, pestaña Roles, o elige otro socio de negocio.';
}

function roleNotCurrentMessage({ relationshipRoles: roles }: ProblemContext): string {
  if (roles === undefined) return 'Uno de los dos socios de negocio tiene el rol que esta relación exige, pero no está vigente en la fecha de inicio.';
  if (roles.held === undefined) return `“${roles.partyName}” tiene un rol que esta relación exige, pero no está vigente en la fecha de inicio de la relación.`;
  return `“${roles.partyName}” tiene el rol ${roles.held.name}, pero no está vigente en la fecha de inicio de la relación (${LAPSE_TEXT[roles.held.lapse]}).`;
}

function roleNotCurrentHint({ relationshipRoles: roles }: ProblemContext): string {
  switch (roles?.held?.lapse) {
    case 'suspended':
      return 'Reactívalo en su ficha, pestaña Roles, o cambia la fecha “Desde”.';
    case 'terminated':
      return 'Asígnaselo de nuevo en su ficha, pestaña Roles, o cambia la fecha “Desde”.';
    case 'expired':
    case 'future':
      return 'Cambia la fecha “Desde” o ajusta la vigencia del rol en su ficha, pestaña Roles.';
    default:
      return 'Revisa el rol en su ficha, pestaña Roles, o cambia la fecha “Desde”.';
  }
}

export interface ProblemText {
  readonly message: string;
  /** Acción sugerida en texto (no un botón). */
  readonly hint: string | null;
  /** La acción sugerida es «Recargar». */
  readonly reload: boolean;
}

export type ProblemEntry = Readonly<{
  message: string | ((context: ProblemContext) => string);
  hint?: string | ((context: ProblemContext) => string);
  reload?: boolean;
}>;
type Entry = ProblemEntry;

const PROGRAM_ERROR: Entry = {
  message: 'Algo falló al enviar los datos. No se guardó nada.',
  hint: 'Si se repite, avisa a soporte con la hora.',
  reload: true,
};
const STATUS_WORD: Readonly<Record<PartyStatus, string>> = {
  Active: 'activo',
  Suspended: 'suspendido',
  Archived: 'archivado',
  Merged: 'fusionado',
};

/** `party.role.already_*` y `party.role.terminated` (UX-MDM-001 §6.1). */
const ROLE_CHANGED: Entry = {
  message: 'Este rol cambió de estado mientras lo veías.',
  reload: true,
};

function alreadyIn(status: PartyStatus): Entry {
  return {
    message: (context) => `El socio de negocio ya estaba ${STATUS_WORD[context.partyStatus ?? status]}. Otra persona lo cambió hace poco.`,
    reload: true,
  };
}

const ES_ENTRIES = {
  'party.person_not_supported': {
    message: 'Por ahora solo se pueden registrar organizaciones.',
  },
  'party.code_not_unique': {
    message: 'Ya existe un socio de negocio con este código, aunque esté archivado.',
    hint: 'Usa otro código.',
  },
  'party.archived': {
    message: 'Este socio de negocio está archivado y ya no se puede modificar.',
    reload: true,
  },
  'party.merged': {
    message: 'Este socio de negocio se fusionó con otro y ya no se puede modificar.',
    reload: true,
  },
  'party.already_active': alreadyIn('Active'),
  'party.already_suspended': alreadyIn('Suspended'),
  'party.not_active': {
    message: 'El socio de negocio está suspendido: no se pueden asignar ni reactivar roles, ni abrir ni reactivar establecimientos.',
    hint: 'Actívala primero, si tienes permiso.',
  },
  'party.identifier.scheme_unknown': {
    message: (context) => (context.countryName === undefined ? 'Este esquema no existe o está desactivado.' : `Este esquema no existe, está desactivado o no es de ${context.countryName}.`),
    hint: 'Elige un esquema de la lista.',
  },
  'party.identifier.scheme_not_allowed': {
    message: 'Este esquema no se admite para organizaciones.',
    hint: 'Elige otro esquema, por ejemplo RUC.',
  },
  'party.identifier.invalid_format': {
    message: (context) =>
      context.scheme === undefined
        ? 'El valor no tiene el formato del esquema.'
        : `El valor no tiene el formato de ${context.scheme.name}. ${context.scheme.hint}`,
    hint: 'Corrige el valor.',
  },
  'party.identifier.check_digit_invalid': {
    message: 'El RUC no es válido: revisa el último dígito.',
    hint: 'Corrige el valor.',
  },
  'party.identifier.duplicate': {
    message: 'Este identificador ya pertenece a otro socio de negocio.',
  },
  'party.identifier.primary_exists': {
    message: (context) =>
      context.currentPrimary === undefined
        ? 'Ya hay un identificador primario vigente.'
        : `Ya hay un identificador primario vigente (${context.currentPrimary}).`,
    hint: 'Marca «Reemplaza al primario actual» o desmarca «Es primario».',
  },
  'party.identifier.primary_required': {
    message: 'No puedes vencer el identificador primario sin otro que lo reemplace.',
    hint: 'Agrega antes un primario nuevo con «Reemplaza al primario actual».',
  },
  'party.identifier.fiscal_required': {
    message: 'Es el último identificador fiscal vigente y el socio de negocio es empresa del grupo.',
    hint: 'Agrega otro identificador fiscal antes de vencer este.',
  },
  'party.identifier.already_expired': {
    message: 'Este identificador ya estaba vencido.',
    reload: true,
  },
  'party.role.type_unknown': {
    message: 'Este tipo de rol ya no está disponible.',
    hint: 'Elige otro tipo.',
  },
  'party.role.type_not_allowed': {
    message: 'Este rol no se admite para organizaciones.',
    hint: 'Elige otro tipo.',
  },
  'party.role.fiscal_identifier_required': {
    message: 'Para ser empresa del grupo, el socio de negocio necesita un identificador fiscal vigente.',
    hint: 'Agrega un identificador fiscal y vuelve a asignar el rol.',
  },
  // Con el rol cargado con el que choca; si la ficha no lo tiene, la forma genérica (SU-MDM-16) y «Recargar».
  'party.role.overlap': {
    message: ({ overlappingRole: role }) =>
      role === undefined
        ? 'Ya tiene ese rol en fechas que se cruzan.'
        : `Ya tiene el rol ${role.name} entre ${formatCivilDate(role.validFrom)} y ${role.validTo === null ? 'sin fecha de fin' : formatCivilDate(role.validTo)}, y las fechas se cruzan.`,
    hint: 'Cambia las fechas o termina el otro rol.',
    reload: true,
  },
  'party.role.company_invalid': {
    message: 'La empresa elegida ya no es una empresa del grupo vigente.',
    hint: 'Elige otra empresa o deja el rol para todas.',
    reload: true,
  },
  'party.role.company_not_allowed': {
    message: 'El rol «Empresa del grupo» vale para todas: no se asigna por empresa.',
    hint: 'Quita la empresa.',
  },
  'party.classification.overlap': {
    message: 'Ya tiene una clasificación de ese tipo en esas fechas.',
    hint: 'Recarga para ver la que tiene y cambia la fecha.',
    reload: true,
  },
  'party.classification.already_ended': {
    message: 'Esta clasificación ya había terminado. Otra persona la cambió hace poco.',
    reload: true,
  },
  'party.classification.scheme_unknown': {
    message: 'Este tipo de clasificación ya no está disponible.',
    hint: 'Elige otro.',
  },
  'party.classification.value_unknown': {
    message: 'Este valor ya no está disponible.',
    hint: 'Elige otro.',
  },
  'establishment.purpose_default_exists': {
    message: 'Otro establecimiento activo ya es el de omisión para ese uso. Solo puede haber uno por uso.',
    hint: 'Quita la marca «Por omisión» aquí o en el otro.',
    reload: true,
  },
  'party.role.already_active': ROLE_CHANGED,
  'party.role.already_suspended': ROLE_CHANGED,
  'party.role.terminated': ROLE_CHANGED,
  'establishment.location_not_found': { message: 'Ese sitio ya no está registrado.', hint: 'Elige otro.' },
  'establishment.location_not_usable': { message: 'Ese sitio está inactivo o fuera de vigencia: no se puede elegir.', hint: 'Elige otro o reactívalo en «Sitios».' },
  'establishment.location_without_address': { message: 'Ese sitio no tiene dirección, y un establecimiento la necesita.', hint: 'Complétala en «Sitios» o elige otro.' },
  'tenant_company.party_not_found': { message: 'El socio elegido como empresa del tenant ya no existe.', hint: 'Elige otro socio.', reload: true },
  'tenant_company.party_not_eligible': { message: 'Ese socio no puede ser la empresa del tenant: debe estar activo y tener vigente el rol «Empresa del grupo».', hint: 'Asígnale el rol o elige otro socio.', reload: true },
  'establishment.location_required': { message: 'Este establecimiento usa un sitio registrado: no puede volver a tener una dirección propia.', hint: 'Elige otro sitio.', reload: true },
  'filling_site.location_not_found': { message: 'Ese sitio ya no está registrado.', hint: 'Elige otro.' },
  'filling_site.location_not_usable': { message: 'Ese sitio está inactivo o fuera de vigencia: no se puede elegir.', hint: 'Elige otro o reactívalo en «Sitios».' },
  'location.code_not_unique': { message: 'Ya hay un sitio con este código, aunque esté inactivo.', hint: 'Usa otro código.' },
  'location.already_active': { message: 'El sitio ya estaba activo. Otra persona lo cambió hace poco.', reload: true },
  'location.already_inactive': { message: 'El sitio ya estaba inactivo. Otra persona lo cambió hace poco.', reload: true },
  'location.type_unknown': { message: 'Este tipo de sitio ya no está disponible.', hint: 'Elige otro.' },
  'location.country_immutable': { message: 'El país de un sitio no se cambia: en otro país es otro sitio.', hint: 'Registra uno nuevo.' },
  'location.address_cannot_be_removed': { message: 'La dirección de un sitio se corrige, pero no se quita.', hint: 'Escribe la dirección correcta.' },
  'location.point_source_not_storable': { message: 'Ese punto viene de una fuente que no permite guardarlo.', hint: 'Vuelve a proponerlo o escríbelo a mano.' },
  'geocoding.not_configured': { message: 'Todavía no se puede proponer el punto: falta configurar el servicio.', hint: 'Escríbelo a mano.' },
  'geocoding.unavailable': { message: 'El servicio que propone el punto no responde.', hint: 'Inténtalo más tarde o escríbelo a mano.' },
  'location.parent_not_found': { message: 'El sitio que lo contiene ya no está registrado.', hint: 'Elige otro.' },
  'location.parent_cycle': { message: 'Un sitio no puede estar dentro de sí mismo ni de uno que ya contiene.', hint: 'Elige otro.' },
  'location.identifier.duplicate': { message: 'Ese identificador ya es de este sitio o de otro en esas fechas.', hint: 'Revisa el valor o termina antes el otro.' },
  'location.identifier.already_ended': { message: 'Este identificador ya había terminado. Otra persona lo cambió hace poco.', reload: true },
  'establishment.kind_unknown': {
    message: 'Este tipo de establecimiento ya no está disponible.',
    hint: 'Elige otro tipo.',
  },
  'establishment.kind_not_supported': {
    message: 'Los almacenes aún no se pueden registrar aquí.',
    hint: 'Elige sede, sucursal o planta.',
  },
  'establishment.code_not_unique': {
    message: 'Ya hay un establecimiento con este código en el socio de negocio, aunque esté cerrado.',
    hint: 'Usa otro código.',
  },
  'establishment.principal_exists': {
    // Sin el principal en la ficha cargada, forma genérica (propuesta; UX-MDM-001 §6.1 solo da la forma con datos).
    message: ({ principal }) =>
      principal === undefined
        ? 'Ya hay otro establecimiento principal activo. Solo puede haber uno activo.'
        : `El principal actual es ${principal.code} · ${principal.name}. Solo puede haber uno activo.`,
    hint: 'Desmarca «Principal» o quita la marca al actual primero.',
    reload: true,
  },
  'establishment.already_active': {
    message: ({ establishmentActive }) => `El establecimiento ya estaba ${establishmentActive === false ? 'inactivo' : 'activo'}.`,
    reload: true,
  },
  'establishment.already_inactive': {
    message: ({ establishmentActive }) => `El establecimiento ya estaba ${establishmentActive === true ? 'activo' : 'inactivo'}.`,
    reload: true,
  },
  'establishment.closed': {
    message: 'Este establecimiento está cerrado y ya no se puede modificar.',
    reload: true,
  },
  'establishment.place_link_report_changed': {
    message: 'Cambió el número de sedes que se pueden enlazar desde que se revisó el informe. No se enlazó ninguna.',
    hint: 'Vuelve a generar el informe, revísalo y confirma el nuevo número.',
  },
  'party_relationship.self_reference': {
    message: 'Un socio de negocio no puede relacionarse consigo mismo.',
    hint: 'Elige otro socio de negocio.',
  },
  'party_relationship.cycle': {
    message: 'Esta relación cerraría un ciclo: un socio de negocio no puede quedar por encima de sí mismo.',
    hint: 'Elige otro socio de negocio o revisa las relaciones existentes.',
  },
  'party_relationship.kind_unknown': {
    message: 'Este tipo de relación ya no está disponible.',
    hint: 'Elige otro tipo.',
  },
  'party_relationship.party_not_found': {
    message: 'No encontramos el otro socio de negocio.',
    hint: 'Búscala de nuevo.',
  },
  'party_relationship.party_not_active': {
    message: 'Uno de los dos socios de negocio está archivado o fusionado.',
    hint: 'Elige un socio de negocio activo o suspendido.',
  },
  // El tipo sale del borrador: el Problem Details no identifica la relación con la que choca (SU-MDM-16, G-567).
  'party_relationship.overlap': {
    message: ({ relationshipKindName: name }) =>
      name === undefined ? 'Ya existe una relación de ese tipo entre estos socios de negocio en esas fechas.' : `Ya existe una relación ${name} entre estos socios de negocio en esas fechas.`,
    hint: 'Cambia las fechas o termina la relación existente.',
  },
  // 0.8.0 (G-790): el tipo de relación exige un rol vigente en cada extremo. Los nombres salen de lo cargado.
  'party_relationship.role_required': {
    message: roleRequiredMessage,
    hint: roleRequiredHint,
  },
  'party_relationship.role_not_current': {
    message: roleNotCurrentMessage,
    hint: roleNotCurrentHint,
  },
  'party_relationship.already_ended': {
    message: 'Esta relación ya estaba terminada.',
    reload: true,
  },
  'external_reference.target_not_found': {
    message: 'No encontramos el objeto que quieres vincular.',
    reload: true,
  },
  'external_reference.target_not_active': {
    message: ({ referenceTarget }) =>
      referenceTarget === 'ESTABLISHMENT' ? 'No se puede vincular: el establecimiento está cerrado.' : 'No se puede vincular: el socio de negocio está archivado.',
    reload: true,
  },
  'external_reference.key_duplicate': {
    message: ({ externalKey }) =>
      externalKey === undefined
        ? 'La clave ya está vinculada a otro objeto, aunque esté desvinculada.'
        : `La clave ${externalKey.key} de ${externalKey.system} ya está vinculada a otro objeto, aunque esté desvinculada.`,
  },
  'external_reference.already_unlinked': {
    message: 'Esta referencia ya estaba desvinculada.',
    reload: true,
  },
  'geo.code.duplicate': {
    message: 'Ya existe un país o lugar con ese código, aunque esté vencido.',
    hint: 'Revisa el código o elige otro.',
  },
  'geo.code.invalid_format': {
    message: 'El código no cumple el formato de su sistema de códigos.',
    hint: 'Corrige el código según el formato indicado junto al campo.',
  },
  'geo.place.parent_not_found': {
    message: 'No encontramos el lugar superior seleccionado.',
    hint: 'Vuelve a elegirlo de la lista.',
    reload: true,
  },
  'geo.place.parent_level_invalid': {
    message: 'El nivel de este lugar no corresponde a la escalera territorial.',
    hint: 'Elige un lugar superior con un nivel siguiente disponible.',
    reload: true,
  },
  'geo.place.historical': {
    message: 'Un lugar histórico no puede tener nuevos lugares dependientes.',
    reload: true,
  },
  'geo.place.parent_inactive': {
    message: 'El lugar superior está desactivado y no admite nuevos lugares.',
    reload: true,
  },
  'geo.country.schema_not_declared': {
    message: 'Este país aún no tiene escalera territorial.',
    hint: 'Declárala desde la ficha del país antes de registrar sus divisiones.',
  },
  'geo.scheme.unknown': {
    message: 'El esquema canónico ya no está disponible.',
    hint: 'Vuelve a cargar la escalera territorial.',
    reload: true,
  },
  'geo.scheme.country_unknown': {
    message: 'El país del esquema no está registrado.',
    hint: 'Registra antes el país o deja el esquema como global.',
  },
  'geo.scheme.system_managed': {
    message: 'Este sistema de códigos lo administra MDM y no se puede editar, desactivar ni activar.',
    hint: 'Si necesitas otro, registra un sistema de códigos nuevo.',
  },
  'geo.scheme.not_applicable': {
    message: 'El esquema no aplica al país o al tipo de lugar.',
    hint: 'Revisa la escalera territorial.',
    reload: true,
  },
  'geo.source.unknown': {
    message: 'La fuente seleccionada ya no está disponible.',
    hint: 'Elige una fuente de la lista actualizada.',
    reload: true,
  },
  'geo.place.type_not_supported': {
    message: 'Este tipo de lugar no admite este cambio.',
  },
  // Catálogo de tipos de rol (C-05 a C-08, D-046).
  'party_role_type.code_duplicate': {
    message: 'Ya existe un tipo de rol con este código, aunque esté desactivado.',
    hint: 'Usa otro código.',
  },
  'party_role_type.code_invalid': {
    message: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres.',
    hint: 'Corrige el código.',
  },
  // Contactos de la organización (P-27 a P-29, 0.20.0, ADR-0294).
  'party_contact.party_type_not_allowed': {
    message: 'Solo las organizaciones tienen contactos.',
  },
  'party_contact.type_unknown': {
    message: 'Este tipo de contacto ya no figura en el catálogo.',
    hint: 'Elige otro tipo de la lista actualizada.',
    reload: true,
  },
  'party_contact.type_inactive': {
    message: 'Este tipo de contacto está desactivado: ya no se usa en contactos nuevos ni al cambiar el tipo.',
    hint: 'Elige otro tipo o pide que lo reactiven en «Tipos de contacto».',
    reload: true,
  },
  'party_contact.establishment_not_found': {
    message: 'El establecimiento elegido no es de este socio de negocio o ya no existe.',
    hint: 'Elige otro establecimiento o deja el contacto para todo el socio de negocio.',
    reload: true,
  },
  'party_contact.establishment_closed': {
    message: 'El establecimiento elegido está cerrado.',
    hint: 'Elige otro establecimiento o deja el contacto para todo el socio de negocio.',
  },
  'party_contact.primary_exists': {
    message: ({ contactPrimary }) =>
      contactPrimary === undefined ? 'Ya hay un contacto principal de este tipo. Otra persona lo marcó hace poco.' : `Ya hay un contacto principal de este tipo: ${contactPrimary}.`,
    hint: 'Marca «Reemplaza al principal actual» o desmarca «Principal».',
    reload: true,
  },
  'party_contact.inactive': {
    message: 'Este contacto ya está desactivado y no se puede cambiar. Otra persona lo desactivó hace poco.',
    reload: true,
  },
  'party_contact.already_inactive': {
    message: 'Este contacto ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  // Lugares y zonas de llenado del establecimiento (F-03 a F-11, PROP-MDM-005 §4.5).
  'filling_site.code_not_unique': {
    message: 'Ya hay un lugar de llenado con este código en el socio de negocio, aunque esté cerrado.',
    hint: 'Usa otro código.',
  },
  'filling_site.establishment_closed': {
    message: 'El establecimiento está cerrado: no admite lugares de llenado nuevos ni reactivados.',
    reload: true,
  },
  'filling_site.already_active': {
    message: 'Este lugar de llenado ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'filling_site.already_inactive': {
    message: 'Este lugar de llenado ya estaba inactivo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'filling_site.closed': {
    message: 'Este lugar de llenado está cerrado y ya no se puede modificar, ni sus zonas.',
    reload: true,
  },
  'filling_site.kind_not_supported': {
    message: 'Este tipo de lugar ya no está disponible.',
    hint: 'Elige otro tipo de la lista actualizada.',
    reload: true,
  },
  'filling_zone.code_not_unique': {
    message: 'Ya hay una zona con este código en el lugar, aunque esté inactiva.',
    hint: 'Usa otro código.',
  },
  'filling_zone.already_active': {
    message: 'Esta zona ya estaba activa. Otra persona la cambió hace poco.',
    reload: true,
  },
  'filling_zone.already_inactive': {
    message: 'Esta zona ya estaba inactiva. Otra persona la cambió hace poco.',
    reload: true,
  },
  'filling_zone.capacity_exceeds_site': {
    message: 'La capacidad de una zona no puede superar la de su lugar.',
    hint: 'Baja la capacidad de la zona o sube la del lugar.',
  },
  // Catálogo de tipos de contacto (C-20 a C-23, 0.20.0).
  'contact_type.code_duplicate': {
    message: 'Ya existe un tipo de contacto con este código, aunque esté desactivado.',
    hint: 'Usa otro código.',
  },
  'contact_type.code_invalid': {
    message: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres.',
    hint: 'Corrige el código.',
  },
  'contact_type.already_active': {
    message: 'Este tipo de contacto ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'contact_type.already_inactive': {
    message: 'Este tipo de contacto ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  // Catálogo de sistemas externos (C-09 a C-13, 0.6.0, G-564) y su uso en X-02 y S-23.
  'external_reference.system_unknown': {
    message: 'Este sistema no figura en el catálogo de sistemas externos.',
    hint: 'Elige un sistema de la lista.',
    reload: true,
  },
  'external_reference.system_inactive': {
    message: 'Este sistema está desactivado y no admite referencias nuevas.',
    hint: 'Elige otro sistema o pide que lo reactiven.',
    reload: true,
  },
  'external_reference.instance_required': {
    message: 'Este sistema tiene instancias: elige una.',
    hint: 'Elige la instancia de la lista.',
  },
  'external_reference.instance_unknown': {
    message: 'Esta instancia no figura en el sistema elegido.',
    hint: 'Elige una instancia de la lista.',
    reload: true,
  },
  'external_reference.instance_inactive': {
    message: 'Esta instancia está desactivada y no admite referencias nuevas.',
    hint: 'Elige otra instancia.',
    reload: true,
  },
  'external_reference.object_type_unknown': {
    message: 'Este tipo de objeto no figura en el sistema elegido.',
    hint: 'Elige un tipo de objeto de la lista.',
    reload: true,
  },
  'external_reference.object_type_inactive': {
    message: 'Este tipo de objeto está desactivado y no admite referencias nuevas.',
    hint: 'Elige otro tipo de objeto.',
    reload: true,
  },
  'external_reference.object_type_not_applicable': {
    message: 'Este tipo de objeto no se usa para lo que estás vinculando: el catálogo lo reserva para otro tipo de objeto de MDM (socio de negocio, sede o servicio).',
    hint: 'Elige un tipo de objeto de la lista, que ya muestra solo los que corresponden.',
    reload: true,
  },
  // PROP-MDM-001 O-3 (aprobada por PROP-MDM-006 DA-18): un sistema que solo usan las unidades de negocio.
  'external_reference.system_not_referenceable': {
    message: 'Este sistema no admite referencias externas: no guarda claves de los socios de negocio ni de los servicios.',
    hint: 'Elige otro sistema de la lista.',
    reload: true,
  },
  'external_system.internal_code_unknown': {
    message: 'Solo un sistema con sigla de la suite (DT, CNS, TMS, WMS, MDM, CMS, YMS, SIL, UMS o XMS) es «De la suite».',
    hint: 'Elige «Del grupo» o «De clientes», o usa la sigla de la suite.',
  },
  'external_system.code_duplicate': {
    message: 'Ya existe un sistema con este código, aunque esté desactivado.',
    hint: 'Usa otro código.',
  },
  'external_system.code_invalid': {
    message: 'El código del sistema empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres.',
    hint: 'Corrige el código.',
  },
  'external_system.instance_code_invalid': {
    message: 'El código de una instancia lleva solo letras, números, guion y guion bajo, hasta 50 caracteres.',
    hint: 'Corrige el código de la instancia.',
  },
  'external_system.object_type_code_invalid': {
    message: 'El código de un tipo de objeto lleva solo letras, números, guion y guion bajo, hasta 50 caracteres.',
    hint: 'Corrige el código del tipo de objeto.',
  },
  'external_system.instance_duplicate': {
    message: 'Hay dos instancias con el mismo código.',
    hint: 'Cada instancia lleva un código distinto.',
  },
  'external_system.object_type_duplicate': {
    message: 'Hay dos tipos de objeto con el mismo código.',
    hint: 'Cada tipo de objeto lleva un código distinto.',
  },
  'external_system.entry_removed': {
    message: 'No se puede quitar una instancia ni un tipo de objeto que ya existen: las referencias antiguas dependen de ellos.',
    hint: 'Desactívalos en lugar de quitarlos.',
    reload: true,
  },
  'external_system.object_type_required': {
    message: 'Un sistema activo que admite referencias necesita al menos un tipo de objeto activo; sin él no se podría vincular nada.',
    // G-1799: la pantalla ya no edita tipos de objeto ni «Admite referencias externas».
    hint: 'Esta pantalla ya no edita los tipos de objeto. Pide al equipo de MDM que revise este sistema o desactívalo.',
  },
  'external_system.applies_to_invalid': {
    message: 'Un tipo de objeto declara a qué se aplica con un valor que MDM no conoce.',
    hint: 'Marca solo socio de negocio, sede o servicio.',
  },
  'external_system.already_active': {
    message: 'Este sistema ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  // Unidades de negocio (PROP-MDM-006 §5.5 y §9.2): catálogo C-28 a C-31 y asignaciones BU-03 a BU-05.
  'business_unit.code_duplicate': {
    message: 'Ya existe una unidad de negocio con este código, aunque esté desactivada.',
    hint: 'Usa otro código.',
  },
  'business_unit.code_invalid': {
    message: 'El código empieza por una letra y lleva solo letras, números y guion bajo, de 2 a 50 caracteres.',
    hint: 'Corrige el código.',
  },
  'business_unit.already_active': {
    message: 'Esta unidad de negocio ya estaba activa. Otra persona la cambió hace poco.',
    reload: true,
  },
  'business_unit.already_inactive': {
    message: 'Esta unidad de negocio ya estaba desactivada. Otra persona la cambió hace poco.',
    reload: true,
  },
  'party_business_unit.business_unit_unknown': {
    message: 'Esta unidad de negocio no figura en el catálogo.',
    hint: 'Elige una unidad de la lista.',
    reload: true,
  },
  'party_business_unit.business_unit_inactive': {
    message: 'Esta unidad de negocio está desactivada y no se asigna a más empresas.',
    hint: 'Elige otra unidad o pide que la reactiven en «Unidades de negocio».',
    reload: true,
  },
  'party_business_unit.system_unknown': {
    message: 'Uno de los sistemas no figura en el catálogo de sistemas.',
    hint: 'Elige los sistemas de la lista.',
    reload: true,
  },
  'party_business_unit.system_inactive': {
    message: 'Uno de los sistemas está desactivado y no se puede añadir.',
    hint: 'Quítalo de la lista o pide que lo reactiven en «Sistemas».',
    reload: true,
  },
  'party_business_unit.system_not_assignable': {
    message: 'Uno de los sistemas es de clientes: no se asigna a una unidad de negocio.',
    hint: 'Quítalo de la lista; solo se usan los de la suite y los del grupo.',
    reload: true,
  },
  'party_business_unit.system_instance_unknown': {
    message: 'La instancia elegida no es de ese sistema, o el sistema no declara instancias.',
    hint: 'Elige una instancia de la lista o déjala vacía.',
    reload: true,
  },
  'party_business_unit.system_instance_inactive': {
    message: 'La instancia elegida está desactivada.',
    hint: 'Elige otra instancia o déjala vacía.',
    reload: true,
  },
  'party_business_unit.system_duplicate': {
    message: 'Un sistema aparece dos veces en la lista.',
    hint: 'Deja cada sistema una sola vez.',
  },
  'party_business_unit.system_date_outside_assignment': {
    message: 'La fecha de alta o de baja de un sistema cae fuera de la vigencia de la unidad.',
    hint: 'Elige una fecha dentro de la vigencia.',
  },
  'party_business_unit.validity_outside_role': {
    message: 'La vigencia debe estar dentro de la del rol Empresa del grupo.',
    hint: 'Ajusta las fechas «Desde» y «Hasta».',
  },
  'party_business_unit.role_required': {
    message: 'El socio de negocio no tiene vigente el rol Empresa del grupo.',
    hint: 'Asígnale el rol o reactívalo en la pestaña Roles.',
    reload: true,
  },
  'party_business_unit.overlap': {
    message: 'La empresa ya tiene esta unidad de negocio en esas fechas.',
    hint: 'Cambia las fechas o termina esa asignación.',
    reload: true,
  },
  'party_business_unit.ended': {
    message: 'Esta unidad de negocio ya está terminada y no se puede cambiar. Otra persona la terminó hace poco.',
    hint: 'Para volver a operarla, asígnala de nuevo.',
    reload: true,
  },
  // Catálogo de esquemas de identificador, «tipos de documento» (C-14 a C-17, 0.7.0).
  'identifier_scheme.code_duplicate': {
    message: 'Ya existe un tipo de documento con este código, aunque esté desactivado.',
    hint: 'Usa otro código.',
  },
  'identifier_scheme.code_invalid': {
    message: 'El código lleva dos letras de país, un guion y letras, números o guion bajo, y empieza por el país elegido.',
    hint: 'Corrige el código, por ejemplo AR-CUIT.',
  },
  'identifier_scheme.country_unknown': {
    message: 'Este país no existe en Geografía o está desactivado.',
    hint: 'Elige otro país.',
  },
  'identifier_scheme.pattern_invalid': {
    message: 'El patrón no es válido: debe empezar con ^, terminar con $ y no usar atajos como \\d, lookaround ni referencias a grupos.',
    hint: 'Corrige el patrón o déjalo vacío.',
  },
  'identifier_scheme.length_invalid': {
    message: 'La longitud va de 1 a 50 caracteres y la mínima no puede superar a la máxima.',
    hint: 'Corrige las longitudes.',
  },
  'identifier_scheme.example_invalid': {
    message: 'El ejemplo no cumple la longitud o el patrón de este tipo de documento.',
    hint: 'Corrige el ejemplo o quítalo.',
  },
  'identifier_scheme.in_use': {
    message: 'Ya hay documentos registrados con este tipo: no se pueden cambiar el patrón, la longitud ni si es fiscal, ni quitar a quién aplica.',
    hint: 'Cambia solo los textos o amplía quién puede tenerlo.',
    reload: true,
  },
  // Regla de roles de los tipos de relación (0.21.0, C-24).
  'relationship_kind.role_type_unknown': {
    message: 'Uno de los roles elegidos ya no existe en el catálogo de tipos de rol.',
    hint: 'Vuelve a cargar la lista de roles y elige de nuevo.',
    reload: true,
  },
  'relationship_kind.end_rule_required': {
    message: 'Este extremo exige al menos un rol: no puede quedar abierto a cualquier socio de negocio.',
    hint: 'Marca al menos un rol en ese extremo.',
  },
  'relationship_kind.role_type_inactive': {
    message: 'Uno de los roles que añades está desactivado.',
    hint: 'Reactívalo en «Tipos de rol» o elige otro.',
  },
  'relationship_kind.role_in_use': {
    message: 'Hay relaciones vigentes que dependen de un rol que quitas: sus socios de negocio dejarían de cumplir la regla.',
    hint: 'Revisa la lista de relaciones afectadas: asigna a esos socios de negocio otro rol admitido o termina las relaciones antes de quitarlo.',
  },
  'identifier_scheme.already_active': {
    message: 'Este tipo de documento ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'identifier_scheme.already_inactive': {
    message: 'Este tipo de documento ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'external_system.already_inactive': {
    message: 'Este sistema ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  // Categorías de servicio y unidades de medida (SC-07 a SC-15, PROPUESTA del 2026-11-04).
  'service_category.code_not_unique': {
    message: 'Este código ya identifica a otra categoría. Un código no se reutiliza, aunque esté inactiva.',
    hint: 'Usa otro código.',
  },
  'service_category.code_invalid': {
    message: 'El código de la categoría empieza por una letra y lleva letras sin tilde, números y guiones bajos, de 2 a 50 caracteres.',
    hint: 'Corrige el código.',
  },
  'service_category.code_immutable': {
    message: 'El código de una categoría no se puede cambiar.',
    hint: 'Si el código está mal, da de alta otra categoría y desactiva esta.',
    reload: true,
  },
  'service_category.already_active': {
    message: 'Esta categoría ya estaba activa. Otra persona la cambió hace poco.',
    reload: true,
  },
  'service_category.already_inactive': {
    message: 'Esta categoría ya estaba desactivada. Otra persona la cambió hace poco.',
    reload: true,
  },
  'unit_of_measure.code_not_unique': {
    message: 'Este código ya identifica a otra unidad de medida. Un código no se reutiliza, aunque esté inactiva.',
    hint: 'Usa otro código.',
  },
  'unit_of_measure.code_invalid': {
    message: 'El código de la unidad empieza por una letra y lleva letras sin tilde, números y guiones bajos, de 2 a 50 caracteres.',
    hint: 'Corrige el código.',
  },
  'unit_of_measure.code_immutable': {
    message: 'El código de una unidad de medida no se puede cambiar.',
    hint: 'Si el código está mal, da de alta otra unidad y desactiva esta.',
    reload: true,
  },
  'unit_of_measure.already_active': {
    message: 'Esta unidad de medida ya estaba activa. Otra persona la cambió hace poco.',
    reload: true,
  },
  'unit_of_measure.already_inactive': {
    message: 'Esta unidad de medida ya estaba desactivada. Otra persona la cambió hace poco.',
    reload: true,
  },
  // Catálogos tributarios por país (API-MDM-004 0.10.0 §3.10, SC-16 a SC-25).
  'tax_affectation_type.code_not_unique': {
    message: 'Este código ya identifica a otro tipo de afectación, en este u otro país. Un código no se reutiliza, aunque esté inactivo.',
    hint: 'Usa otro código.',
  },
  'tax_affectation_type.code_invalid': {
    message: 'El código empieza por el país y un guion, seguido de letras sin tilde, números o guiones (por ejemplo, PE-10).',
    hint: 'Corrige el código.',
  },
  'tax_affectation_type.official_code_invalid': {
    message: 'El código oficial lleva solo letras sin tilde y números, hasta 10 caracteres (por ejemplo, 10).',
    hint: 'Corrige el código oficial.',
  },
  'tax_affectation_type.code_immutable': {
    message: 'El código de un tipo de afectación no se puede cambiar.',
    hint: 'Si el código está mal, da de alta otro y desactiva este.',
    reload: true,
  },
  'tax_affectation_type.already_active': {
    message: 'Este tipo de afectación ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'tax_affectation_type.already_inactive': {
    message: 'Este tipo de afectación ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'detraction_code.code_not_unique': {
    message: 'Este código ya identifica a otro código de detracción, en este u otro país. Un código no se reutiliza, aunque esté inactivo.',
    hint: 'Usa otro código.',
  },
  'detraction_code.code_invalid': {
    message: 'El código empieza por el país y un guion, seguido de letras sin tilde, números o guiones (por ejemplo, PE-037).',
    hint: 'Corrige el código.',
  },
  'detraction_code.official_code_invalid': {
    message: 'El código oficial lleva solo letras sin tilde y números, hasta 10 caracteres (por ejemplo, 037).',
    hint: 'Corrige el código oficial.',
  },
  'detraction_code.code_immutable': {
    message: 'El código de un código de detracción no se puede cambiar.',
    hint: 'Si el código está mal, da de alta otro y desactiva este.',
    reload: true,
  },
  'detraction_code.already_active': {
    message: 'Este código de detracción ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'detraction_code.already_inactive': {
    message: 'Este código de detracción ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'detraction_code.rate_invalid': {
    message: 'Cada tasa va de 0 a 100, con dos decimales como mucho.',
    hint: 'Corrige la tasa.',
  },
  'detraction_code.rates_overlap': {
    message: 'Dos tramos de la tasa se solapan: en un mismo día solo puede regir una tasa.',
    hint: 'Pon «Hasta» al tramo anterior el día antes de que empiece el siguiente.',
  },
  // Catálogos de operación logística (API-MDM-005 0.2.0 §5). Los diálogos de la pantalla ponen el régimen y su uso.
  'logistics.code_not_unique': {
    message: 'Este código ya existe en el catálogo. Un código no se reutiliza, aunque esté inactivo.',
    hint: 'Usa otro código.',
  },
  'logistics.code_invalid': {
    message: 'El código lleva letras sin tilde, números y guiones, hasta 20 caracteres.',
    hint: 'Corrige el código.',
  },
  'logistics.code_immutable': {
    message: 'El código no se puede cambiar.',
    hint: 'Si el código está mal, da de alta otro y desactiva este.',
    reload: true,
  },
  'logistics.regime_unknown': {
    message: 'El régimen elegido no existe en el catálogo.',
    hint: 'Elige otro régimen.',
  },
  'logistics.regime_inactive': {
    message: 'El régimen está inactivo o sin asignar.',
    hint: 'Activa antes el régimen o elige otro.',
  },
  'logistics.regime_has_active_types': {
    message: 'No puedes desactivar el régimen: lo usan tipos de operación activos.',
    hint: 'Desactiva antes esos tipos de operación.',
  },
  'logistics.country_unknown': {
    message: 'El país no existe en Geografía.',
    hint: 'Elige otro país.',
  },
  'logistics.shipment_type.modality_invalid': {
    message: 'La modalidad no es una de las admitidas.',
    hint: 'Elige una modalidad de la lista.',
  },
  'logistics.already_active': {
    message: 'Ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'logistics.already_inactive': {
    message: 'Ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  // Catálogos de contenedor (API-MDM-005 0.3.0 §3.3 y §3.4, _propuesta_): los formularios ponen el texto en su campo.
  'logistics.container_type.reefer_locked': {
    message: '«Refrigerado» quedó fijo desde la primera activación.',
    hint: 'Para otra clasificación, da de alta otro tipo y desactiva este.',
    reload: true,
  },
  'logistics.container_size.feet_locked': {
    message: 'Los pies quedaron fijos desde la primera activación.',
    hint: 'Para otro tamaño, da de alta otro y desactiva este.',
    reload: true,
  },
  // IMO admitidos del lugar de llenado (API-MDM-002 0.26.0 §5.10): el formulario los pinta en «IMO admitidos».
  'filling_site.dangerous_goods_not_accepted': {
    message: 'El lugar no admite carga peligrosa: no puede precisar IMO.',
    hint: 'Marca «Admite carga peligrosa (IMO)» o deja vacía la lista.',
  },
  'filling_site.dangerous_goods_unknown': {
    message: 'Uno de los IMO elegidos no existe en el catálogo de clases IMO.',
    hint: 'Quítalo y elige otro de la lista.',
  },
  'filling_site.dangerous_goods_inactive': {
    message: 'Uno de los IMO elegidos se desactivó mientras completabas el formulario.',
    hint: 'Quítalo o pide que lo reactiven en «Clases IMO».',
  },
  // Clases IMO (API-MDM-005 0.6.0 §3.7 a §3.9, _propuesta_): los formularios ponen el texto en su campo.
  'logistics.dangerous_goods_class_unknown': {
    message: 'La categoría elegida no existe en el catálogo.',
    hint: 'Elige otra categoría.',
  },
  'logistics.dangerous_goods_division.class_mismatch': {
    message: 'El código del IMO no empieza por el de su categoría.',
    hint: 'Corrige el código: un IMO de la categoría 2 es 2.1, 2.2…',
  },
  'logistics.dangerous_goods_division.shape_mismatch': {
    message: 'El código no tiene la forma que pide la categoría.',
    hint: 'Con divisiones, el IMO es n.m (2.1); sin ellas, es el código de la categoría (3).',
  },
  'logistics.dangerous_goods_class_inactive': {
    message: 'Su categoría está inactiva: un IMO solo se activa con su categoría activa.',
    hint: 'Activa antes la categoría en la pestaña «Categorías».',
  },
  'logistics.dangerous_goods_class_in_use': {
    message: 'No puedes desactivar la categoría: tiene IMO activos.',
    hint: 'Desactiva antes sus IMO en la pestaña «IMO».',
  },
  'logistics.dangerous_goods_import.file_invalid': {
    message: 'No se puede importar el archivo: no es la plantilla de clases IMO o supera los límites.',
    hint: 'Descarga la plantilla, complétala y súbela como .xlsx (hasta 1 MB y 500 filas).',
  },
  'logistics.dangerous_goods_import.import_invalid': {
    message: 'El libro tiene filas con errores: no se importó ninguna.',
    hint: 'Revisa las filas marcadas en la previsualización, corrígelas y vuelve a previsualizar.',
  },
  'logistics.dangerous_goods_import.preview_stale': {
    message: 'El catálogo o el archivo cambiaron desde la previsualización. No se importó nada.',
    hint: 'Vuelve a previsualizar el archivo.',
  },
  // Asociaciones puerto ↔ institución portuaria (PROP-MDM-008 §3.3 y §4.3): los formularios ponen el texto en su campo.
  'logistics.port_institution.port_unknown': {
    message: 'El puerto elegido no es un puerto con UN/LOCODE y función portuaria.',
    hint: 'Elige otro puerto de la lista.',
  },
  'logistics.port_institution.port_inactive': {
    message: 'El puerto está inactivo: no se puede asociar ni reactivar una asociación con él.',
    hint: 'Reactiva antes el puerto en «Puertos» o elige otro.',
  },
  'logistics.port_institution.institution_unknown': {
    message: 'La institución elegida no es un socio de negocio de MDM.',
    hint: 'Elige otra institución de la lista.',
  },
  'logistics.port_institution.institution_not_eligible': {
    message: 'La institución no está activa o ya no tiene vigente el rol «Institución portuaria».',
    hint: 'Revisa su ficha en «Socios de negocio» o elige otra.',
  },
  'logistics.port_institution.duplicate': {
    message: 'Este puerto y esta institución ya están asociados.',
    hint: 'Si la asociación está desactivada, reactívala en lugar de crear otra.',
  },
  'logistics.port_institution.code_port_mismatch': {
    message: 'El código debe empezar por el UN/LOCODE del puerto y un guion.',
    hint: 'Corrige el sufijo del código.',
  },
  'logistics.port_institution.gisis_invalid': {
    message: 'El número GISIS lleva el UN/LOCODE, un guion y cuatro dígitos (PECLL-0046).',
    hint: 'Corrige el número GISIS.',
  },
  'logistics.port_institution.gisis_port_mismatch': {
    message: 'El número GISIS no es del puerto de la asociación: debe empezar por su UN/LOCODE.',
    hint: 'Corrige el número GISIS.',
  },
  'logistics.port_institution.gisis_not_unique': {
    message: 'Otra asociación activa ya usa ese número GISIS.',
    hint: 'Desactiva antes la otra asociación o revisa el número.',
  },
  // Naves (API-MDM-005 0.8.0 §3.12, PROP-MDM-009 §4): los formularios ponen el texto en su campo.
  'logistics.vessel.imo_invalid': {
    message: 'El número IMO tiene 7 dígitos y el último es de control: este no cuadra.',
    hint: 'Revisa el número en el certificado de la nave.',
  },
  'logistics.vessel.imo_not_unique': {
    message: 'Ya hay una nave con ese número IMO.',
    hint: 'Búscala en la lista: si está desactivada, reactívala en lugar de crear otra.',
  },
  'logistics.vessel.imo_immutable': {
    message: 'El número IMO no se edita.',
    hint: 'Si está mal, el Responsable de MDM puede corregirlo con un motivo.',
    reload: true,
  },
  'logistics.vessel.flag_unknown': {
    message: 'El país de la bandera no existe en Geografía o está inactivo.',
    hint: 'Elige otro país de la lista.',
  },
  'logistics.vessel.shipping_line_unknown': {
    message: 'La naviera elegida no es un socio de negocio de MDM.',
    hint: 'Elige otra naviera de la lista.',
  },
  'logistics.vessel.shipping_line_not_eligible': {
    message: 'La naviera no está activa o ya no tiene vigente el rol «Naviera».',
    hint: 'Revisa su ficha en «Socios de negocio» o elige otra naviera.',
  },
  'logistics.vessel.call_sign_invalid': {
    message: 'El distintivo de llamada lleva letras y números, hasta 10.',
    hint: 'Corrige el distintivo de llamada.',
  },
  'logistics.vessel.mmsi_invalid': {
    message: 'El MMSI tiene 9 dígitos.',
    hint: 'Corrige el MMSI.',
  },
  // Productos (API-MDM-005 0.8.0 §3.13, PROP-MDM-009 §5).
  'logistics.product.hs_code_invalid': {
    message: 'La subpartida arancelaria tiene 10 dígitos (puedes escribirla con puntos).',
    hint: 'Corrige la subpartida.',
  },
  'logistics.product.product_types_invalid': {
    message: 'La lista de tipos de producto no es válida: sin repetidos y hasta 20.',
    hint: 'Revisa los tipos marcados.',
  },
  'logistics.product.product_type_unknown': {
    message: 'Uno de los tipos de producto no existe en el catálogo.',
    hint: 'Quítalo y elige otro de la lista.',
  },
  'logistics.product.product_type_inactive': {
    message: 'Uno de los tipos de producto elegidos está inactivo.',
    hint: 'Quítalo o actívalo antes en «Tipos de carga».',
  },
  'logistics.product.temperature_invalid': {
    message: 'La temperatura va de -60 a 60 °C, con un decimal, y la mínima no supera a la máxima.',
    hint: 'Corrige el rango de temperatura.',
  },
  'logistics.product.dangerous_goods_division_unknown': {
    message: 'El IMO elegido no existe en el catálogo de clases IMO.',
    hint: 'Elige otro IMO de la lista.',
  },
  'logistics.product.dangerous_goods_division_inactive': {
    message: 'El IMO elegido está inactivo.',
    hint: 'Elige otro IMO o actívalo antes en «Clases IMO».',
  },
  'logistics.product.un_number_invalid': {
    message: 'El número ONU tiene 4 dígitos.',
    hint: 'Corrige el número ONU.',
  },
  'logistics.product.unit_unknown': {
    message: 'La unidad de medida no existe en el catálogo.',
    hint: 'Elige otra unidad de la lista.',
  },
  'logistics.product.unit_inactive': {
    message: 'La unidad de medida está inactiva.',
    hint: 'Elige otra unidad o actívala antes en «Unidades de medida».',
  },
  'logistics.product.weight_invalid': {
    message: 'El peso medio es mayor que 0 y hasta 100 000 kg, con tres decimales como mucho.',
    hint: 'Corrige el peso.',
  },
  'logistics.product.volume_invalid': {
    message: 'El volumen medio es mayor que 0 y hasta 1000 m³, con tres decimales como mucho.',
    hint: 'Corrige el volumen.',
  },
  'logistics.port_institution.import_invalid': {
    message: 'El archivo tiene filas con errores: no se cargó ninguna.',
    hint: 'Corrige las filas del informe y vuelve a validar.',
  },
  'validation.too_many_rows': {
    message: 'El archivo tiene más de 1000 filas.',
    hint: 'Divídelo en varios archivos.',
  },
  'validation.out_of_range': {
    message: 'El valor está fuera del rango admitido.',
    hint: 'Corrige el campo marcado.',
  },
  // API-MDM-002 0.5.0 §5.5 (D-074): enlace de la dirección con un lugar de geografía.
  'address.country_unknown': {
    message: 'El país de la dirección no existe en Geografía.',
    hint: 'Elige el país de la lista.',
  },
  'address.geo_place.not_found': {
    message: 'No encontramos el lugar elegido.',
    hint: 'Vuelve a elegir el departamento, la provincia y el distrito.',
  },
  'address.geo_place.not_active': {
    message: 'El lugar elegido ya no está vigente.',
    hint: 'Elige otro distrito de la lista.',
  },
  'address.geo_place.not_address_level': {
    message: 'El lugar elegido no es de un nivel que sirva de dirección.',
    hint: 'Elige el distrito.',
  },
  'address.geo_place.country_mismatch': {
    message: 'El lugar elegido no es del país de la dirección.',
    hint: 'Corrige el país o vuelve a elegir el lugar.',
  },
  'address.geo_place.required': {
    message: 'Elige el departamento, la provincia y el distrito.',
    hint: 'Las direcciones de Perú llevan un lugar de la lista.',
  },
  'address.geo_place.text_mismatch': {
    message: 'Los textos de la dirección no coinciden con el lugar elegido.',
    hint: 'Elige de nuevo el lugar: los textos se completan solos.',
  },
  'party_role_type.edifact_invalid': {
    message: 'El código UN/EDIFACT 3035 son dos letras.',
    hint: 'Corrige el código, por ejemplo CN.',
  },
  'party_role_type.already_active': {
    message: 'Este tipo de rol ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'party_role_type.already_inactive': {
    message: 'Este tipo de rol ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'party_role_type.inactive': {
    message: 'Este tipo de rol está desactivado: ya no se asigna a roles nuevos.',
    hint: 'Elige otro tipo.',
    reload: true,
  },
  // Geografía (API-MDM-003): lugares, países, esquemas de código, códigos, nombres, equivalencias y fuentes.
  'geo.place.already_active': {
    message: 'Este lugar ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'geo.place.already_inactive': {
    message: 'Este lugar ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'geo.place.has_children': {
    message: 'Este lugar contiene otros lugares activos, así que no se puede desactivar.',
    hint: 'Desactiva primero los lugares que contiene.',
  },
  // Alta de una localidad (API-MDM-003 0.14.0, D-1044).
  'geo.place.name_duplicate': {
    message: 'Ya hay un lugar con ese nombre dentro del mismo lugar superior.',
    hint: 'Revisa si ya está registrado o usa un nombre que lo distinga.',
  },
  'geo.place.cycle': {
    message: 'Ese lugar superior está dentro de este mismo lugar: se formaría un círculo.',
    hint: 'Elige otro lugar superior.',
  },
  'geo.country.level_in_use': {
    message: 'Hay lugares registrados en este nivel del país, así que el nivel no se puede quitar ni cambiar.',
    hint: 'Mueve o desactiva esos lugares antes.',
    reload: true,
  },
  'geo.country.level_order_invalid': {
    message: 'Los niveles del país deben ir en orden, del más amplio al más fino, sin saltos ni repetidos.',
    hint: 'Reordena los niveles.',
  },
  'geo.scheme.code_duplicate': {
    message: 'Ya existe un esquema de códigos con ese código, aunque esté desactivado.',
    hint: 'Usa otro código.',
  },
  'geo.scheme.code_invalid': {
    message: 'El código del esquema no tiene el formato permitido: mayúsculas, números y guiones, de 2 a 30 caracteres y empezando por una letra.',
    hint: 'Corrige el código.',
  },
  // SC-04 (API-MDM-003 §6.1, RN-GEO-01): con códigos, el patrón y la regla de prefijo no cambian y la longitud no baja.
  'geo.scheme.in_use': {
    message: 'Ya hay códigos registrados con este esquema: su patrón y su regla de prefijo no se pueden cambiar, ni bajar su longitud máxima.',
    hint: 'Cambia solo el nombre, la autoridad o la fuente, o amplía la longitud.',
    reload: true,
  },
  'geo.scheme.already_active': {
    message: 'Este esquema ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'geo.scheme.already_inactive': {
    message: 'Este esquema ya estaba desactivado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'geo.code.current_exists': {
    message: 'Este lugar ya tiene un código vigente en ese esquema.',
    hint: 'Vence el código actual antes de agregar el nuevo.',
  },
  'geo.code.canonical_required': {
    message: 'Es el código canónico vigente del lugar y no se puede vencer sin otro que lo reemplace.',
    hint: 'Agrega antes el código que lo reemplaza.',
  },
  'geo.code.already_expired': {
    message: 'Este código ya estaba vencido.',
    reload: true,
  },
  'geo.code.ambiguous': {
    message: 'Ese código existe en más de un esquema y no sabemos a cuál te refieres.',
    hint: 'Indica el esquema.',
  },
  'geo.code.country_mismatch': {
    message: 'El código no corresponde al país de este lugar.',
    hint: 'Revisa el código o el esquema.',
  },
  'geo.code.hierarchy_mismatch': {
    message: 'El código no coincide con el del lugar superior; por ejemplo, un distrito que no pertenece a esa provincia.',
    hint: 'Corrige el código o el lugar superior.',
  },
  'geo.name.duplicate': {
    message: 'Este lugar ya tiene ese nombre en ese idioma.',
    hint: 'Usa otro nombre.',
  },
  'geo.name.already_expired': {
    message: 'Este nombre ya estaba vencido.',
    reload: true,
  },
  'geo.name.official_not_expirable': {
    message: 'El nombre oficial no se vence: el lugar siempre debe tener uno.',
    hint: 'Registra primero el nombre oficial nuevo.',
  },
  'geo.name.official_not_in_language': {
    message: 'Este lugar no tiene un nombre oficial en ese idioma.',
    hint: 'Corrige el que tiene o agrega el nombre como alternativo.',
  },
  // Sucesiones y zonas postales (API-MDM-003 0.20.0, D-079).
  'geo.succession.participants_invalid': {
    message: 'Los lugares no corresponden al tipo de cambio.',
    hint: 'Revisa que sean del mismo país y nivel, que no se repitan y que quede el número de lugares que pide el tipo.',
  },
  'geo.succession.pending_review': {
    message: 'Uno de los lugares ya está en otra sucesión sin terminar.',
    hint: 'Decide o espera a que se aplique esa sucesión primero.',
  },
  'geo.succession.successor_not_active': {
    message: 'Uno de los lugares que quedan no está activo.',
    hint: 'Actívalo antes de aprobar.',
  },
  'geo.succession.already_decided': {
    message: 'Esta sucesión ya se aprobó o se rechazó.',
    reload: true,
  },
  'geo.succession.same_actor': {
    message: 'No puedes decidir una sucesión que propusiste tú.',
    hint: 'Pide a otra persona con permiso de aprobación que la revise.',
  },
  'geo.succession.not_approved': {
    message: 'La sucesión aún no está aprobada.',
    hint: 'Sus direcciones se deciden cuando se aprueba.',
  },
  'geo.succession.participant_not_failed': {
    message: 'Ese lugar no está en fallo.',
    reload: true,
  },
  'geo.address_review.target_invalid': {
    message: 'Ese lugar no es uno de los que quedan tras el cambio.',
    hint: 'Elige uno de los que ofrece la lista.',
  },
  'geo.address_review.already_resolved': {
    message: 'Ya se decidió qué hacer con esta dirección.',
    reload: true,
  },
  'geo.postal_zone.code_duplicate': {
    message: 'El país ya tiene una zona vigente con ese código postal.',
    hint: 'Cambia los lugares de la que existe.',
  },
  'geo.postal_zone.already_expired': {
    message: 'Esta zona postal ya venció.',
    reload: true,
  },
  'geo.postal_zone.not_used_by_country': {
    message: 'Este país no usa código postal.',
    hint: 'Se indica en su división territorial.',
  },
  'geo.postal_zone.invalid_format': {
    message: 'El código postal no tiene la forma que usa el país.',
    hint: 'Mira la forma en la ficha del país.',
  },
  'geo.postal_zone.place_country_mismatch': {
    message: 'Uno de los lugares es de otro país.',
    hint: 'Quítalo: la zona y sus lugares son del mismo país.',
  },
  'geo.postal_zone.place_unknown': {
    message: 'Uno de los lugares ya no existe.',
    hint: 'Quítalo y búscalo de nuevo.',
  },
  'geo.correspondence.duplicate': {
    message: 'Esa equivalencia entre códigos ya está registrada.',
  },
  'geo.correspondence.already_expired': {
    message: 'Esta equivalencia ya estaba vencida.',
    reload: true,
  },
  'geo.correspondence.code_unknown': {
    message: 'Uno de los dos códigos no existe en su esquema.',
    hint: 'Revisa los códigos.',
  },
  'geo.correspondence.self_reference': {
    message: 'Un código no puede ser equivalente a sí mismo.',
    hint: 'Elige otro código.',
  },
  'geo.trade_location.function_deprecated': {
    message: 'Esta función de comercio exterior ya no se usa.',
    hint: 'Elige otra función.',
  },
  'geo.trade_location.not_trade_location': {
    message: 'Este lugar no es un lugar de comercio exterior.',
    hint: 'Elige otro lugar.',
  },
  'geo.source.code_duplicate': {
    message: 'Ya existe una fuente con ese código.',
    hint: 'Usa otro código.',
  },
  'geo.source.evidence_required': {
    message: 'Para declarar una fuente redistribuible hace falta la fecha de confirmación y la evidencia.',
    hint: 'Completa ambos datos.',
  },
  // Importaciones de UN/LOCODE (API-MDM-003 §3.8; UX-MDM-005 §6.2).
  'geo.import.duplicate_file': {
    message: 'Este archivo de UNECE ya se importó.',
    hint: 'Abre la importación existente en «Importaciones».',
  },
  'geo.import.not_ready': {
    message: 'Esta importación aún no está lista para revisar o ya no lo está.',
    reload: true,
  },
  'geo.import.not_reviewed': {
    message: 'Quedan diferencias que requieren tu decisión.',
    hint: 'Decide cada una en «Requieren decisión» y vuelve a aprobar.',
  },
  'geo.import.stale': {
    message: 'El catálogo cambió después de calcular estas diferencias.',
    hint: 'Sube de nuevo el archivo para recalcularlas.',
  },
  'geo.import.already_decided': {
    message: 'Esta importación ya se aprobó o se rechazó.',
    reload: true,
  },
  'geo.import.same_actor': {
    message: 'No puedes aprobar ni rechazar una importación que subiste tú.',
    hint: 'Pide a otra persona con permiso de aprobación que la revise.',
  },
  'geo.import.file_unsupported': {
    message: 'El archivo no tiene el formato de esta fuente.',
    hint: 'Revisa que sea la publicación de UNECE en CSV o ZIP.',
  },
  'geo.import.diff_not_found': {
    message: 'Una de las diferencias ya no es de esta importación.',
    reload: true,
  },
  'request.payload_too_large': {
    message: 'El archivo supera los 50 MB.',
    hint: 'Sube la publicación comprimida en ZIP.',
  },
  'geo.license.restricted': {
    message: 'Estos datos son de uso interno de Organización y no se entregan a clientes externos.',
    hint: 'Pide acceso a tu responsable.',
  },
  'validation.search_too_broad': {
    message: 'La búsqueda por contenido es demasiado amplia.',
    hint: 'Elige un país o un lugar superior para acotarla.',
  },
  // Solo llega aquí el `400` que el formulario no pudo poner en un campo suyo (los demás se marcan en su campo y van al
  // resumen de errores): no hay campo marcado, así que no se dice que lo haya (G-1473).
  'validation.failed': {
    message: 'No se pudo guardar: el servidor no aceptó uno de los datos.',
    hint: 'Revisa los datos e inténtalo de nuevo. Si se repite, avisa a soporte con la hora.',
  },
  'request.malformed': PROGRAM_ERROR,
  'request.method_not_allowed': PROGRAM_ERROR,
  'request.unsupported_media_type': PROGRAM_ERROR,
  'precondition.required': PROGRAM_ERROR,
  'auth.unauthenticated': { message: 'Tu sesión terminó.' },
  'auth.user_required': { message: 'Tu sesión terminó.' },
  'auth.forbidden': {
    message: 'No tienes permiso para esta acción.',
    hint: 'Pide el permiso a tu responsable.',
  },
  // Tenant y sus sedes (API-MDM-001 1.0.0; ADR-0270 D2 a D4, DP-TEN-02 b).
  'tenant.code_not_unique': {
    message: 'Ya existe un inquilino con este código, aunque esté archivado. Un código no se reutiliza.',
    hint: 'Usa otro código.',
  },
  'tenant.archived': {
    message: 'Este inquilino está archivado y ya no se puede modificar.',
    reload: true,
  },
  'tenant.already_active': {
    message: 'El inquilino ya estaba activo. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'tenant.already_suspended': {
    message: 'El inquilino ya estaba suspendido. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'tenant.not_active': {
    message: 'El inquilino está suspendido: no se pueden abrir ni reactivar sedes.',
    hint: 'Reactiva el inquilino primero.',
  },
  'tenant.party_not_found': {
    message: 'El socio de negocio elegido ya no existe en MDM.',
    hint: 'Búscala de nuevo.',
  },
  'tenant.party_not_organization': {
    message: 'Solo se puede vincular una organización, no una persona.',
    hint: 'Elige otro socio de negocio.',
  },
  'tenant.party_not_linkable': {
    message: 'El socio de negocio elegido está archivado o fusionado y no se puede vincular.',
    hint: 'Elige otro socio de negocio.',
  },
  'tenant.party_already_linked': {
    message: 'Ese socio de negocio ya está vinculado a otro inquilino. Un socio de negocio es, como mucho, un inquilino.',
    hint: 'Elige otro socio de negocio o desvincúlalo del otro inquilino.',
  },
  'tenant.already_linked': {
    message: 'El inquilino ya estaba vinculado a un socio de negocio. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'tenant.not_linked': {
    message: 'El inquilino ya no estaba vinculado. Otra persona lo cambió hace poco.',
    reload: true,
  },
  'tenant.branch_proposal_pending': {
    message: 'Hay una propuesta de sedes del socio de negocio sin decidir.',
    hint: 'Confírmala o recházala antes de seguir.',
    reload: true,
  },
  'tenant.no_branch_proposal': {
    message: 'Ya no hay propuesta de sedes que decidir. Otra persona la decidió hace poco.',
    reload: true,
  },
  'tenant.branches_from_organization': {
    message: 'Las sedes de un inquilino vinculado son los establecimientos de su socio de negocio y se editan en él.',
    hint: 'Abre el socio de negocio para cambiarlas.',
    reload: true,
  },
  'tenant.data_from_organization': {
    message: 'El nombre y el identificador de un inquilino vinculado son los de su socio de negocio y se editan en él.',
    hint: 'Abre el socio de negocio para cambiarlos.',
    reload: true,
  },
  'tenant.parent_not_found': {
    message: 'El inquilino padre elegido ya no existe.',
    reload: true,
  },
  'tenant.parent_self': {
    message: 'Un inquilino no puede ser su propio padre.',
  },
  'tenant.parent_cycle': {
    message: 'El padre elegido depende de este inquilino: se formaría un ciclo.',
  },
  'tenant.parent_archived': {
    message: 'Un inquilino archivado no puede ser padre.',
  },
  'tenant.branch.code_not_unique': {
    message: 'Ya hay una sede con este código en el inquilino, aunque esté cerrada.',
    hint: 'Usa otro código.',
  },
  'tenant.branch.principal_exists': {
    message: ({ principal }) =>
      principal === undefined
        ? 'Ya hay otra sede principal activa. Solo puede haber una activa.'
        : `La principal actual es ${principal.code} · ${principal.name}. Solo puede haber una activa.`,
    hint: 'Quita antes su marca de principal.',
  },
  'tenant.branch.already_active': {
    message: 'La sede ya estaba activa. Otra persona la cambió hace poco.',
    reload: true,
  },
  'tenant.branch.already_inactive': {
    message: 'La sede ya estaba inactiva. Otra persona la cambió hace poco.',
    reload: true,
  },
  'tenant.branch.closed': {
    message: 'Esta sede está cerrada y ya no se puede modificar.',
    reload: true,
  },
  'tenant.branch.code_conflict': {
    message: 'Un establecimiento del socio de negocio tiene el código de otra sede propia del inquilino. No se desvinculó nada.',
    hint: 'Cambia el código de uno de los dos antes de desvincular.',
  },
  'common.not_found': {
    message: ({ notFoundSubject = 'el socio de negocio' }) => `No encontramos ${notFoundSubject}. Puede que el enlace esté mal.`,
    reload: true,
  },
  'precondition.failed': {
    message: 'Otra persona cambió este socio de negocio mientras editabas. Tus cambios siguen aquí.',
  },
  'server.unexpected_error': {
    message: 'No pudimos completar la acción. No se guardó nada.',
    hint: 'Reintenta; si se repite, avisa a soporte con la hora.',
  },
} satisfies Partial<Readonly<Record<MdmErrorCode, Entry>>>;

/** Códigos con microcopia propia: la contraparte inglesa (`problem-text-en.ts`) debe cubrirlos todos. */
export type ProblemEntryCode = keyof typeof ES_ENTRIES;

const ENTRIES = localized<Partial<Readonly<Record<MdmErrorCode, Entry>>>>({ es: ES_ENTRIES, en: EN_ENTRIES });

/**
 * Códigos `validation.*` que llegan DENTRO de un `400` `validation.failed` (en `errors`) y no son de forma
 * (`*_required`, `*_too_long`, `*_invalid`: esos los reconoce `server-fields.ts`). Dicen qué regla se incumplió.
 */
const ES_VALIDATION_DETAIL = {
  'validation.field_not_allowed': PROGRAM_ERROR,
  'validation.ubigeo_requires_pe': {
    message: 'El ubigeo solo se informa en países que lo usan como código; hoy, Perú.',
    hint: 'Quita el ubigeo o elige el país correcto.',
  },
  'validation.replaces_primary_requires_primary': {
    message: 'Solo un identificador primario puede reemplazar al primario actual.',
    hint: 'Marca «Es primario» o desmarca «Reemplaza al primario actual».',
  },
  // Contactos (0.20.0): «al menos un canal» y la forma del correo y del teléfono, en su campo.
  'validation.contact_channel_required': {
    message: 'Escribe un correo o un teléfono: el contacto necesita al menos uno.',
  },
  'validation.email_invalid': {
    message: 'Escribe un correo con la forma nombre@empresa.pe.',
  },
  'validation.phone_invalid': {
    message: 'Escribe el teléfono con el código de país, por ejemplo +51 999 999 999.',
  },
  // Lugares y zonas de llenado (API-MDM-002 0.23.0 §3.12): ubicación (`location`) y capacidad, en su campo.
  'validation.location_incomplete': { message: 'La ubicación necesita latitud y longitud juntas. Escribe las dos o deja la ubicación vacía.' },
  'validation.location_invalid': {
    message: 'Revisa la ubicación: latitud de -90 a 90, longitud de -180 a 180, hasta seis decimales, y radio de 10 a 5000 metros.',
  },
  // Sitios (API-MDM-007). Los demás de forma acaban en `_invalid` o `_required`.
  'validation.address_or_location': { message: 'Un establecimiento lleva su propia dirección o un sitio registrado, no las dos cosas.' },
  'validation.external_system_not_allowed': { message: 'El sistema de origen solo va en los códigos de otro sistema.' },
  'validation.capacity_out_of_range': { message: 'La capacidad va de 1 a 99 contenedores.' },
  // Unidades de negocio y procedencia de los sistemas (PROP-MDM-006 §5.5 y §3.4).
  'validation.too_many_systems': { message: 'Una unidad de negocio usa como mucho 20 sistemas a la vez.', hint: 'Quita alguno.' },
  'validation.valid_to_required': { message: 'Escribe la fecha de fin: el rol Empresa del grupo tiene fecha de fin.' },
  'validation.valid_to_after_current_valid_to': { message: 'La fecha de término no puede ser posterior a la fecha de fin actual.' },
  // RS-03 (API-MDM-006): la moneda y la zona salen de una lista, así que solo fallan si la lista cambió con el formulario abierto.
  'validation.unknown_currency': { message: 'Una de las monedas ya no está en el catálogo o está repetida.', hint: 'Elige otra moneda.' },
  'validation.unknown_time_zone': { message: 'Una de las zonas horarias no existe o está repetida.', hint: 'Elige otra zona horaria.' },
  'validation.unknown_locale': { message: 'El formato regional no es válido.', hint: 'Escribe el idioma y el país, por ejemplo es-PE.' },
  'validation.origin_immutable': { message: 'La procedencia «De la suite» no cambia, y un sistema no pasa a ser de la suite al editarlo.' },
  'validation.business_unit_codes_too_many': { message: 'Puedes filtrar por hasta 10 unidades de negocio a la vez.', hint: 'Quita alguna.' },

  'validation.text_too_long': { message: 'Un texto supera la longitud admitida.' },
  'validation.valid_from_not_after_primary': {
    message: 'La fecha de inicio debe ser posterior a la del primario al que reemplaza.',
    hint: 'Elige una fecha de inicio más tarde.',
  },
} satisfies Readonly<Record<string, Entry>>;

export type ValidationDetailCode = keyof typeof ES_VALIDATION_DETAIL;

const VALIDATION_DETAIL = localized<Readonly<Record<string, Entry>>>({ es: ES_VALIDATION_DETAIL, en: EN_VALIDATION_DETAIL });

/**
 * Códigos publicados que NO tienen texto propio a propósito, con el motivo. Los controles de la interfaz acotan
 * estas consultas, así que si llegan es un error de programa y cae al texto genérico (que se registra).
 * La prueba `problem-codes.test.ts` exige que todo código publicado tenga texto o esté aquí.
 * Hallazgo: la API también emite `validation.identifier_filter_incomplete` y `validation.include_invalid`, que ningún
 * OpenAPI publica (deriva API-contrato, ver GAPS); caen al texto genérico igual que estos.
 */
export const GENERIC_BY_DESIGN: Readonly<Record<string, string>> = {
  'validation.mdm_object_filter_incomplete': 'La pantalla envía tipo e identificador del objeto siempre juntos.',
  'validation.location_identifier_filter_incomplete': 'La web busca los sitios por texto, que ya mira sus identificadores; no usa el filtro exacto (API-MDM-007).',
  'validation.point_source_code_not_allowed': 'La web solo envía la fuente con un punto geocodificado, y ahí siempre (API-MDM-007 0.2.0).',
  'validation.province_requires_place': 'La web nunca envía la provincia: la da el lugar elegido (API-MDM-002 0.34.0).',
  'validation.limit_out_of_range': 'El tamaño de página lo fija la interfaz dentro del rango.',
  'validation.filter_required': 'Cada pantalla de búsqueda espera a que haya un filtro antes de consultar (ADR-0283).',
  'validation.range_exceeded': 'Ninguna pantalla de MDM busca por rango de fechas; la interfaz las acota (ADR-0283).',
  'validation.cursor_invalid': 'El cursor lo entrega el servidor y la interfaz no lo edita.',
  'validation.role_type_codes_duplicate': 'Los roles admitidos de un extremo se marcan con casillas: la interfaz no puede repetir uno (C-24, 0.21.0).',
  'validation.filter_combination_invalid': 'La pantalla de servicios arma filtros coherentes por construcción.',
  'validation.page_too_deep': 'La interfaz pagina por cursor y no pide páginas numeradas.',
  'validation.pagination_mode_conflict': 'La interfaz usa un solo modo de paginación y no mezcla cursor con páginas numeradas.',
  'validation.too_many_ids': 'La web no consulta lugares de llenado por lote (F-13): es una lectura para otros sistemas de la suite.',
  'validation.ids_required': 'La web no consulta lugares de llenado por lote (F-13): es una lectura para otros sistemas de la suite.',
  'validation.tenant_name_with_party': 'El alta vinculada de «Inquilinos» no envía nombre: lo pone el socio de negocio (API-MDM-001 1.0.0 T-02).',
  'validation.tenant_identifier_with_party': 'El alta vinculada de «Inquilinos» no envía identificador: lo pone el socio de negocio (T-02).',
};

/** Todos los códigos con texto propio en este módulo (la prueba de cobertura los cruza con los OpenAPI). */
export const PROBLEM_TEXT_CODES: ReadonlySet<string> = new Set([...Object.keys(ES_ENTRIES), ...Object.keys(ES_VALIDATION_DETAIL)]);

const ES_NETWORK: ProblemText = {
  message: 'No hay conexión con el servidor. No se guardó nada.',
  hint: 'Reintenta.',
  reload: false,
};
const ES_UNEXPECTED: ProblemText = {
  message: 'No pudimos completar la acción. No se guardó nada.',
  hint: 'Reintenta; si se repite, avisa a soporte con la hora.',
  reload: false,
};

const networkText = (): ProblemText => (getLocale() === 'en' ? EN_NETWORK : ES_NETWORK);
const unexpectedText = (): ProblemText => (getLocale() === 'en' ? EN_UNEXPECTED : ES_UNEXPECTED);

/** 429 del gateway (G-977): no se perdió nada; se dice cuánto esperar si el gateway lo indicó. */
function throttledText(retryAfterSeconds: number | null): ProblemText {
  if (getLocale() === 'en') return enThrottledText(retryAfterSeconds);
  return {
    message: 'Hay demasiadas solicitudes en este momento. No se guardó nada.',
    hint: retryAfterSeconds === null ? 'Espera unos segundos y reintenta.' : `Espera ${String(retryAfterSeconds)} s y reintenta.`,
    reload: false,
  };
}

/** La regla concreta de un `validation.failed`, si su primer código es de los que tienen texto propio. */
function validationDetail(problem: NonNullable<ReturnType<typeof problemFrom>>): Entry | undefined {
  if (problem.code !== 'validation.failed') return undefined;
  const code = Object.values(problem.errors)[0]?.[0];
  return code === undefined ? undefined : VALIDATION_DETAIL[code];
}

/** Fallos de transporte (red o límite del gateway): no son respuestas del contrato. */
function transportText(error: unknown): ProblemText | null {
  if (error instanceof MdmNetworkError) return networkText();
  return error instanceof GatewayThrottledError ? throttledText(error.retryAfterSeconds) : null;
}

/**
 * Un código sin microcopia propia usa el `detail` de la API: desde API-MDM-002 0.29.0 es siempre un texto para la persona,
 * en español y sin términos técnicos (ADR-0172 §2.5, G-1465). Sin `detail`, el texto genérico.
 */
function apiDetailText(problem: ReturnType<typeof problemFrom>): ProblemText | null {
  const detail = problem?.detail?.trim();
  return detail === undefined || detail === '' ? null : { message: detail, hint: null, reload: false };
}

/** La microcopia propia del problema: la regla concreta de un `validation.failed` o la de su `code`. */
function entryOf(problem: ReturnType<typeof problemFrom>): Entry | undefined {
  return problem === null ? undefined : (validationDetail(problem) ?? ENTRIES[problem.code]);
}

/** Texto de un error de escritura. Lo que no es una respuesta del contrato cae al mensaje genérico. */
export function problemText(error: unknown, context: ProblemContext = {}): ProblemText {
  const transport = transportText(error);
  if (transport !== null) return transport;
  const problem = problemFrom(error);
  const entry = entryOf(problem);
  if (entry === undefined) return apiDetailText(problem) ?? unexpectedText();
  return {
    message: typeof entry.message === 'string' ? entry.message : entry.message(context),
    hint: typeof entry.hint === 'function' ? entry.hint(context) : (entry.hint ?? null),
    reload: entry.reload ?? false,
  };
}

/** «Mensaje. Acción sugerida.» en una línea. */
export function problemSentence(error: unknown, context: ProblemContext = {}): string {
  const text = problemText(error, context);
  return text.hint === null ? text.message : `${text.message} ${text.hint}`;
}

const PROGRAM_ERRORS: ReadonlySet<MdmErrorCode> = new Set([
  // Un dato que la validación local dejó pasar y el servidor rechazó: desajuste entre la web y el contrato (G-1473).
  'validation.failed',
  'request.malformed',
  'request.method_not_allowed',
  'request.unsupported_media_type',
  'precondition.required',
]);

/**
 * Registra los errores de programa y los inesperados (UX-MDM-001 §4.6 y §6.1): el código y la correlación van al
 * registro para soporte, no a la pantalla (P-SEC-04). Los errores de negocio no se registran: se explican.
 */
export function logProblem(operation: string, error: unknown): void {
  const problem = problemFrom(error);
  if (problem !== null && problem.status < 500 && !PROGRAM_ERRORS.has(problem.code)) return;
  console.warn(`MDM ${operation}:`, error);
}
