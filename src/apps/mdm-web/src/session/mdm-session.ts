import type { MdmRole } from '@mdm/contracts';
import { grantedWithSite, normalizeTenantCode, parseRawSession, type SignInTenant, type Site, type SuiteSession } from '@suite/contracts';

/**
 * SESIÓN PROPIA DE MDM AUTÓNOMO (D-051). MDM ya no depende del anfitrión de la suite para entrar: inicia sesión
 * con un mock propio y guarda una sesión con la forma del contrato `SuiteSession`, para que la entrada de MDM
 * (`mdmModule.Entry`) reciba lo mismo que recibiría dentro de la Shell. No lleva credenciales ni tokens: la
 * identidad real vendrá de UMS (G-124).
 */
export const MDM_SESSION_KEY = 'mdm.sesion.v1';

/** Jornada de prueba: la sesión vence a las 8 horas. */
const VALIDITY_MS = 8 * 60 * 60 * 1000;

export interface MdmTestUser {
  readonly id: string;
  readonly fullName: string;
  readonly firstName: string;
  readonly initials: string;
  /** Código del tenant al que pertenece la persona: solo entra a ese (D-056). */
  readonly tenant: string;
  readonly role: MdmRole;
  /** Sedes en las que la persona tiene perfil de MDM, en orden: la primera es la de entrada si no elige otra. */
  readonly sites: readonly [Site, ...Site[]];
}

/**
 * Tenants del prototipo (D-053): las soluciones son SaaS multi-tenant y cada sesión pertenece a uno. Solo existen en el mock;
 * los reales los publicará UMS (`GET /api/v1/auth/tenants`, G-124). Los de la suite SSM (`satelite_ssm`, `suite-mock`) van con su
 * mismo código —el lanzador abre MDM con `?tenant=<código>` (D-056)— y Doukast, el interno, es el que el acceso ofrece primero.
 * `ORG` queda para las pruebas de marca y de la sesión, sin personas de prueba; las de marca usan además `ACME`. `DEMO` es el tenant del
 * prototipo de niveles de acceso (`access-prototype/`), con sus propias personas: no figuran en «Usuarios de prueba».
 */
export const MDM_TENANTS: readonly SignInTenant[] = [
  { code: 'DOUKAST', name: 'Doukast Digital & Logistics S.A.C.' },
  { code: 'ACME', name: 'Acme Logística S.A.' },
  { code: 'ALICORP', name: 'Alicorp S.A.A.' },
  { code: 'GLORIA', name: 'Leche Gloria S.A.' },
  { code: 'RANSA', name: 'Ransa Comercial S.A.' },
  { code: 'ACEROS_AREQUIPA', name: 'Corporación Aceros Arequipa S.A.' },
  { code: 'ORG', name: 'Organización S.A.' },
  { code: 'DEMO', name: 'Demo Logística' },
];

export function findTenant(code: string): SignInTenant | undefined {
  const normalized = normalizeTenantCode(code);
  return MDM_TENANTS.find((tenant) => tenant.code === normalized);
}

/** Parámetro de la URL con el que el lanzador de la suite pasa la organización (el tenant) al abrir MDM (D-056). */
export const TENANT_PARAM = 'tenant';

/**
 * El tenant que pide la URL (`?tenant=DOUKAST`), o `undefined` si no viene o no es uno de MDM: un código desconocido se ignora.
 * NO es un inicio de sesión único: solo preselecciona la organización; la identidad real vendrá de UMS (G-124, G-664).
 */
export function requestedTenant(search: string): SignInTenant | undefined {
  const code = new URLSearchParams(search).get(TENANT_PARAM);
  return code === null ? undefined : findTenant(code);
}

/** La misma consulta sin `tenant`, con su `?` si queda algo: el resto (p. ej. `?simulation=`) se conserva. */
export function withoutTenantParam(search: string): string {
  const params = new URLSearchParams(search);
  params.delete(TENANT_PARAM);
  const rest = params.toString();
  return rest === '' ? '' : `?${rest}`;
}

