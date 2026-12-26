/** Raíz de dirección de MDM (D-026, SU-MDM-13): el anfitrión la monta con `/*`. Son URLs y van en español. */
export const MDM_ROOT = 'mdm';

export const MDM_ROUTE_ROOTS: readonly string[] = [MDM_ROOT];

/** Base del gateway único para MDM (ADR-0246 D4; PROPUESTA G-977): `/api/mdm`, ruta del mismo origen; el remote la declara y el manifiesto debe coincidir. */
export const MDM_BFF_BASE = '/api/mdm';

export const ORGANIZATIONS_PATH = `/${MDM_ROOT}/socios-de-negocio`;
export const NEW_ORGANIZATION_PATH = `${ORGANIZATIONS_PATH}/nuevo`;

/** P-MDM-04 «Tipos de rol» (D-046). */
export const ROLE_TYPES_PATH = `/${MDM_ROOT}/tipos-de-rol`;

/** P-MDM-05 «Sistemas externos» (G-564). */
export const EXTERNAL_SYSTEMS_PATH = `/${MDM_ROOT}/sistemas-externos`;

/** P-MDM-06 «Tipos de documento» (esquemas de identificador, 0.7.0). */
export const IDENTIFIER_SCHEMES_PATH = `/${MDM_ROOT}/tipos-de-documento`;

/** P-MDM-07 «Tipos de relación» (0.21.0, D-971): roles admitidos por extremo; solo con `party.catalog_admin`. */
export const RELATIONSHIP_KINDS_PATH = `/${MDM_ROOT}/tipos-de-relacion`;

/** P-MDM-09 «Tipos de contacto» (API-MDM-002 0.20.0 §3.11): solo con `party.catalog_admin`. */
export const CONTACT_TYPES_PATH = `/${MDM_ROOT}/tipos-de-contacto`;

/** P-MDM-10 «Unidades de negocio» (PROP-MDM-006 §9.3): solo con `businessUnit.maintain` (`party.catalog_admin`). */
export const BUSINESS_UNITS_PATH = `/${MDM_ROOT}/unidades-de-negocio`;

/** P-SRV-01 «Servicios» (UI-MDM-003 §1, D-058). */
export const SERVICES_PATH = `/${MDM_ROOT}/servicios`;
export const NEW_SERVICE_PATH = `${SERVICES_PATH}/nuevo`;

/** P-SRV-04 «Categorías de servicio» (UI-MDM-003 §6): mantenimiento de SC-01. */
export const SERVICE_CATEGORIES_PATH = `/${MDM_ROOT}/categorias-de-servicio`;

/** P-SRV-05 «Unidades de medida» (UI-MDM-003 §6): mantenimiento de SC-02. */
export const UNITS_OF_MEASURE_PATH = `/${MDM_ROOT}/unidades-de-medida`;

/** «Configuración regional» por país (D-070): moneda, hora, formato y medidas que se proponen en cada país. No es Geografía. */
export const COUNTRY_SETTINGS_PATH = `/${MDM_ROOT}/configuracion-regional`;

/** «Monedas» (D-068): el catálogo ISO 4217 con que cada país declara las suyas. */
export const CURRENCIES_PATH = `/${MDM_ROOT}/monedas`;

/** P-SRV-06 «Afectaciones IGV» y P-SRV-07 «Detracciones» (UI-MDM-003 §7, API-MDM-004 0.10.0 §3.10). */
export const TAX_AFFECTATION_TYPES_PATH = `/${MDM_ROOT}/afectaciones-igv`;
export const DETRACTION_CODES_PATH = `/${MDM_ROOT}/detracciones`;

/** P-CEX-01 «Tipos de operación» (UX-MDM-005 §4.1): la pestaña «Regímenes» (P-CEX-02) vive en la dirección. */
export const OPERATION_TYPES_PATH = `/${MDM_ROOT}/tipos-de-operacion`;
export const OPERATION_REGIMES_PATH = `${OPERATION_TYPES_PATH}/regimenes`;

/** P-CEX-01 filtrado por un régimen (US-CEX-005: enlace desde el `409` `logistics.regime_has_active_types`). */
export function operationTypesByRegimePath(regimeCode: string): string {
  return `${OPERATION_TYPES_PATH}?${new URLSearchParams({ regimen: regimeCode }).toString()}`;
}

/** P-CEX-03 «Contenedores» (UX-MDM-005 §4.1, direcciones fijadas por el propietario): cada pestaña tiene la suya. */
export const CONTAINERS_PATH = `/${MDM_ROOT}/contenedores`;
export const CONTAINER_TYPES_PATH = `${CONTAINERS_PATH}/tipos`;
export const CONTAINER_SIZES_PATH = `${CONTAINERS_PATH}/tamanos`;
export const CONTAINER_TECHNOLOGIES_PATH = `${CONTAINERS_PATH}/tecnologias`;

