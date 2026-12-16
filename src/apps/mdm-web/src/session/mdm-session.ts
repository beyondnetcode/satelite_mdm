import { MDM_ROLE_LABEL, type MdmRole } from '@mdm/contracts';
import { normalizeTenantCode, parseRawSession, type SignInTenant, type Site, type SuiteSession } from '@suite/contracts';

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

function person(id: string, fullName: string, tenant: string, mdm: Pick<MdmTestUser, 'role' | 'sites'>): MdmTestUser {
  const words = fullName.split(' ');
  const initials = words.slice(0, 2).map((word) => word.charAt(0).toUpperCase()).join('');
  return { id, fullName, firstName: words[0] ?? fullName, initials, tenant, ...mdm };
}

/**
 * Personas ficticias de MDM, cada una de un tenant (D-056). Son los mismos casos que el mock de la suite (`suite-mock`,
 * `test-users.ts`), con su mismo usuario, para entrar con la misma persona en la Shell y en MDM: los de Doukast con concesión
 * de MDM y su variante en cada cliente (Ransa, solo la administradora). Doukast suma una persona por cada rol propio de MDM
 * que la suite no reparte (SU-MDM-01). Aceros Arequipa está suspendido en la suite y no tiene personas. Solo existen en el mock.
 */
export const MDM_TEST_USERS: readonly MdmTestUser[] = [
  // Doukast, el tenant interno: los casos de la suite y el superadministrador de la plataforma (D-015 de `satelite_ssm`).
  person('rosa.medina', 'Rosa Medina', 'DOUKAST', { role: 'ANALISTA_DATOS_MAESTROS', sites: ['Callao'] }),
  person('carlos.vega', 'Carlos Vega', 'DOUKAST', { role: 'CONSULTOR', sites: ['Piura'] }),
  person('gabriela.rios', 'Gabriela Ríos', 'DOUKAST', { role: 'CONSULTOR', sites: ['Callao'] }),
  person('admin.plataforma', 'Andrés Cárdenas', 'DOUKAST', { role: 'ANALISTA_DATOS_MAESTROS', sites: ['Callao', 'Piura'] }),
  // Roles de MDM que la suite aún no concede a nadie.
  person('jorge.paredes', 'Jorge Paredes', 'DOUKAST', { role: 'RESPONSABLE_MDM', sites: ['Callao'] }),
  person('lucia.ramos', 'Lucía Ramos', 'DOUKAST', { role: 'INTEGRADOR_ERP', sites: ['Callao'] }),
  person('marta.quispe', 'Marta Quispe', 'DOUKAST', { role: 'RESPONSABLE_GEOGRAFIA', sites: ['Callao'] }),
  // Unimar.
  person('monica.aguilar', 'Mónica Aguilar', 'UNIMAR', { role: 'ANALISTA_DATOS_MAESTROS', sites: ['Callao'] }),
  person('fernando.rivas', 'Fernando Rivas', 'UNIMAR', { role: 'CONSULTOR', sites: ['Piura'] }),
  person('veronica.llanos', 'Verónica Llanos', 'UNIMAR', { role: 'CONSULTOR', sites: ['Callao'] }),
  // Alicorp.
  person('lucia.medina', 'Lucía Medina', 'ALICORP', { role: 'ANALISTA_DATOS_MAESTROS', sites: ['Callao'] }),
  person('ricardo.paredes', 'Ricardo Paredes', 'ALICORP', { role: 'CONSULTOR', sites: ['Piura'] }),
  person('irene.vargas', 'Irene Vargas', 'ALICORP', { role: 'CONSULTOR', sites: ['Callao'] }),
  // Leche Gloria.
  person('elena.castro', 'Elena Castro', 'GLORIA', { role: 'ANALISTA_DATOS_MAESTROS', sites: ['Callao'] }),
  person('miguel.flores', 'Miguel Flores', 'GLORIA', { role: 'CONSULTOR', sites: ['Piura'] }),
  person('martin.quispe', 'Martín Quispe', 'GLORIA', { role: 'CONSULTOR', sites: ['Callao'] }),
  // Ransa: solo su administradora tiene MDM.
  person('natalia.cruz', 'Natalia Cruz', 'RANSA', { role: 'CONSULTOR', sites: ['Callao'] }),
];

