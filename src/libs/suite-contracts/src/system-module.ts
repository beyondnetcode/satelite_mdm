import type { AppConfigurationPort, BrandingPort } from '@suite/studio';
import type { ComponentType } from 'react';
import type { NetworkSettings } from './network-settings.ts';
import { profilesOf, type BusinessUnitRef, type SiteRef, type SuiteProfile, type SuiteSession } from './session.ts';
import type { Site, SystemCode } from './systems.ts';

/**
 * Frontera entre la suite (anfitrión) y un sistema que monta, como SIL (D-026). Es la interfaz que
 * mañana separa un remote de Module Federation: el sistema solo recibe un `SystemContext` y nunca
 * importa la suite. Es deliberadamente mínima: lo que el sistema necesita y nada más.
 */

/** Lo que la suite sabe de un sistema sin cargar su código: su sigla y cómo nombrar sus roles. */
export interface SystemDescriptor {
  readonly code: SystemCode;
  /**
   * Etiqueta visible de un rol del sistema («Customer Service»), o `null` si el sistema no lo reconoce:
   * un perfil con un rol desconocido no abre el sistema (frontera validada).
   */
  readonly roleLabel: (role: string) => string | null;
  /**
   * Etiqueta de un rol de UMS que el sistema nombra pero NO deja ingresar (p. ej. los de transporte en el
   * Sprint 1 de SIL, D-018): solo para que el portal no muestre el código interno. No concede acceso.
   */
  readonly otherRoleLabel?: (role: string) => string | null;
  /**
   * El sistema admite perfiles de todas las sedes (`OrgWide` en UMS, D-030): un perfil sin sede lo abre como «Todas las sedes»
   * (MDM, que segmenta solo por tenant: decisión del propietario 2026-12-18). Si no —SIL—, un perfil sin sede no lo abre: es el
   * «sin sede registrada en UMS» de la US-SIL-004 (escenario 4), y se nombra «sin sede».
   */
  readonly acceptsAllSites?: boolean;
}

/**
 * Perfil con el que se ingresa a un sistema: además de un rol reconocido, una sede registrada en UMS. La sede la da
 * `siteRef` (D-952) o, de un emisor anterior a G-427, `site`; una sede fuera de `SITES` llega con `site: null` y `siteRef`.
 * Solo en un sistema que admite todas las sedes (`acceptsAllSites`, p. ej. MDM) llega también sin ninguna (`OrgWide` de UMS).
 */
export type GrantedProfile = SuiteProfile &
  ({ readonly site: Site } | { readonly site: null; readonly siteRef: SiteRef } | { readonly site: null; readonly siteRef?: null });

/** El nombre visible de la sede de un perfil concedido: el de su sucursal (G-427), si no `site` y, sin ninguna, «Todas las sedes». */
export function profileSiteName(profile: GrantedProfile): string {
  if (profile.site === null) return profile.siteRef?.name ?? ALL_SITES;
  return profile.siteRef?.name ?? profile.site;
}

/** El perfil con sede —`site` o `siteRef`— como `GrantedProfile`; `null` si no tiene ninguna (D-030, US-SIL-004). */
export function grantedWithSite(profile: SuiteProfile): GrantedProfile | null {
  const { site, siteRef } = profile;
  if (site !== null) return { ...profile, site };
  return siteRef ? { ...profile, site: null, siteRef } : null;
}

/** Lo que el anfitrión entrega al sistema al montarlo. */
export interface SystemContext {
  /** Sesión vigente de la suite (sin credenciales ni tokens). */
  readonly session: SuiteSession;
  /** Perfil vigente del sistema: la guarda del anfitrión ya comprobó que existe, que su rol es conocido y que tiene sede. */
  readonly currentProfile: GrantedProfile;
  /** Cambia el perfil vigente del sistema (la sede de SIL): el anfitrión vuelve a montar el sistema con él. */
  readonly selectProfile: (profileId: string) => void;
  /** Ajustes de red y simulaciones del prototipo (`?simulation=`). */
  readonly networkSettings: NetworkSettings;
  /**
   * Base del gateway del sistema que fijó el MANIFIESTO del entorno (`ManifestSystem.bffBase`, ya validada contra la que declara
   * el remote, ADR-0246 D4): el sistema la usa en vez de la suya compilada (G-1372). Es de la 2.1.0 del contrato y opcional: un
   * anfitrión que no la entregue (o una SPA sin manifiesto) deja al sistema con la suya. El sistema la vuelve a validar
   * (`isBffBase`) antes de usarla.
   */
  readonly bffBase?: string;
  /**
   * Configuración del sistema en el tenant vigente (Studio, D-053): la resuelta (marca, nodo de comunicación y red) y el
   * puerto para editar la propia. Opcional y aditivo: un anfitrión que no la entregue deja al sistema con sus valores de fábrica.
   */
  readonly configuration?: AppConfigurationPort;
  /**
   * Marca del tenant de la sesión (white labeling, D-054): lo publicado, el borrador y su ciclo de vida. El anfitrión ya la
   * aplica a toda la interfaz; el sistema solo la necesita si administra la marca (Studio). Opcional y aditivo.
   */
  readonly branding?: BrandingPort;
}

