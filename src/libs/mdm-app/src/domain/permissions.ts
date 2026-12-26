import type { MdmRole } from '@mdm/contracts';

/**
 * Matriz rol × acción de UX-MDM-001 §2.2. SUPUESTO (SU-MDM-02, G-560, G-314, G-536): expresa la intención de
 * diseño y solo sirve para no ofrecer lo que no se puede hacer. Ocultar una acción NO es control de acceso: el
 * servidor decide y la interfaz pinta su `403` (ADR-0165 P-SEC-01).
 */
export const MDM_ACTIONS = [
  'party.read',
  // Lectura por pantalla de lo que UMS concede por menú (G-163 de SSM): «Tipos de rol», los demás catálogos de partes y
  // la configuración de MDM. La marca es de la suite, no de MDM (D-063). Antes colgaban de `party.read` o no pedían nada.
  'roleType.read',
  'partyCatalog.read',
  'configuration.read',
  // Ver las conexiones de los sistemas del tenant; y crearlas, editarlas, probarlas y eliminarlas (prototipo, D-060). Tienen su
  // propio permiso, aparte de la configuración: una conexión saca datos de MDM hacia otro sistema.
  'connection.read',
  'connection.maintain',
  'geography.read',
  'regional.read',
  'logistics.read',
  'vessel.read',
  'product.read',
  'service.read',
  'tenant.read',
  'organization.register',
  'organization.rename',
  'organization.suspend',
  'organization.archive',
  'identifier.add',
  'identifier.expire',
  'role.assign',
  'role.terminate',
  'establishment.maintain',
  'establishment.close',
  'fillingSite.maintain',
  'relationship.maintain',
  'contact.read',
  'contact.maintain',
  'externalReference.maintain',
  'roleType.maintain',
  'externalSystem.maintain',
  'identifierScheme.maintain',
  'relationshipKind.maintain',
  'contactType.maintain',
  'businessUnit.assign',
  'businessUnit.maintain',
  'geography.maintain',
  'geography.approve',
  'regional.approve',
  'port.approve',
  'service.maintain',
  'service.approve',
  'serviceCatalog.maintain',
  'logistics.maintain',
  'logistics.approve',
  'vessel.maintain',
  'vessel.correctIdentifier',
  'product.maintain',
  'tenant.maintain',
  'branch.maintain',
] as const;
export type MdmAction = (typeof MDM_ACTIONS)[number];

const ANALYST_AND_OWNER: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'];
const OWNER: readonly MdmRole[] = ['RESPONSABLE_MDM'];
/** Quien lee todas las áreas de MDM: todos los roles salvo `RESPONSABLE_SERVICIOS` (ver `SERVICE_OWNER`). */
const EVERY_AREA_READERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'INTEGRADOR_ERP', 'CONSULTOR', 'RESPONSABLE_GEOGRAFIA'];
/**
 * `RESPONSABLE_SERVICIOS` (API-MDM-004 §8): en la web, `SERVICE` READ, MAINTAIN, APPROVE y CATALOG_ADMIN, y solo lee Servicios.
 * Su plantilla de UMS (`ums/mdm-suite.json`, `MDM_RESPONSABLE_SERVICIOS`) concede `SERVICE` y, desde RS-22, también `PARTY` READ
 * y `GEO` READ, que el servidor exige a sus pantallas de Servicios (las empresas de las asignaciones, el país de los
 * tratamientos); la web solo le muestra Servicios por decisión de UX, así que no se le abren Organizaciones ni Geografía. El
 * resto del código remite aquí.
 */
const SERVICE_OWNER: MdmRole = 'RESPONSABLE_SERVICIOS';
/**
 * `GESTOR_ORGANIZACIONES` (G-163 de SSM): solo «Organizaciones», que lee y mantiene como el analista (sin suspender ni archivar,
 * que son del responsable). No abre ninguna otra área, ni los catálogos de partes, ni Studio. UMS le concede además leer
 * Geografía, que el servidor exige para elegir el lugar de una sede (G-749); la web no le abre esa pantalla.
 */
const ORG_MANAGER: MdmRole = 'GESTOR_ORGANIZACIONES';
const ORG_MAINTAINERS: readonly MdmRole[] = [...ANALYST_AND_OWNER, ORG_MANAGER];
/** Quien ve la configuración de MDM (Studio): hoy todo rol salvo el gestor de organizaciones (G-654). */
const STUDIO_READERS: readonly MdmRole[] = [...EVERY_AREA_READERS, SERVICE_OWNER];

