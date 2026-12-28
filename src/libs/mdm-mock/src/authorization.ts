import type { MdmRole } from '@mdm/contracts';

/**
 * Autorización del mock por operación de escritura. SUPUESTO (UX-MDM-001 §2.2, SU-MDM-02, G-314, G-536): el
 * contrato aún no tiene autorización —basta un portador válido— y reserva `403` `auth.forbidden` en cada
 * operación del OpenAPI. El mock aplica la matriz rol × acción supuesta para que la interfaz pinte el `403` que
 * dará el servidor: ocultar una acción en la interfaz no es control de acceso (ADR-0165 P-SEC-01). Sin rol (las
 * pruebas del propio mock) se comporta como el contrato de hoy y no comprueba nada.
 */
export const MOCK_WRITE_OPERATIONS = [
  'P-02',
  'P-04',
  'P-05',
  'P-06',
  'P-07',
  'P-09',
  'P-10',
  'P-12',
  'P-13',
  'P-14',
  'P-15',
  'P-18',
  'P-19',
  'P-20',
  'P-21',
  'P-22',
  'P-24',
  'R-02',
  'R-04',
  'X-02',
  'X-04',
  'C-05',
  'C-06',
  'C-07',
  'C-08',
  'C-10',
  'C-11',
  'C-12',
  'C-13',
  'C-14',
  'C-15',
  'C-16',
  'C-17',
  'C-24',
  'P-27',
  'P-28',
  'P-29',
  'P-30',
  'P-31',
  'C-20',
  'C-21',
  'C-22',
  'C-23',
  'F-03',
  'F-04',
  'F-05',
  'F-06',
  'F-07',
  'F-08',
  'F-09',
  'LO-02',
  'LO-04',
  'LO-05',
  'LO-06',
  'LO-07',
  'LO-08',
  'F-10',
  'F-11',
  'C-28',
  'C-29',
  'C-30',
  'C-31',
  'BU-03',
  'BU-04',
  'BU-05',
  'CO-02',
  'CO-04',
  'CO-06',
  'RS-03',
  'PL-03',
  'PL-05',
  'PL-07',
  'PL-08',
  'PL-09',
  'PL-10',
  'PL-12',
  'PL-13',
  'CD-02',
  'CD-03',
  'CR-02',
  'CR-04',
  'TL-05',
  'TL-02',
  'TL-04',
  'SU-02',
  'SU-04',
  'SU-05',
  'SU-07',
  'SU-08',
  'PZ-02',
  'PZ-04',
  'PZ-05',
  'IM-02',
  'IM-05',
  'IM-06',
  'IM-07',
  'SC-02',
  'SC-04',
  'SC-05',
  'SC-06',
  'SL-02',
  'SL-04',
  'S-02',
  'S-04',
  'S-05',
  'S-06',
  'S-07',
  'S-08',
  'S-09',
  'S-10',
  'S-11',
  'S-12',
  'S-13',
  'S-14',
  'S-15',
  'S-16',
  'S-17',
  'S-18',
  'S-19',
  'S-20',
  'S-23',
  'S-24',
  'S-26',
  'S-27',
  'SC-07',
  'SC-08',
  'SC-09',
  'SC-10',
  'SC-12',
  'SC-13',
  'SC-14',
  'SC-15',
  'SC-16',
  'SC-18',
  'SC-19',
  'SC-20',
  'SC-21',
  'SC-23',
  'SC-24',
  'SC-25',
  'OT-02',
  'OT-04',
  'OT-05',
  'OT-06',
  'RG-02',
  'RG-04',
  'RG-05',
  'RG-06',
  'CT-02',
  'CT-04',
  'CT-05',
  'CT-06',
  'CZ-02',
  'CZ-04',
  'CZ-05',
  'CZ-06',
  'CX-02',
  'CX-04',
  'CX-05',
  'CX-06',
  'PT-02',
  'PT-04',
  'PT-05',
  'PT-06',
  'ST-02',
  'ST-04',
  'ST-05',
  'ST-06',
  'DG-03',
  'DG-04',
  'DG-05',
  'DD-02',
  'DD-04',
  'DD-05',
  'DD-06',
  'DI-01',
  'DI-02',
  'DI-03',
  'PI-02',
  'PI-04',
  'PI-05',
  'PI-06',
  'PI-07',
  'VS-02',
  'VS-04',
  'VS-05',
  'VS-06',
  'VS-07',
  'PD-02',
  'PD-04',
  'PD-05',
  'PD-06',
  'T-02',
  'T-04',
  'T-05',
  'T-06',
  'T-07',
  'T-08',
  'T-09',
  'T-10',
  'T-11',
  'T-14',
  'T-16',
  'T-17',
  'T-18',
  'T-19',
] as const;
export type MockWriteOperation = (typeof MOCK_WRITE_OPERATIONS)[number];