/** «Tipos de carga» (API-MDM-005 0.7.0 §3.10 y §3.11, propuesta): pestañas «Tipos de producto» y «Tipos de embarque». */
export const CARGO_TYPES_PATH = `/${MDM_ROOT}/tipos-de-carga`;
export const PRODUCT_TYPES_PATH = `${CARGO_TYPES_PATH}/productos`;
export const SHIPMENT_TYPES_PATH = `${CARGO_TYPES_PATH}/embarques`;

/** «Clases IMO» (API-MDM-005 0.6.0 §3.7 y §3.8): pestañas «Categorías» e «IMO», cada una con su dirección. */
export const DANGEROUS_GOODS_PATH = `/${MDM_ROOT}/clases-imo`;
export const DANGEROUS_GOODS_CLASSES_PATH = `${DANGEROUS_GOODS_PATH}/categorias`;
export const DANGEROUS_GOODS_DIVISIONS_PATH = `${DANGEROUS_GOODS_PATH}/imo`;

/** Parámetro de la pestaña «IMO» con la categoría del filtro (enlace desde «Categorías»). */
export const DANGEROUS_GOODS_CLASS_PARAM = 'categoria';

export function dangerousGoodsDivisionsByClassPath(classCode: string): string {
  return `${DANGEROUS_GOODS_DIVISIONS_PATH}?${new URLSearchParams({ [DANGEROUS_GOODS_CLASS_PARAM]: classCode }).toString()}`;
}

/**
 * Clave de pantalla del marco (`SystemFrame.screenKey`): el foco pasa a `<main>` al cambiar de pantalla, no al cambiar
 * de pestaña dentro de la misma. Las pestañas de «Tipos de operación», «Contenedores» y «Clases IMO» van en la
 * dirección y comparten pantalla.
 */
export function mdmScreenKey(pathname: string): string {
  if (pathname === OPERATION_REGIMES_PATH) return OPERATION_TYPES_PATH;
  // La pestaña «Sedes» de la ficha del Tenant comparte pantalla con «Datos».
  if (pathname.startsWith(`${TENANTS_PATH}/`) && pathname.endsWith('/sedes')) return pathname.slice(0, -'/sedes'.length);
  if (pathname.startsWith(`${DANGEROUS_GOODS_PATH}/`)) return DANGEROUS_GOODS_PATH;
  if (pathname.startsWith(`${CARGO_TYPES_PATH}/`)) return CARGO_TYPES_PATH;
  return pathname.startsWith(`${CONTAINERS_PATH}/`) ? CONTAINERS_PATH : pathname;
}

/** Pestañas de la ficha del servicio: forman parte de la URL (`/mdm/servicios/{id}/{pestaña}`). */
export const SERVICE_TABS = ['datos', 'usos', 'unidades', 'referencias', 'historial'] as const;
export type ServiceTab = (typeof SERVICE_TABS)[number];

export function servicePath(serviceId: string, tab: ServiceTab = 'datos'): string {
  const base = `${SERVICES_PATH}/${encodeURIComponent(serviceId)}`;
  return tab === 'datos' ? base : `${base}/${tab}`;
}

/**
 * P-CEX-05 «Puertos» (UX-MDM-005 §4.1, grupo Ubicaciones; SU-CEX-17): la búsqueda, la ficha por UN/LOCODE y las
 * importaciones de UN/LOCODE con su revisión. `importaciones` no choca con un UN/LOCODE: todos tienen cinco caracteres.
 */
export const PORTS_PATH = `/${MDM_ROOT}/puertos`;
export const PORT_IMPORTS_PATH = `${PORTS_PATH}/importaciones`;

export function portPath(unLocode: string): string {
  return `${PORTS_PATH}/${encodeURIComponent(unLocode)}`;
}

export function portImportPath(importId: string): string {
  return `${PORT_IMPORTS_PATH}/${encodeURIComponent(importId)}`;
}

/**
 * «Puertos e instituciones» (PROP-MDM-008 §6, grupo Ubicaciones tras «Puertos»): qué institución portuaria opera cada puerto.
 * Ruta propia, no bajo `puertos/`: allí el segundo segmento es un UN/LOCODE.
 */
export const PORT_INSTITUTIONS_PATH = `/${MDM_ROOT}/puertos-instituciones`;

/**
 * «Naves» y «Productos» (API-MDM-005 0.8.0 §3.12 y §3.13, PROP-MDM-009 §9.1, grupo Comercio exterior tras «Tipos de carga»): el
 * listado abre vacío y filtra (ADR-0283); la ficha, el alta y la edición son hojas sobre la lista.
 */
