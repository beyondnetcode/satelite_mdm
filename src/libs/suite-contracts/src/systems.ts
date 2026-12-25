/**
 * Catálogo de sistemas del lanzador de la suite (anexo A1 de UX-SIL-001, §7.3). Las siglas y los
 * nombres canónicos salen del Catálogo de Sistemas de la Suite; qué sistema es lanzable y su
 * disponibilidad son supuestos del mock (SU-31, SU-32, G-174).
 */
export const SYSTEM_CODES = ['CMS', 'CNS', 'DT', 'MDM', 'SIL', 'UMS', 'YMS'] as const;
export type SystemCode = (typeof SYSTEM_CODES)[number];

export function isSystemCode(value: unknown): value is SystemCode {
  return typeof value === 'string' && (SYSTEM_CODES as readonly string[]).includes(value);
}

/**
 * Sedes del catálogo cerrado de la suite, por nombre. Paita es la sucursal norte de ORG en UMS (`UNI_PAITA`, organizacion-ums#G-894);
 * el gateway traduce el código de sucursal de UMS a estos nombres con `Session:SiteAliases`. Desde D-952 (paso 3 de G-427) la web
 * NO decide por esta lista sino por `siteRef.code` (`WorkSite`): `SITES` queda solo para validar el campo de compatibilidad
 * `site`/`currentSite` (expand/contract) hasta que el gateway deje de emitirlo (fase contract).
 */
export const SITES = ['Callao', 'Paita', 'Piura'] as const;
export type Site = (typeof SITES)[number];

export function isSite(value: unknown): value is Site {
  return typeof value === 'string' && (SITES as readonly string[]).includes(value);
}

export const AVAILABILITIES = ['DISPONIBLE', 'EN_MANTENIMIENTO', 'FUERA_DE_ALCANCE'] as const;
export type Availability = (typeof AVAILABILITIES)[number];

/** Una entrada del catálogo. `ruta` solo existe donde hay enlace: lo no disponible no lleva dirección. */
export interface CatalogSystem {
  readonly code: SystemCode;
  readonly name: string;
  readonly availability: Availability;
  readonly path?: string;
}

/**
 * Metadatos canónicos de cada sistema (Catálogo de Sistemas de la Suite): nombre y, si el anfitrión lo monta, su dirección
 * de entrada. No dice quién tiene acceso: eso lo dicen los perfiles de la sesión. La disponibilidad de cada sistema en el
 * prototipo (mantenimiento, fuera de alcance) es un supuesto del mock (SU-31, SU-32, G-174).
 */
export const SUITE_CATALOG: Readonly<Record<SystemCode, { readonly name: string; readonly path?: string }>> = {
  CMS: { name: 'Sistema de Gestión Comercial' },
  CNS: { name: 'Sistema de Contenedores' },
  DT: { name: 'Sistema de Depósito Temporal' },
  // P-MDM-01 «Organizaciones» (UX-MDM-001 §5.2, SU-MDM-13).
  MDM: { name: 'Sistema de Datos Maestros', path: '/mdm/socios-de-negocio' },
  // La bandeja (P-01), en inglés desde ADR-0248 D2.
  SIL: { name: 'Sistema de Servicios Logísticos', path: '/jobs' },
  UMS: { name: 'Sistema de Usuarios' },
  YMS: { name: 'Sistema de Patios' },
};

/** La entrada del catálogo de un sistema: disponible si el anfitrión lo monta (tiene dirección); si no, fuera de alcance. */
export function catalogSystemOf(code: SystemCode): CatalogSystem {
  const { name, path } = SUITE_CATALOG[code];
  return path === undefined ? { code, name, availability: 'FUERA_DE_ALCANCE' } : { code, name, availability: 'DISPONIBLE', path };
}