export interface SystemEntryProps {
  readonly context: SystemContext;
}

/** Un sistema montable: el anfitrión monta cada raíz de ruta con `/*` y entrega el resto a `Entry`. */
export interface SystemModule extends SystemDescriptor {
  /** Primer segmento de cada dirección del sistema, sin barras (`'service-requests'`); incluye las raíces viejas que redirigen. */
  readonly routeRoots: readonly string[];
  /** Punto de entrada: en el remote es el componente; en la SPA, un `React.lazy(import())`. */
  readonly Entry: ComponentType<SystemEntryProps>;
  /**
   * Versión de `@suite/contracts` con la que se COMPILÓ el sistema (ADR-0246 D2, D8.2). El anfitrión la valida contra
   * la suya en la ventana N/N-1 y no monta el sistema fuera de ella. `@suite/contracts` es `singleton`: en ejecución
   * la constante es la del anfitrión, así que cada remote incrusta la suya al compilar (`define`).
   */
  readonly contractVersion: string;
  /**
   * Base del gateway del sistema (ADR-0246 D4, criterio 4; PROPUESTA G-977: gateway único bajo `/api/<sistema>`): ruta del mismo origen, sin barra final (`/api/sil`: el gateway único, G-977). El
   * sistema solo habla con su BFF; el navegador nunca lleva tokens ni conoce a UMS ni a los servicios internos.
   */
  readonly bffBase: string;
}