export const VESSELS_PATH = `/${MDM_ROOT}/naves`;
export const PRODUCTS_PATH = `/${MDM_ROOT}/productos`;

/** «Sitios» (API-MDM-007): almacenes, plantas, patios… registrados una vez y usados por varios socios. */
export const SITE_LOCATIONS_PATH = `/${MDM_ROOT}/sitios`;

/** «Sitios» buscando uno por su código. */
export function siteLocationsPath(code: string): string {
  return `${SITE_LOCATIONS_PATH}?${new URLSearchParams({ q: code }).toString()}`;
}

/** Explorador del catálogo geográfico (API-MDM-003). */
export const GEOGRAPHY_PATH = `/${MDM_ROOT}/geografia`;

export function placePath(placeId: string): string {
  return `${GEOGRAPHY_PATH}/lugares/${encodeURIComponent(placeId)}`;
}

export function countryPath(countryCode: string): string {
  return `${GEOGRAPHY_PATH}/paises/${encodeURIComponent(countryCode)}`;
}

/** «Sucesiones» y «Zonas postales» (API-MDM-003 0.20.0, D-079): se abren desde Geografía, sin entrada en el menú. */
export const SUCCESSIONS_PATH = `${GEOGRAPHY_PATH}/sucesiones`;

export function successionPath(successionId: string): string {
  return `${SUCCESSIONS_PATH}/${encodeURIComponent(successionId)}`;
}

export const POSTAL_ZONES_PATH = `${GEOGRAPHY_PATH}/zonas-postales`;

/** P-GEO-14 «Esquemas de código» (UX-MDM-002 §5.13): destino propio del grupo «Ubicaciones», bajo Geografía. */
export const CODE_SCHEMES_PATH = `${GEOGRAPHY_PATH}/esquemas-de-codigo`;

export function codeSchemePath(schemeCode: string): string {
  return `${CODE_SCHEMES_PATH}/${encodeURIComponent(schemeCode)}`;
}

/** P-GEO-15 «Fuentes y licencias» (UX-MDM-002 §5.14): destino propio del grupo «Ubicaciones», bajo Geografía. */
export const GEO_SOURCES_PATH = `${GEOGRAPHY_PATH}/fuentes`;

export function geoSourcePath(sourceCode: string): string {
  return `${GEO_SOURCES_PATH}/${encodeURIComponent(sourceCode)}`;
}

export function organizationPath(partyId: string): string {
  return `${ORGANIZATIONS_PATH}/${encodeURIComponent(partyId)}`;
}

/** Los establecimientos de la organización, en su ficha (`?seccion=`): ahí se editan las sedes de un Tenant vinculado. */
export function organizationEstablishmentsPath(partyId: string): string {
  return `${organizationPath(partyId)}?seccion=establecimientos`;
}

/** «Inquilinos» (API-MDM-001 1.0.0, ADR-0270): el Tenant y sus sedes. Sin entrada en el menú: es de la plataforma, no del tenant (D-064). */
export const TENANTS_PATH = `/${MDM_ROOT}/inquilinos`;

/** Entrada de la configuración de MDM (Studio, D-061): lleva a la primera sección que la persona puede abrir. */
export const CONFIGURATION_PATH = `/${MDM_ROOT}/configuracion`;

/** «Comunicación y red» (D-053): ajustes técnicos para probar el prototipo; fuera del menú y del build de producción (D-062). */
export const COMMUNICATION_PATH = `${CONFIGURATION_PATH}/comunicacion`;

/** «Conexiones» (Studio, prototipo de PADR-SSM-006 y 008 de satelite_ssm): los sistemas del tenant que consumen MDM. */
export const CONNECTIONS_PATH = `${CONFIGURATION_PATH}/conexiones`;

/** Pestañas de la ficha del Tenant: forman parte de la URL (`/mdm/inquilinos/{id}/sedes`). */
export const TENANT_TABS = ['datos', 'sedes'] as const;
export type TenantTab = (typeof TENANT_TABS)[number];

export function isTenantTab(value: string | undefined): value is TenantTab {
  return TENANT_TABS.some((tab) => tab === value);
}

export function tenantPath(tenantId: string, tab: TenantTab = 'datos'): string {
  const base = `${TENANTS_PATH}/${encodeURIComponent(tenantId)}`;
  return tab === 'datos' ? base : `${base}/${tab}`;
}

/** Sufijo del título del documento de cada pantalla de MDM (WCAG 2.4.2). */
export const MDM_TITLE_SUFFIX = 'MDM · Suite';
