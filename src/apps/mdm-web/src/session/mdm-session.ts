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
  readonly role: MdmRole;
  /** Sedes en las que la persona tiene perfil de MDM, en orden: la primera es la de entrada si no elige otra. */
  readonly sites: readonly [Site, ...Site[]];
}

/** Personas ficticias, una por rol de MDM (SU-MDM-01). Solo existen en el mock. */
export const MDM_TEST_USERS: readonly MdmTestUser[] = [
  {
    id: 'rosa.medina',
    fullName: 'Rosa Medina',
    firstName: 'Rosa',
    initials: 'RM',
    role: 'ANALISTA_DATOS_MAESTROS',
    sites: ['Callao'],
  },
  {
    id: 'jorge.paredes',
    fullName: 'Jorge Paredes',
    firstName: 'Jorge',
    initials: 'JP',
    role: 'RESPONSABLE_MDM',
    sites: ['Callao'],
  },
  {
    id: 'lucia.ramos',
    fullName: 'Lucía Ramos',
    firstName: 'Lucía',
    initials: 'LR',
    role: 'INTEGRADOR_ERP',
    sites: ['Callao'],
  },
  {
    id: 'carlos.vega',
    fullName: 'Carlos Vega',
    firstName: 'Carlos',
    initials: 'CV',
    role: 'CONSULTOR',
    sites: ['Piura'],
  },
  {
    id: 'marta.quispe',
    fullName: 'Marta Quispe',
    firstName: 'Marta',
    initials: 'MQ',
    role: 'RESPONSABLE_GEOGRAFIA',
    sites: ['Callao'],
  },
  {
    // El superadministrador de la suite SSM (D-015 de `satelite_ssm`): en MDM, el rol más amplio y perfil en dos sedes.
    id: 'admin.plataforma',
    fullName: 'Andrés Cárdenas',
    firstName: 'Andrés',
    initials: 'AC',
    role: 'RESPONSABLE_MDM',
    sites: ['Callao', 'Piura'],
  },
];

/**
 * Tenants del prototipo (D-053): las soluciones son SaaS multi-tenant y cada sesión pertenece a uno. Solo existen en el mock;
 * los reales los publicará UMS (`GET /api/v1/auth/tenants`, G-124). Cualquier usuario de prueba entra a cualquiera.
 */
export const MDM_TENANTS: readonly SignInTenant[] = [
  { code: 'ORG', name: 'Organización S.A.' },
  { code: 'ACME', name: 'Acme Corporación' },
  { code: 'DEMO', name: 'Empresa Demo' },
  // Los de la suite SSM (`satelite_ssm`, `suite-mock`), con su mismo código: el lanzador abre MDM con `?tenant=<código>` (D-056).
  { code: 'DOUKAST', name: 'Doukast Digital & Logistics S.A.C.' },
  { code: 'UNIMAR', name: 'Unimar S.A.' },
  { code: 'ALICORP', name: 'Alicorp S.A.A.' },
  { code: 'GLORIA', name: 'Leche Gloria S.A.' },
  { code: 'RANSA', name: 'Ransa Comercial S.A.' },
  { code: 'ACEROS_AREQUIPA', name: 'Corporación Aceros Arequipa S.A.' },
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
 * La sesión de una persona de prueba en un tenant, con un perfil de MDM por cada sede suya. El vigente es el de `site` si es
 * una de sus sedes; si no, el de la primera. MDM no admite «todas las sedes» (D-030): siempre hay una sede vigente.
 */
export function createMdmSession(
  user: MdmTestUser,
  tenant: SignInTenant = MDM_TENANTS[0] ?? { code: 'ORG', name: 'Organización S.A.' },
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
