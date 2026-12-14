import { MDM_ROLE_LABEL, type MdmRole } from '@mdm/contracts';
import { parseRawSession, type Site, type SuiteSession } from '@suite/contracts';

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
  readonly site: Site;
}

/** Personas ficticias, una por rol de MDM (SU-MDM-01). Solo existen en el mock. */
export const MDM_TEST_USERS: readonly MdmTestUser[] = [
  {
    id: 'rosa.medina',
    fullName: 'Rosa Medina',
    firstName: 'Rosa',
    initials: 'RM',
    role: 'ANALISTA_DATOS_MAESTROS',
    site: 'Callao',
  },
  {
    id: 'jorge.paredes',
    fullName: 'Jorge Paredes',
    firstName: 'Jorge',
    initials: 'JP',
    role: 'RESPONSABLE_MDM',
    site: 'Callao',
  },
  {
    id: 'lucia.ramos',
    fullName: 'Lucía Ramos',
    firstName: 'Lucía',
    initials: 'LR',
    role: 'INTEGRADOR_ERP',
    site: 'Callao',
  },
  {
    id: 'carlos.vega',
    fullName: 'Carlos Vega',
    firstName: 'Carlos',
    initials: 'CV',
    role: 'CONSULTOR',
    site: 'Piura',
  },
  {
    id: 'marta.quispe',
    fullName: 'Marta Quispe',
    firstName: 'Marta',
    initials: 'MQ',
    role: 'RESPONSABLE_GEOGRAFIA',
    site: 'Callao',
  },
];

export function findTestUser(id: string): MdmTestUser | undefined {
  const normalized = id.trim().toLowerCase();
  return MDM_TEST_USERS.find((user) => user.id === normalized);
}

export function describeTestUser(user: MdmTestUser): string {
  return `${MDM_ROLE_LABEL[user.role]} · ${user.site}`;
}

/** ISO 8601 con el desfase de Lima (UTC−5, sin horario de verano). */
function toLimaIso(ms: number): string {
  return `${new Date(ms - 5 * 60 * 60 * 1000).toISOString().slice(0, 19)}-05:00`;
}

/** La sesión de una persona de prueba, con un único perfil de MDM. */
export function createMdmSession(user: MdmTestUser, now: number = Date.now()): SuiteSession {
  const profileId = `${user.id}:MDM:${user.site.toUpperCase()}`;
  return {
    version: 1,
    sessionId: `mdm-${user.id}-${now}`,
    user: {
      id: user.id,
      fullName: user.fullName,
      firstName: user.firstName,
      initials: user.initials,
    },
    tenant: { code: 'ORG', name: 'Organización S.A.' },
    issuedAt: toLimaIso(now),
    expiresAt: toLimaIso(now + VALIDITY_MS),
    profiles: [{ profileId, system: 'MDM', role: user.role, site: user.site }],
    currentProfileBySystem: { MDM: profileId },
    currentSite: user.site,
  };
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