/** El perfil de MDM de una persona en una sede. */
function mdmProfileId(user: Pick<MdmTestUser, 'id'>, site: Site): string {
  return `${user.id}:MDM:${site.toUpperCase()}`;
}

/** ISO 8601 con el desfase de Lima (UTC−5, sin horario de verano). */
function toLimaIso(ms: number): string {
  return `${new Date(ms - 5 * 60 * 60 * 1000).toISOString().slice(0, 19)}-05:00`;
}

/** Emisión y fin de una sesión de prueba que empieza en `now`: la jornada de 8 horas. */
export function sessionWindow(now: number): Pick<SuiteSession, 'issuedAt' | 'expiresAt'> {
  return { issuedAt: toLimaIso(now), expiresAt: toLimaIso(now + VALIDITY_MS) };
}

/**
 * La sesión de una persona de prueba en un tenant —por omisión, el suyo—, con un perfil de MDM por cada sede suya. El vigente es el de `site` si es
 * una de sus sedes; si no, el de la primera. MDM no admite «todas las sedes» (D-030): siempre hay una sede vigente.
 */
export function createMdmSession(
  user: MdmTestUser,
  tenant: SignInTenant = findTenant(user.tenant) ?? { code: user.tenant, name: user.tenant },
  now: number = Date.now(),
  site?: Site,
): SuiteSession {
  const current = site !== undefined && user.sites.includes(site) ? site : user.sites[0];
  return {
    version: 1,
    sessionId: `mdm-${tenant.code}-${user.id}-${String(now)}`,
    user: {
      id: user.id,
      fullName: user.fullName,
      firstName: user.firstName,
      initials: user.initials,
    },
    tenant,
    ...sessionWindow(now),
    profiles: user.sites.map((item) => ({ profileId: mdmProfileId(user, item), system: 'MDM', role: user.role, site: item })),
    currentProfileBySystem: { MDM: mdmProfileId(user, current) },
    currentSite: current,
  };
}

/**
 * La misma sesión con otro perfil de MDM vigente —y su sede como sede de trabajo—, o `null` si el perfil no es de la sesión o
 * no tiene sede. Es el `selectProfile` del contrato en MDM autónomo: la sede se elige dentro de MDM, no en la suite (D-056).
 * Una sede fuera del catálogo `SITES` llega solo como sucursal (`siteRef`, D-952): la sede de trabajo es entonces esa sucursal.
 */
export function withCurrentProfile(session: SuiteSession, profileId: string): SuiteSession | null {
  const profile = session.profiles.find((item) => item.system === 'MDM' && item.profileId === profileId);
  const granted = profile === undefined ? null : grantedWithSite(profile);
  if (granted === null) return null;
  const next = { ...session, currentProfileBySystem: { ...session.currentProfileBySystem, MDM: profileId } };
  if (granted.site === null) return { ...next, currentSite: null, currentSiteRef: granted.siteRef };
  return { ...next, currentSite: granted.site, ...(granted.siteRef === undefined ? {} : { currentSiteRef: granted.siteRef }) };
}

/** La sesión guardada, o `null` si no hay, no se puede leer o ya venció. */
export function readSession(storage: Storage, now: number = Date.now()): SuiteSession | null {
  let raw: string | null;
  try {
    raw = storage.getItem(MDM_SESSION_KEY);
  } catch {
    return null;
  }
  const session = parseRawSession(raw);
  if (session === null) return null;
  return Date.parse(session.expiresAt) > now ? session : null;
}

export function writeSession(storage: Storage, session: SuiteSession | null): void {
  try {
    if (session === null) storage.removeItem(MDM_SESSION_KEY);
    else storage.setItem(MDM_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Almacenamiento bloqueado: la sesión dura lo que la pestaña.
  }
}