const GRANTS: Readonly<Record<MdmAction, readonly MdmRole[]>> = {
  // Lectura por área (`*.read` del servidor): decide qué destinos del riel y qué direcciones abre el rol.
  'party.read': [...EVERY_AREA_READERS, ORG_MANAGER],
  'roleType.read': EVERY_AREA_READERS,
  'partyCatalog.read': EVERY_AREA_READERS,
  'configuration.read': STUDIO_READERS,
  'connection.read': STUDIO_READERS,
  // Una conexión saca datos de MDM y da una credencial: no es de todo el que ve Studio. SUPUESTO (G-654); con sesión de UMS decide UMS.
  'connection.maintain': ANALYST_AND_OWNER,
  // Geografía, puertos y sus catálogos (esquemas de código y fuentes): `geo.read`.
  'geography.read': EVERY_AREA_READERS,
  // Configuración regional por país y monedas (API-MDM-006, D-070): dato de personalización, no un lugar.
  'regional.read': EVERY_AREA_READERS,
  // Tipos de operación, contenedores, clases IMO, tipos de carga y puertos e instituciones: `logistics.read`.
  'logistics.read': EVERY_AREA_READERS,
  'vessel.read': EVERY_AREA_READERS,
  'product.read': EVERY_AREA_READERS,
  // Servicios, categorías, unidades de medida y los catálogos tributarios (SC-03 y SC-04 se leen con `service.read`).
  'service.read': [...EVERY_AREA_READERS, SERVICE_OWNER],
  'tenant.read': EVERY_AREA_READERS,
  'organization.register': ORG_MAINTAINERS,
  'organization.rename': ORG_MAINTAINERS,
  'organization.suspend': OWNER,
  'organization.archive': OWNER,
  'identifier.add': ORG_MAINTAINERS,
  'identifier.expire': OWNER,
  'role.assign': ORG_MAINTAINERS,
  'role.terminate': OWNER,
  'establishment.maintain': ORG_MAINTAINERS,
  'establishment.close': OWNER,
  // Lugares y zonas de llenado del establecimiento (F-03 a F-11, PROP-MDM-005 §4.4, DA-06): `party.maintain`, también para
  // cerrar un lugar (decisión del propietario, 2026-11-04). Leerlos (F-01, F-02) es `party.read`, de todos: no figura aquí.
  'fillingSite.maintain': ORG_MAINTAINERS,
  'relationship.maintain': ORG_MAINTAINERS,
  // Contactos de la organización (P-26 a P-29, API-MDM-002 0.20.0, ADR-0294): leer es `party.read_contact` y mantener,
  // `party.maintain_contact`; ninguno lo incluye `party.read`. Son datos personales: el consultor y el integrador no ven la
  // pestaña. SUPUESTO hasta que UMS emita los permisos (G-622).
  'contact.read': ORG_MAINTAINERS,
  'contact.maintain': ORG_MAINTAINERS,
  // Como en los servicios: también quien mantiene la organización (decisión del propietario, 2026-10-27; G-536).
  'externalReference.maintain': ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'INTEGRADOR_ERP', ORG_MANAGER],
  // Alta, edición, desactivación y reactivación de tipos de rol (C-05 a C-08, D-046). SUPUESTO hasta que UMS
  // conceda el permiso (G-555, G-560).
  'roleType.maintain': ANALYST_AND_OWNER,
  // Alta, edición, desactivación y reactivación de sistemas externos (C-10 a C-13, `party.catalog_admin`, G-564):
  // mismo supuesto que los tipos de rol. Leer el catálogo (C-09, `party.read`) es de todos.
  'externalSystem.maintain': ANALYST_AND_OWNER,
  // Alta, edición, desactivación y reactivación de tipos de documento (esquemas de identificador, C-14 a C-17,
  // `party.catalog_admin`, 0.7.0): mismo supuesto. Leer el catálogo (C-01, `party.read`) es de todos.
  'identifierScheme.maintain': ANALYST_AND_OWNER,
  // Roles admitidos por extremo de cada tipo de relación (C-24 y C-25, `party.catalog_admin`, 0.21.0): mismo supuesto.
  // Sin este permiso la pantalla «Tipos de relación» no figura en el menú.
  'relationshipKind.maintain': ANALYST_AND_OWNER,
  // Catálogo de tipos de contacto (C-20 a C-23, `party.catalog_admin`, 0.20.0): mismo supuesto que los demás catálogos.
  // Sin este permiso la pantalla «Tipos de contacto» no figura en el menú.
  'contactType.maintain': ANALYST_AND_OWNER,
  // Unidades de negocio (PROP-MDM-006 §7, DA-10; SUPUESTO G-622). Leerlas (pestaña, BU-01, BU-06, C-27) es `party.read`, de
  // todos: no figura aquí. Asignar, editar y terminar es `party.maintain` (`businessUnit.assign`); el catálogo P-MDM-10,
  // `party.catalog_admin` (`businessUnit.maintain`), que sin el permiso no figura en el riel.
  'businessUnit.assign': ORG_MAINTAINERS,
  'businessUnit.maintain': ANALYST_AND_OWNER,
  // La correspondencia ANALISTA_DATOS_MAESTROS → ANALISTA_MDM y estos permisos siguen pendientes de ratificación (G-622).
  'geography.maintain': ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'RESPONSABLE_GEOGRAFIA'],
  // Permiso provisional para que el analista mantenga el árbol geográfico manual; G-622 sigue abierto.
  'geography.approve': ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'RESPONSABLE_GEOGRAFIA'],
  // Configuración regional por país (RS-03): permiso propio; quien aprueba en Geografía no la cambia por eso (D-070). El servidor exige
  // además el tenant interno (D-069).
  'regional.approve': ANALYST_AND_OWNER,
  // Puertos (UX-MDM-005 §2.2, SU-CEX-02): alta y corrección puntual (TL-02, TL-04) y decidir, aprobar o rechazar una
  // importación de UN/LOCODE (IM-05 a IM-07) son de `geo.approve` del responsable; el analista sube el lote y desactiva.
  'port.approve': ['RESPONSABLE_MDM', 'RESPONSABLE_GEOGRAFIA'],
  // Maestro de servicios (API-MDM-004 §8, SU-UI-SRV-02, G-680): `service.maintain` del analista, del responsable de MDM y
  // del responsable de servicios.
  'service.maintain': [...ANALYST_AND_OWNER, SERVICE_OWNER],
  // `service.approve` es del responsable de MDM y del responsable de servicios; también mantiene los catálogos tributarios
  // (SC-16 a SC-25). Lo propio se oculta y el servidor responde `403` a quien aprueba lo que pidió (G-680).
  'service.approve': [...OWNER, SERVICE_OWNER],
  // Categorías de servicio y unidades de medida (SC-07 a SC-10 y SC-12 a SC-15, API-MDM-004 0.13.0, D-996):
  // `service.catalog_admin` de la analista, del responsable de MDM y del responsable de servicios, como
  // `party.catalog_admin`. El consultor las lee. La aprobación de servicios sigue en `service.approve`.
  'serviceCatalog.maintain': [...ANALYST_AND_OWNER, SERVICE_OWNER],
  // Catálogos de operación logística (API-MDM-005 §6, SUPUESTO G-1019): alta, corrección, activación y desactivación.
  'logistics.maintain': ANALYST_AND_OWNER,
  // Validar un sembrado (su primera activación) lo hace el responsable de MDM (decisión del propietario, 2026-11-03).
  // El servidor aún no lo reserva (G-1019): la interfaz solo se lo ofrece a ese rol.
  'logistics.approve': OWNER,
  // Naves y productos (API-MDM-005 0.8.0 §3.12 y §3.13, organizacion_arch#ADR-0301 D9.2, `ums/mdm-suite.json`): recursos propios
  // `VESSEL` y `PRODUCT`. Mantener es del analista y del responsable; corregir el IMO (VS-07, `vessel.correct_identifier`, DA-5),
  // solo del responsable. SUPUESTO hasta que UMS registre los recursos (como el resto, G-622).
  'vessel.maintain': ANALYST_AND_OWNER,
  'vessel.correctIdentifier': OWNER,
  'product.maintain': ANALYST_AND_OWNER,
  // Tenant y sus sedes (API-MDM-001 1.0.0 §6, `ums/mdm-suite.json`): `tenant.maintain` del responsable de MDM; la analista y
  // el consultor tienen `tenant.read`. SUPUESTO hasta que UMS registre el recurso `TENANT` (como el resto, G-622).
  'tenant.maintain': OWNER,
  // Sedes propias del Tenant (T-14 a T-19, y decidir la propuesta de sedes): hoy el mismo permiso que el Tenant, así que los
  // mismos roles. Va aparte porque el manifiesto del prototipo de niveles de acceso (PADR-SSM-005, borrador) separa «Editar
  // sedes» (`BRANCHES_EDIT`) del resto: un rol propio del tenant puede editar sedes sin administrar el Tenant.
  'branch.maintain': OWNER,
};

/**
 * Leer un área (`party.read`, `service.read`…) es de todos los roles salvo el responsable de servicios (`SERVICE_OWNER`). Los
 * contactos tienen su propia lectura (`contact.read`).
 */
export function can(role: MdmRole, action: MdmAction): boolean {
  return GRANTS[action].includes(role);
}