const BFF_BASE = /^\/[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*$/;

/** `bffBase` válida: ruta absoluta del mismo origen, en minúsculas, sin `//`, `..`, consulta ni barra final. */
export function isBffBase(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 120 && BFF_BASE.test(value);
}

/** Perfiles de la sesión en el sistema cuyo rol el sistema reconoce. */
// Un perfil sin sede de un sistema que no admite todas las sedes se concede igual: `systemAccess` lo bloquea con
// su motivo propio («sin sede», escenario 4 de la US-SIL-004) en vez de confundirlo con la falta de rol.
export function grantedProfiles(session: SuiteSession, system: SystemDescriptor): SuiteProfile[] {
  return profilesOf(session, system.code).filter((profile) => system.roleLabel(profile.role) !== null);
}

/** Perfil vigente del sistema: el elegido en la sesión o, a falta de él, el primero concedido. */
export function currentGrantedProfile(session: SuiteSession, system: SystemDescriptor): SuiteProfile | null {
  const profiles = grantedProfiles(session, system);
  const id = session.currentProfileBySystem[system.code];
  return profiles.find((profile) => profile.profileId === id) ?? profiles[0] ?? null;
}

/**
 * Resultado de pedir el ingreso a un sistema (US-SIL-004). Cada bloqueo lleva su motivo para que la pantalla
 * muestre el mensaje exacto de la historia; solo `granted` monta el sistema.
 */
export type SystemAccess =
  | { readonly type: 'granted'; readonly profile: GrantedProfile }
  /** Sin perfil del sistema, o con un rol que el sistema no reconoce (escenario 3). */
  | { readonly type: 'no-role' }
  /** Con rol del sistema pero sin sede registrada en UMS (escenario 4), en un sistema que no admite todas las sedes. */
  | { readonly type: 'no-site' };

/**
 * Decide el ingreso con el perfil vigente del sistema. El rol se comprueba antes que la sede, en el orden del
 * diagrama de la US-SIL-004. Es comodidad de interfaz: el servidor vuelve a autorizar cada petición (P-SEC-01).
 */
export function systemAccess(session: SuiteSession, system: SystemDescriptor): SystemAccess {
  const profile = currentGrantedProfile(session, system);
  if (profile === null) return { type: 'no-role' };
  // La sede la da `siteRef` o `site` (D-952): sin ninguna, el perfil no tiene sede registrada (escenario 4), salvo que el
  // sistema admita todas las sedes (`OrgWide`): entonces entra como «Todas las sedes».
  const granted = grantedWithSite(profile);
  if (granted !== null) return { type: 'granted', profile: granted };
  return system.acceptsAllSites === true ? { type: 'granted', profile: { ...profile, site: null, siteRef: null } } : { type: 'no-site' };
}

/** Rol visible: el que da el sistema si lo conoce; si no, el texto tal cual (sistemas sin descriptor). */
export function roleText(profile: SuiteProfile, systems: readonly SystemDescriptor[]): string {
  const system = systems.find((candidate) => candidate.code === profile.system);
  return system?.roleLabel(profile.role) ?? system?.otherRoleLabel?.(profile.role) ?? profile.role;
}

/** Cómo se nombra la ausencia de sede: un perfil de todas las sedes, o la sede de trabajo sin elegir (D-030). */
export const ALL_SITES = 'Todas las sedes';

/** El nombre de la sede («Callao»), o «Todas las sedes» si no hay sede. */
export function siteText(siteName: string | null): string {
  return siteName ?? ALL_SITES;
}

/**
 * La sede de un perfil como se muestra: el nombre de su sucursal (`siteRef`, G-427) o, si no viene, `site`. Sin sede, depende del sistema: el que se monta y no admite todas las sedes
 * (SIL) dice «sin sede» (US-SIL-004 escenario 4); los demás —MDM incluido—, «Todas las sedes» (`OrgWide` de UMS, D-030).
 */
export function profileSiteText(profile: SuiteProfile, systems: readonly SystemDescriptor[]): string {
  // El nombre de la sucursal si el emisor la trae (G-427); si no, la sede del catálogo. Sin ninguna, el perfil no tiene sede.
  const granted = grantedWithSite(profile);
  if (granted !== null) return profileSiteName(granted);
  const system = systems.find((candidate) => candidate.code === profile.system);
  return system !== undefined && system.acceptsAllSites !== true ? 'sin sede' : ALL_SITES;
}

/**
 * Cómo se nombra un perfil sin unidad de negocio (organizacion_arch#ADR-0296 D6.4): ve todas las unidades heredadas del tenant que
 * usan el sistema. Sigue el patrón de la sede (`ALL_SITES`, D-030) y no oculta la ausencia: un perfil acotado y uno sin acotar
 * ven datos distintos, y quien mira la sesión debe saber cuál de los dos es el vigente (UX-SIL-001-A2 §1).
 */
export const ALL_BUSINESS_UNITS = 'Todas las unidades';

/**
 * El texto visible de la unidad de un perfil: su código o «Todas las unidades». UMS solo publica el código; el nombre de la
 * unidad (F-2 de UX-SIL-001-A2) no está en la sesión hasta que se decida de dónde sale (G-1135): sin él se muestra el código y
 * nunca un error. Ausente y `null` son lo mismo para el contrato: todas las unidades.
 */
export function businessUnitText(unit: BusinessUnitRef | null | undefined): string {
  return unit?.code ?? ALL_BUSINESS_UNITS;
}

/** «{Rol} · {Sede} · {Unidad}» (UX-SIL-001-A2 §3.3): la unidad es del perfil, «Todas las unidades» si no está acotado. */
export function profileLabel(profile: SuiteProfile, systems: readonly SystemDescriptor[]): string {
  return `${roleText(profile, systems)} · ${profileSiteText(profile, systems)} · ${businessUnitText(profile.businessUnit)}`;
}

/** Línea de apoyo de una tarjeta del lanzador: «Negocio · Piura»; con roles distintos, separados por «; ». */
export function profilesSummary(profiles: readonly SuiteProfile[], systems: readonly SystemDescriptor[]): string {
  const sitesByRole = new Map<string, string[]>();
  for (const profile of profiles) {
    const role = roleText(profile, systems);
    sitesByRole.set(role, [...(sitesByRole.get(role) ?? []), profileSiteText(profile, systems)]);
  }
  return [...sitesByRole].map(([role, sites]) => `${role} · ${sites.join(', ')}`).join('; ');
}
