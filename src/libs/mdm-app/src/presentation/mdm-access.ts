import type { MdmAction } from '../domain/permissions.ts';
import { CONNECTIONS_PATH, MDM_ROOT, ORGANIZATIONS_PATH, SERVICES_PATH, TENANTS_PATH } from './mdm-roots.ts';

type ReadAction = Extract<MdmAction, `${string}.read`>;

/**
 * Lectura que exige cada dirección de MDM, por su primer segmento bajo `/mdm` (o los dos primeros, si hay una entrada más específica; el mismo `*.read` que pide el servidor a sus
 * `GET`). Una sola tabla para el riel y para las rutas: lo que el rol no lee ni figura en el menú ni se abre por la dirección.
 * Ocultar no es control de acceso: el servidor responde `403` igualmente (ADR-0165 P-SEC-01).
 */
const READ_BY_SEGMENT: Readonly<Record<string, ReadAction>> = {
  'socios-de-negocio': 'party.read',
  // «Sitios» (API-MDM-007): `mdm-api` los protege con los permisos de los socios.
  sitios: 'party.read',
  // «Tipos de rol» y los demás catálogos de partes tienen su propia lectura: UMS los concede aparte (G-163 de SSM).
  'tipos-de-rol': 'roleType.read',
  'sistemas-externos': 'partyCatalog.read',
  'tipos-de-documento': 'partyCatalog.read',
  'tipos-de-relacion': 'partyCatalog.read',
  'tipos-de-contacto': 'partyCatalog.read',
  'unidades-de-negocio': 'partyCatalog.read',
  // Configuración (Studio, D-061): cada sección tiene su lectura; `configuracion` sola no es una pantalla, redirige.
  'configuracion/conexiones': 'connection.read',
  'configuracion/comunicacion': 'configuration.read',
  // Geografía, sus catálogos (esquemas de código y fuentes) y los puertos (UN/LOCODE): `geo.read`.
  geografia: 'geography.read',
  puertos: 'geography.read',
  // Configuración regional por país y monedas (API-MDM-006, D-070): lectura propia, aparte de Geografía.
  'configuracion-regional': 'regional.read',
  monedas: 'regional.read',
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
  const [segment = '', second] = pathname.slice(prefix.length).split('/');
  const key = second !== undefined && Object.hasOwn(READ_BY_SEGMENT, `${segment}/${second}`) ? `${segment}/${second}` : segment;
  return Object.hasOwn(READ_BY_SEGMENT, key) ? (READ_BY_SEGMENT[key] ?? null) : null;
}

/** ¿Puede el rol abrir `pathname`? Una dirección desconocida se deja pasar: la resuelve el 404 de MDM. */
export function canOpen(pathname: string, can: (action: MdmAction) => boolean): boolean {
  const action = readActionOf(pathname);
  return action === null || can(action);
}

/**
 * Secciones de la configuración de MDM (Studio, D-061), en el orden del riel. «Conexiones» es un prototipo: solo entra con la
 * misma condición que su ruta en `MdmRoutes`. «Comunicación y red» no es del tenant
 * (D-062) y la marca es de toda la suite: se administra en su Studio (D-063).
 */
export const CONFIGURATION_SECTIONS: readonly string[] =
  import.meta.env.DEV || import.meta.env.VITE_MDM_MOCK_ACCESS === 'true' ? [CONNECTIONS_PATH] : [];

/** La primera sección de la configuración que la persona puede abrir, o `null` si ninguna. */
export function configurationHomePath(can: (action: MdmAction) => boolean): string | null {
  return CONFIGURATION_SECTIONS.find((path) => canOpen(path, can)) ?? null;
}

/**
 * Pantalla de inicio del rol en MDM: «Organizaciones» (la entrada habitual) si lee partes; si no, «Servicios» (el responsable de
 * servicios, `SERVICE_OWNER` de `permissions.ts`). Quien solo lee los tenants empieza en «Inquilinos», si `mdm-api`
 * está detrás (`servesTenants`, D-084). Sin ninguna lectura, «Servicios», que dirá «Sin acceso».
 */
export function mdmHomePath(can: (action: MdmAction) => boolean, servesTenants: boolean): string {
  if (can('party.read')) return ORGANIZATIONS_PATH;
  return servesTenants && !can('service.read') && can('tenant.read') ? TENANTS_PATH : SERVICES_PATH;
}