const ANALYST_AND_OWNER: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'];
const OWNER: readonly MdmRole[] = ['RESPONSABLE_MDM'];
/**
 * Vincular y desvincular referencias externas (X-02, X-04): el integrador del ERP y, como en los servicios (S-23,
 * S-24), quien mantiene la organización (decisión del propietario, 2026-10-27; SU-MDM-02, G-536).
 */
const REFERENCE_MAINTAINERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'INTEGRADOR_ERP'];
const GEO_MAINTAINERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'RESPONSABLE_GEOGRAFIA'];
const GEO_APPROVERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'RESPONSABLE_GEOGRAFIA'];
/**
 * Puertos e importaciones (UX-MDM-005 §2.2, SU-CEX-02, G-622): el alta y la corrección puntual de un puerto (TL-02, TL-04)
 * y la decisión, la aprobación y el rechazo de un lote (IM-05 a IM-07) son de `geo.approve` del responsable; a diferencia
 * del árbol manual (G-622), el analista no aprueba lo que llega de UNECE.
 */
const TRADE_APPROVERS: readonly MdmRole[] = ['RESPONSABLE_MDM', 'RESPONSABLE_GEOGRAFIA'];

/**
 * Maestro de servicios (API-MDM-004 §8, `ums/mdm-suite.json`). `service.maintain`: analista, responsable de MDM y
 * responsable de servicios (`RESPONSABLE_SERVICIOS`, `silvia.rengifo` en las cuentas de prueba). `service.approve`: el
 * responsable de MDM y el responsable de servicios. La analista pide la activación y la responsable de MDM (`carmen.rios`)
 * o la de servicios la aprueba; la regla del segundo usuario la comprueba la escritura (`service.activation.self_approval`).
 */
export const SERVICE_MAINTAINERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'RESPONSABLE_SERVICIOS'];
export const SERVICE_APPROVERS: readonly MdmRole[] = ['RESPONSABLE_MDM', 'RESPONSABLE_SERVICIOS'];
/**
 * Categorías y unidades de medida (SC-07 a SC-10 y SC-12 a SC-15, API-MDM-004 0.13.0, D-996): `service.catalog_admin`, que
 * el manifiesto de UMS concede a la analista, al responsable de MDM y al responsable de servicios; el consultor solo lee. Es el
 * patrón de `party.catalog_admin`; la aprobación de servicios sigue en `service.approve`.
 */
export const SERVICE_CATALOG_ADMINS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM', 'RESPONSABLE_SERVICIOS'];
/** Operaciones M/A (§3): mantener o aprobar; tras la activación, la escritura exige además aprobar. */
/**
 * Catálogos de operación logística (API-MDM-005 §6): `logistics.maintain` del analista y del responsable de MDM
 * (SUPUESTO, G-1019). Reservar al responsable la primera activación de un sembrado depende de esos roles: el servidor
 * aún no lo hace y el simulador tampoco; solo la interfaz lo ofrece a ese rol (§2).
 */
const LOGISTICS_MAINTAINERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'];
const SERVICE_MAINTAIN_OR_APPROVE: readonly MdmRole[] = [...new Set([...SERVICE_MAINTAINERS, ...SERVICE_APPROVERS])];
/**
 * Tenant y sus sedes (API-MDM-001 1.0.0 §6, T-02 a T-19): `tenant.maintain` es del responsable de MDM; la analista y el
 * consultor solo tienen `tenant.read` (`ums/mdm-suite.json`, SUPUESTO hasta que UMS registre el recurso `TENANT`).
 */
