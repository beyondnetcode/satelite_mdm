import { MDM_ROOT } from './mdm-roots.ts';

/**
 * Las direcciones de MDM estuvieron en español hasta D-103. Los favoritos, los enlaces enviados y el menú que publica UMS siguen
 * trayéndolas: aquí se traducen, ruta y consulta, a las actuales. Las direcciones nuevas nunca se añaden a estas tablas.
 */
interface LegacyArea {
  /** Primer segmento actual. */
  readonly area: string;
  /** Los demás segmentos fijos del área; un identificador o un código no figura y pasa tal cual. */
  readonly segments?: Readonly<Record<string, string>>;
  /** Parámetros que en esta área se llaman distinto que en las demás. */
  readonly params?: Readonly<Record<string, string>>;
}

const PARTY_SECTION: Readonly<Record<string, string>> = {
  datos: 'details',
  identificadores: 'identifiers',
  'unidades-negocio': 'business-units',
  establecimientos: 'establishments',
  contactos: 'contacts',
  relaciones: 'relationships',
  referencias: 'references',
  historial: 'history',
};

const BUSINESS_PARTNERS: LegacyArea = { area: 'business-partners', segments: { ...PARTY_SECTION, nuevo: 'new', nueva: 'new' } };

const AREAS: Readonly<Record<string, LegacyArea>> = {
  organizaciones: BUSINESS_PARTNERS,
  'socios-de-negocio': BUSINESS_PARTNERS,
  sitios: { area: 'sites' },
  inquilinos: { area: 'tenants' },
  'tipos-de-rol': { area: 'role-types' },
  'sistemas-externos': { area: 'external-systems' },
  'tipos-de-documento': { area: 'document-types' },
  'tipos-de-relacion': { area: 'relationship-types' },
  'tipos-de-contacto': { area: 'contact-types' },
  'unidades-de-negocio': { area: 'business-units' },
  servicios: {
    area: 'services',
    segments: { nuevo: 'new', datos: 'details', usos: 'usages', unidades: 'business-units', referencias: 'references', historial: 'history' },
  },
  'categorias-de-servicio': { area: 'service-categories' },
  'unidades-de-medida': { area: 'units-of-measure' },
  'configuracion-regional': { area: 'regional-settings' },
  monedas: { area: 'currencies' },
  'afectaciones-igv': { area: 'tax-affectation-types' },
  detracciones: { area: 'detraction-codes' },
  'tipos-de-operacion': { area: 'operation-types', segments: { regimenes: 'regimes' } },
  contenedores: { area: 'containers', segments: { tipos: 'types', tamanos: 'sizes', tecnologias: 'technologies' } },
  'tipos-de-carga': { area: 'cargo-types', segments: { productos: 'products', embarques: 'shipments' } },
  'clases-imo': { area: 'dangerous-goods', segments: { categorias: 'classes', imo: 'divisions' }, params: { categoria: 'class' } },
  puertos: { area: 'ports', segments: { importaciones: 'imports' } },
  'puertos-instituciones': { area: 'port-institutions' },
  naves: { area: 'vessels' },
  productos: { area: 'products' },
  geografia: {
    area: 'geography',
    segments: {
      paises: 'countries',
      lugares: 'places',
      sucesiones: 'successions',
      'zonas-postales': 'postal-zones',
      'esquemas-de-codigo': 'code-schemes',
      fuentes: 'sources',
    },
  },
  configuracion: { area: 'settings', segments: { comunicacion: 'communication', conexiones: 'connections' } },
};

/** Primeros segmentos en español: cada uno es una ruta que redirige (`MdmRoutes`). */
export const LEGACY_AREAS: readonly string[] = Object.keys(AREAS);

const PARAMS: Readonly<Record<string, string>> = {
  bandera: 'flag',
  categoria: 'category',
  codigo: 'code',
  elegibilidad: 'eligibility',
  empresa: 'company',
  esquema: 'scheme',
  estado: 'status',
  filas: 'page-size',
  funcion: 'function',
  inactivos: 'inactive',
  institucion: 'institution',
  integral: 'integrated',
  medida: 'unit-of-measure',
  naviera: 'shipping-line',
  nivel: 'level',
  orden: 'sort',
  origen: 'origin',
  padre: 'parent',
  pagina: 'page',
  pais: 'country',
  pendientes: 'pending',
  puerto: 'port',
  regimen: 'regime',
  rol: 'role',
  sabana: 'sheet',
  seccion: 'section',
  sede: 'establishment',
  'sin-tipo': 'without-type',
  tipo: 'type',
  unidad: 'business-unit',
  uso: 'usage',
  validos: 'usable',
  valor: 'value',
  ver: 'view',
};

const YES: Readonly<Record<string, string>> = { si: 'yes' };

/** Valores fijos en español de cada parámetro; los códigos y el texto libre no figuran y pasan tal cual. */
const VALUES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  elegibilidad: { 'no-elegible': 'ineligible' },
  estado: {
    activa: 'active',
    activas: 'active',
    activo: 'active',
    activos: 'active',
    archivada: 'archived',
    bloqueado: 'blocked',
    borrador: 'draft',
    desactivado: 'inactive',
    descartado: 'discarded',
    descontinuado: 'discontinued',
    fusionada: 'merged',
    historico: 'historical',
    inactivas: 'inactive',
    inactivos: 'inactive',
    suspendida: 'suspended',
    vigente: 'active',
  },
  funcion: {
    aeropuerto: 'airport',
    carretera: 'road',
    ferrocarril: 'rail',
    'no-oficial': 'not-official',
    'paso-de-frontera': 'border-crossing',
    puerto: 'seaport',
    'terminal-interior': 'inland-terminal',
    'transporte-fijo': 'fixed-transport',
    'via-fluvial': 'inland-waterway',
    'zona-economica-especial': 'special-economic-zone',
  },
  inactivos: YES,
  integral: YES,
  orden: { actualizada: 'updated', codigo: 'code', 'razon-social': 'legal-name' },
  pendientes: YES,
  sabana: YES,
  seccion: PARTY_SECTION,
  'sin-tipo': YES,
  tipo: { localidad: 'locality', todos: 'all' },
  uso: { compra: 'purchase', venta: 'sale' },
  ver: { altas: 'added', bajas: 'removed', cambios: 'changed', 'requieren-decision': 'needs-decision' },
};

/** Lectura por clave propia: la dirección no es confiable y `constructor` no es una entrada de la tabla. */
function lookUp<T>(table: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return table !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;
}

function currentSearch(search: string, area: LegacyArea): string {
  const params = new URLSearchParams();
  for (const [name, value] of new URLSearchParams(search)) {
    params.append(lookUp(area.params, name) ?? lookUp(PARAMS, name) ?? name, lookUp(lookUp(VALUES, name), value) ?? value);
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export interface Address {
  readonly pathname: string;
  readonly search: string;
}

/** La dirección actual de una en español, con su consulta, o `null` si `pathname` no es de las antiguas. */
export function currentAddress({ pathname, search }: Address): Address | null {
  const prefix = `/${MDM_ROOT}/`;
  if (!pathname.startsWith(prefix)) return null;
  const [first = '', ...rest] = pathname.slice(prefix.length).split('/');
  const area = lookUp(AREAS, first);
  if (area === undefined) return null;
  const segments = rest.map((segment) => lookUp(area.segments, segment) ?? segment);
  return { pathname: `${prefix}${[area.area, ...segments].join('/')}`, search: currentSearch(search, area) };
}
