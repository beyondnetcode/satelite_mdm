import type { MdmAction } from '../domain/permissions.ts';
import { MDM_ROOT, ORGANIZATIONS_PATH, SERVICES_PATH, TENANTS_PATH } from './mdm-roots.ts';

type ReadAction = Extract<MdmAction, `${string}.read`>;

/**
 * Lectura que exige cada dirección de MDM, por su primer segmento bajo `/mdm` (el mismo `*.read` que pide el servidor a sus
 * `GET`). Una sola tabla para el riel y para las rutas: lo que el rol no lee ni figura en el menú ni se abre por la dirección.
 * Ocultar no es control de acceso: el servidor responde `403` igualmente (ADR-0165 P-SEC-01).
 */
const READ_BY_SEGMENT: Readonly<Record<string, ReadAction>> = {
  organizaciones: 'party.read',
  'tipos-de-rol': 'party.read',
  'sistemas-externos': 'party.read',
  'tipos-de-documento': 'party.read',
  'tipos-de-relacion': 'party.read',
  'tipos-de-contacto': 'party.read',
  'unidades-de-negocio': 'party.read',
  // Geografía, sus catálogos (esquemas de código y fuentes) y los puertos (UN/LOCODE): `geo.read`.
  geografia: 'geography.read',
  puertos: 'geography.read',
  'puertos-instituciones': 'logistics.read',
  'tipos-de-operacion': 'logistics.read',
  contenedores: 'logistics.read',
  'clases-imo': 'logistics.read',
  'tipos-de-carga': 'logistics.read',
  naves: 'vessel.read',
  productos: 'product.read',
  // Servicios y sus catálogos, también los tributarios, que el servidor lee con `service.read` (SC-03, SC-04, SC-17, SC-22).
  servicios: 'service.read',
  'categorias-de-servicio': 'service.read',
  'unidades-de-medida': 'service.read',
  'afectaciones-igv': 'service.read',
  detracciones: 'service.read',
  inquilinos: 'tenant.read',
};

/** La lectura que exige `pathname` (`/mdm/...`), o `null` si la dirección no es una pantalla conocida de MDM. */
function readActionOf(pathname: string): ReadAction | null {
  const prefix = `/${MDM_ROOT}/`;
  if (!pathname.startsWith(prefix)) return null;
  const segment = pathname.slice(prefix.length).split('/')[0] ?? '';
  return Object.hasOwn(READ_BY_SEGMENT, segment) ? (READ_BY_SEGMENT[segment] ?? null) : null;
}

/** ¿Puede el rol abrir `pathname`? Una dirección desconocida se deja pasar: la resuelve el 404 de MDM. */
export function canOpen(pathname: string, can: (action: MdmAction) => boolean): boolean {
  const action = readActionOf(pathname);
  return action === null || can(action);
}

/**
 * Pantalla de inicio del rol en MDM: «Organizaciones» (la entrada habitual) si lee partes; si no, «Servicios» (el responsable de
 * servicios, `SERVICE_OWNER` de `permissions.ts`). Quien solo lee el Tenant y sus sedes (un rol del acceso simulado del
 * prototipo, p. ej. «Analista de sedes») empieza en «Inquilinos». Sin ninguna lectura, «Servicios», que dirá «Sin acceso».
 */
export function mdmHomePath(can: (action: MdmAction) => boolean): string {
  if (can('party.read')) return ORGANIZATIONS_PATH;
  return !can('service.read') && can('tenant.read') ? TENANTS_PATH : SERVICES_PATH;
}