/**
 * Tenants del prototipo (D-053): las soluciones son SaaS multi-tenant y cada sesión pertenece a uno. Solo existen en el mock;
 * los reales los publicará UMS (`GET /api/v1/auth/tenants`, G-124). Los de la suite SSM (`satelite_ssm`, `suite-mock`) van con su
 * mismo código —el lanzador abre MDM con `?tenant=<código>` (D-056)— y Doukast, el interno, es el que el acceso ofrece primero.
 * `ORG`, `ACME` y `DEMO` quedan para las pruebas de marca y de la sesión; no tienen personas de prueba.
 */
export const MDM_TENANTS: readonly SignInTenant[] = [
  { code: 'DOUKAST', name: 'Doukast Digital & Logistics S.A.C.' },
  { code: 'UNIMAR', name: 'Unimar S.A.' },
  { code: 'ALICORP', name: 'Alicorp S.A.A.' },
  { code: 'GLORIA', name: 'Leche Gloria S.A.' },
  { code: 'RANSA', name: 'Ransa Comercial S.A.' },
  { code: 'ACEROS_AREQUIPA', name: 'Corporación Aceros Arequipa S.A.' },
  { code: 'ORG', name: 'Organización S.A.' },
  { code: 'ACME', name: 'Acme Corporación' },
  { code: 'DEMO', name: 'Empresa Demo' },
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

export function findTestUser(id: string): MdmTestUser | undefined {
  const normalized = id.trim().toLowerCase();
  return MDM_TEST_USERS.find((user) => user.id === normalized);
}

/** Las personas de prueba de un tenant, en el orden del mock. */
export function testUsersOf(tenantCode: string): MdmTestUser[] {
  return MDM_TEST_USERS.filter((user) => user.tenant === tenantCode);
}

/** La persona de ese tenant, o `undefined`: fuera de su tenant la cuenta no existe (como `findTestUserIn` de la suite). */
export function findTestUserIn(tenantCode: string, id: string): MdmTestUser | undefined {
  const found = findTestUser(id);
  return found?.tenant === tenantCode ? found : undefined;
}

export function describeTestUser(user: MdmTestUser): string {
  return `${MDM_ROLE_LABEL[user.role]} · ${user.sites.join(' y ')}`;
}

/** El perfil de MDM de una persona en una sede. */
function mdmProfileId(user: Pick<MdmTestUser, 'id'>, site: Site): string {
  return `${user.id}:MDM:${site.toUpperCase()}`;
}

/** ISO 8601 con el desfase de Lima (UTC−5, sin horario de verano). */
function toLimaIso(ms: number): string {
  return `${new Date(ms - 5 * 60 * 60 * 1000).toISOString().slice(0, 19)}-05:00`;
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
    issuedAt: toLimaIso(now),
    expiresAt: toLimaIso(now + VALIDITY_MS),
    profiles: user.sites.map((item) => ({ profileId: mdmProfileId(user, item), system: 'MDM', role: user.role, site: item })),
    currentProfileBySystem: { MDM: mdmProfileId(user, current) },
    currentSite: current,
  };
}

/**
 * La misma sesión con otro perfil de MDM vigente —y su sede como sede de trabajo—, o `null` si el perfil no es de la sesión o
 * no tiene sede. Es el `selectProfile` del contrato en MDM autónomo: la sede se elige dentro de MDM, no en la suite (D-056).
 */
export function withCurrentProfile(session: SuiteSession, profileId: string): SuiteSession | null {
  const profile = session.profiles.find((item) => item.system === 'MDM' && item.profileId === profileId);
  if (profile === undefined || profile.site === null) return null;
  return { ...session, currentProfileBySystem: { ...session.currentProfileBySystem, MDM: profileId }, currentSite: profile.site };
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