export const TENANT_MAINTAINERS: readonly MdmRole[] = ['RESPONSABLE_MDM'];

/**
 * Contactos de la organización (API-MDM-002 §8.1, ADR-0294 D4.1): la lista (P-26) es `party.read`, pero el detalle personal
 * exige `party.read_contact` (sin él se omite); escribir (P-27 a P-29) es `party.maintain_contact`. Ninguno lo incluye
 * `party.read`: el consultor y el integrador no ven datos de contacto. SUPUESTO hasta que UMS emita los permisos (G-622).
 */
export const CONTACT_READERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'];
const CONTACT_MAINTAINERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'];
/**
 * Lugares y zonas de llenado (F-03 a F-11, PROP-MDM-005 §4.4, DA-06): `party.maintain`, el analista y el responsable de
 * MDM, también para cerrar. Leer (F-01, F-02, F-12 a F-14) es `party.read`, de todos. SUPUESTO hasta que UMS emita los
 * permisos (G-622).
 */
const FILLING_SITE_MAINTAINERS: readonly MdmRole[] = ['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'];

const GRANTS: Readonly<Record<MockWriteOperation, readonly MdmRole[]>> = {
  'P-02': ANALYST_AND_OWNER,
  'P-04': ANALYST_AND_OWNER,
  'P-05': OWNER,
  'P-06': OWNER,
  'P-07': OWNER,
  'P-09': ANALYST_AND_OWNER,
  'P-10': OWNER,
  'P-12': ANALYST_AND_OWNER,
  'P-13': ANALYST_AND_OWNER,
  'P-14': ANALYST_AND_OWNER,
  'P-15': OWNER,
  'P-18': ANALYST_AND_OWNER,
  'P-19': ANALYST_AND_OWNER,
  'P-20': ANALYST_AND_OWNER,
  'P-21': ANALYST_AND_OWNER,
  'P-22': OWNER,
  // Enlace masivo de sedes sin lugar (0.9.0): `party.catalog_admin` y `party.maintain` (mismo supuesto que el catálogo).
  'P-24': ANALYST_AND_OWNER,
  'R-02': ANALYST_AND_OWNER,
  'R-04': ANALYST_AND_OWNER,
  'X-02': REFERENCE_MAINTAINERS,
  'X-04': REFERENCE_MAINTAINERS,
  // Mantenimiento del catálogo de tipos de rol (D-046): SUPUESTO hasta que UMS conceda el permiso (G-555, G-560).
  'C-05': ANALYST_AND_OWNER,
  'C-06': ANALYST_AND_OWNER,
  'C-07': ANALYST_AND_OWNER,
  'C-08': ANALYST_AND_OWNER,
  // Catálogo de sistemas externos (`party.catalog_admin`, G-564): mismo supuesto que los tipos de rol.
  'C-10': ANALYST_AND_OWNER,
  'C-11': ANALYST_AND_OWNER,
  'C-12': ANALYST_AND_OWNER,
  'C-13': ANALYST_AND_OWNER,
  'C-14': ANALYST_AND_OWNER,
  'C-15': ANALYST_AND_OWNER,
  'C-16': ANALYST_AND_OWNER,
  'C-17': ANALYST_AND_OWNER,
  // Regla de roles de los tipos de relación (0.21.0, `party.catalog_admin`): mismo supuesto que los demás catálogos.
  'C-24': ANALYST_AND_OWNER,
  // Contactos de la organización (0.20.0, `party.maintain_contact`) y su catálogo (`party.catalog_admin`): SUPUESTO (§8.1,
  // G-622), el analista y el responsable de MDM, como el resto de la Party.
  'P-27': CONTACT_MAINTAINERS,
  'P-28': CONTACT_MAINTAINERS,
  'P-29': CONTACT_MAINTAINERS,
  // 0.33.0 (D-074): clasificar es mantener la organización, como P-04.
  'P-30': ANALYST_AND_OWNER,
  'P-31': ANALYST_AND_OWNER,
  'C-20': ANALYST_AND_OWNER,
  'C-21': ANALYST_AND_OWNER,
  'C-22': ANALYST_AND_OWNER,
  'C-23': ANALYST_AND_OWNER,
  'F-03': FILLING_SITE_MAINTAINERS,
  'F-04': FILLING_SITE_MAINTAINERS,
  'F-05': FILLING_SITE_MAINTAINERS,
  'F-06': FILLING_SITE_MAINTAINERS,
  'F-07': FILLING_SITE_MAINTAINERS,
  'F-08': FILLING_SITE_MAINTAINERS,
  'F-09': FILLING_SITE_MAINTAINERS,
  'F-10': FILLING_SITE_MAINTAINERS,
  // Ubicaciones (API-MDM-007): los permisos de Organización, como abrir y desactivar un establecimiento.
  'LO-02': ANALYST_AND_OWNER,
  'LO-04': ANALYST_AND_OWNER,
  'LO-05': ANALYST_AND_OWNER,
  'LO-06': ANALYST_AND_OWNER,
  'LO-07': ANALYST_AND_OWNER,
  'LO-08': ANALYST_AND_OWNER,
  'F-11': FILLING_SITE_MAINTAINERS,
  // Unidades de negocio (PROP-MDM-006 §7, SUPUESTO G-622): el catálogo es `party.catalog_admin` (y `party.maintain` para pasar
  // el gateway); asignar, editar y terminar, `party.maintain` (DA-10). Hoy los tienen el analista y el responsable de MDM.
  'C-28': ANALYST_AND_OWNER,
  'C-29': ANALYST_AND_OWNER,
  'C-30': ANALYST_AND_OWNER,
  'C-31': ANALYST_AND_OWNER,
  'BU-03': ANALYST_AND_OWNER,
  'BU-04': ANALYST_AND_OWNER,
  'BU-05': ANALYST_AND_OWNER,
  'CO-02': GEO_APPROVERS,
  // Nombre del país y catálogos de esquemas y fuentes (CO-04, SC-02 a SC-06, SL-02 y SL-04): `geo.approve` (§8.2), con el
  // mismo supuesto provisional que el árbol manual (G-622).
  'CO-04': GEO_APPROVERS,
  'CO-06': GEO_APPROVERS,
  // Configuración regional por país (API-MDM-006, D-070): permiso propio, no el de Geografía.
  'RS-03': ANALYST_AND_OWNER,
  'PL-03': GEO_MAINTAINERS,
  'PL-05': GEO_MAINTAINERS,
  'PL-07': GEO_MAINTAINERS,
  'PL-08': GEO_MAINTAINERS,
  'PL-09': GEO_MAINTAINERS,
  'PL-10': GEO_MAINTAINERS,
  'PL-12': GEO_APPROVERS,
  'PL-13': GEO_MAINTAINERS,
  'CD-02': GEO_MAINTAINERS,
  'CD-03': GEO_APPROVERS,
  'CR-02': GEO_MAINTAINERS,
  'CR-04': GEO_MAINTAINERS,
  'TL-05': GEO_MAINTAINERS,
  'TL-02': TRADE_APPROVERS,
  'TL-04': TRADE_APPROVERS,
  // Sucesiones (0.20.0): proponer es de quien mantiene y decidir de quien aprueba, nunca la misma persona. Decidir sobre una dirección
  // propia (SU-07) es de quien mantiene los socios del tenant.
  'SU-02': GEO_MAINTAINERS,
  'SU-04': GEO_APPROVERS,
  'SU-05': GEO_APPROVERS,
  'SU-07': ANALYST_AND_OWNER,
  'SU-08': GEO_APPROVERS,
  'PZ-02': GEO_MAINTAINERS,
  'PZ-04': GEO_MAINTAINERS,
  'PZ-05': GEO_MAINTAINERS,
  'IM-02': GEO_MAINTAINERS,
  'IM-05': TRADE_APPROVERS,
  'IM-06': TRADE_APPROVERS,
  'IM-07': TRADE_APPROVERS,
  'SC-02': GEO_APPROVERS,
  'SC-04': GEO_APPROVERS,
  'SC-05': GEO_APPROVERS,
  'SC-06': GEO_APPROVERS,
  'SL-02': GEO_APPROVERS,
  'SL-04': GEO_APPROVERS,
  'S-02': SERVICE_MAINTAINERS,
  'S-04': SERVICE_MAINTAINERS,
  'S-05': SERVICE_MAINTAINERS,
  'S-06': SERVICE_MAINTAINERS,
  'S-07': SERVICE_MAINTAINERS,
  'S-08': SERVICE_APPROVERS,
  'S-09': SERVICE_APPROVERS,
  'S-10': SERVICE_APPROVERS,
  'S-11': SERVICE_APPROVERS,
  'S-12': SERVICE_APPROVERS,
  'S-13': SERVICE_MAINTAIN_OR_APPROVE,
  'S-14': SERVICE_MAINTAIN_OR_APPROVE,
  'S-15': SERVICE_MAINTAIN_OR_APPROVE,
  'S-16': SERVICE_APPROVERS,
  'S-17': SERVICE_APPROVERS,
  'S-18': SERVICE_MAINTAIN_OR_APPROVE,
  'S-19': SERVICE_MAINTAIN_OR_APPROVE,
  'S-20': SERVICE_MAINTAINERS,
  'S-23': SERVICE_MAINTAINERS,
  'S-24': SERVICE_MAINTAINERS,
  // Asociación del uso con empresa y unidad (0.12.0, `organizacion_arch#ADR-0296` D1.4): `service.approve` en todo estado del
  // servicio (decisión del propietario del 2026-11-06, D-976).
  'S-26': SERVICE_APPROVERS,
  'S-27': SERVICE_APPROVERS,
  // Categorías y unidades de medida (SC-07 a SC-15, API-MDM-004 0.13.0, D-996): escribirlas exige `service.catalog_admin`.
  'SC-07': SERVICE_CATALOG_ADMINS,
  'SC-08': SERVICE_CATALOG_ADMINS,
  'SC-09': SERVICE_CATALOG_ADMINS,
  'SC-10': SERVICE_CATALOG_ADMINS,
  'SC-12': SERVICE_CATALOG_ADMINS,
  'SC-13': SERVICE_CATALOG_ADMINS,
  'SC-14': SERVICE_CATALOG_ADMINS,
  'SC-15': SERVICE_CATALOG_ADMINS,
  // Catálogos tributarios (API-MDM-004 0.10.0 §3.10): `service.approve` (PROPUESTA SU-API-SRV-12); D-996 no los cambia.
  'SC-16': SERVICE_APPROVERS,
  'SC-18': SERVICE_APPROVERS,
  'SC-19': SERVICE_APPROVERS,
  'SC-20': SERVICE_APPROVERS,
  'SC-21': SERVICE_APPROVERS,
  'SC-23': SERVICE_APPROVERS,
  'SC-24': SERVICE_APPROVERS,
  'SC-25': SERVICE_APPROVERS,
  'OT-02': LOGISTICS_MAINTAINERS,
  'OT-04': LOGISTICS_MAINTAINERS,
  'OT-05': LOGISTICS_MAINTAINERS,
  'OT-06': LOGISTICS_MAINTAINERS,
  'RG-02': LOGISTICS_MAINTAINERS,
  'RG-04': LOGISTICS_MAINTAINERS,
  'RG-05': LOGISTICS_MAINTAINERS,
  'RG-06': LOGISTICS_MAINTAINERS,
  'CT-02': LOGISTICS_MAINTAINERS,
  'CT-04': LOGISTICS_MAINTAINERS,
  'CT-05': LOGISTICS_MAINTAINERS,
  'CT-06': LOGISTICS_MAINTAINERS,
  'CZ-02': LOGISTICS_MAINTAINERS,
  'CZ-04': LOGISTICS_MAINTAINERS,
  'CZ-05': LOGISTICS_MAINTAINERS,
  'CZ-06': LOGISTICS_MAINTAINERS,
  'CX-02': LOGISTICS_MAINTAINERS,
  'CX-04': LOGISTICS_MAINTAINERS,
  'CX-05': LOGISTICS_MAINTAINERS,
  'CX-06': LOGISTICS_MAINTAINERS,
  'PT-02': LOGISTICS_MAINTAINERS,
  'PT-04': LOGISTICS_MAINTAINERS,
  'PT-05': LOGISTICS_MAINTAINERS,
  'PT-06': LOGISTICS_MAINTAINERS,
  'ST-02': LOGISTICS_MAINTAINERS,
  'ST-04': LOGISTICS_MAINTAINERS,
  'ST-05': LOGISTICS_MAINTAINERS,
  'ST-06': LOGISTICS_MAINTAINERS,
  'DG-03': LOGISTICS_MAINTAINERS,
  'DG-04': LOGISTICS_MAINTAINERS,
  'DG-05': LOGISTICS_MAINTAINERS,
  'DD-02': LOGISTICS_MAINTAINERS,
  'DD-04': LOGISTICS_MAINTAINERS,
  'DD-05': LOGISTICS_MAINTAINERS,
  'DD-06': LOGISTICS_MAINTAINERS,
  'DI-01': LOGISTICS_MAINTAINERS,
  'DI-02': LOGISTICS_MAINTAINERS,
  'DI-03': LOGISTICS_MAINTAINERS,
  // Asociaciones puerto ↔ institución portuaria (PROP-MDM-008 §4): `logistics.maintain`, como los demás catálogos de logística.
  'PI-02': LOGISTICS_MAINTAINERS,
  'PI-04': LOGISTICS_MAINTAINERS,
  'PI-05': LOGISTICS_MAINTAINERS,
  'PI-06': LOGISTICS_MAINTAINERS,
  'PI-07': LOGISTICS_MAINTAINERS,
  // Naves y productos (API-MDM-005 0.8.0 §6, DA-7): `vessel.maintain` y `product.maintain` del analista y del responsable; la
  // corrección del IMO (VS-07, `vessel.correct_identifier`), solo del Responsable de MDM (DA-5).
  'VS-02': LOGISTICS_MAINTAINERS,
  'VS-04': LOGISTICS_MAINTAINERS,
  'VS-05': LOGISTICS_MAINTAINERS,
  'VS-06': LOGISTICS_MAINTAINERS,
  'VS-07': OWNER,
  'PD-02': LOGISTICS_MAINTAINERS,
  'PD-04': LOGISTICS_MAINTAINERS,
  'PD-05': LOGISTICS_MAINTAINERS,
  'PD-06': LOGISTICS_MAINTAINERS,
  'T-02': TENANT_MAINTAINERS,
  'T-04': TENANT_MAINTAINERS,
  'T-05': TENANT_MAINTAINERS,
  'T-06': TENANT_MAINTAINERS,
  'T-07': TENANT_MAINTAINERS,
  'T-08': TENANT_MAINTAINERS,
  'T-09': TENANT_MAINTAINERS,
  'T-10': TENANT_MAINTAINERS,
  'T-11': TENANT_MAINTAINERS,
  'T-14': TENANT_MAINTAINERS,
  'T-16': TENANT_MAINTAINERS,
  'T-17': TENANT_MAINTAINERS,
  'T-18': TENANT_MAINTAINERS,
  'T-19': TENANT_MAINTAINERS,
};

/** ¿Tiene el portador `service.approve`? Sin rol (pruebas del propio mock), sí. */
/** `logistics.approve` (D-1062): validar lo sembrado, del responsable de MDM; sin rol no se comprueba. */
export function canValidateSeeded(role: MdmRole | null): boolean {
  return role === null || role === 'RESPONSABLE_MDM';
}

export function canApproveServices(role: MdmRole | null): boolean {
  return role === null || SERVICE_APPROVERS.includes(role);
}

/** ¿Puede el rol ejecutar la operación? Sin rol no se comprueba (contrato vigente, §8). */
export function isGranted(role: MdmRole | null, operation: MockWriteOperation): boolean {
  return role === null || GRANTS[operation].includes(role);
}

/** ¿Ve el portador el detalle personal de los contactos (P-26, `party.read_contact`)? Sin rol (pruebas del propio mock), sí. */
export function canReadContacts(role: MdmRole | null): boolean {
  return role === null || CONTACT_READERS.includes(role);
}
