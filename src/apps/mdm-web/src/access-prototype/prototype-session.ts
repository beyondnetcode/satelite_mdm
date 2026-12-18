import { currentProfileOf, type SiteRef, type SuiteProfile, type SuiteSession, type SystemDescriptor } from '@suite/contracts';
import { sessionWindow } from '../session/mdm-session.ts';
import { DEMO_PEOPLE, DEMO_TENANT, type DemoBranch, type DemoPerson } from './access-data.ts';
import { MDM_AUDIENCE, issuedRole, mdmBranchesOf, resolveRole, type SimulatedToken } from './access-model.ts';
import { branchRecordOf } from './demo-records.ts';

/*
 * SESIÓN DEL PROTOTIPO «niveles de acceso». Es la forma en que MDM autónomo recibe lo que trae el token de la UMS de plataforma:
 * un perfil de MDM por cada sede en la que la persona lanza MDM (nivel base), con el rol del token en esa sede. Las sedes de la
 * especificación no están en el catálogo `SITES` de la suite (Lima Centro no figura), así que llegan solo como sucursal
 * (`siteRef`, D-952), como las publica UMS. No hay credenciales: es un mock (G-124).
 *
 * La sede del perfil es una etiqueta y decide el rol del token, pero NO filtra los datos: MDM segmenta solo por tenant
 * (decisión del propietario 2026-12-18, deja sin efecto D-058). Con cualquier sede se ve todo lo del tenant DEMO.
 */

const SESSION_PREFIX = 'mdm-prototipo';

/** Lo que se elige en el panel: la persona, la sede y si el tenant contrató `UMS`. */
export interface PrototypeChoice {
  readonly person: DemoPerson;
  /** La sede elegida; si la persona no lanza MDM ahí (o `null`), la primera de las suyas. */
  readonly branchId: string | null;
  readonly umsContracted: boolean;
}

function profileIdOf(userId: string, branchId: string): string {
  return `${userId}:MDM:${branchId}`;
}

function siteRefOf(branch: DemoBranch): SiteRef {
  return { code: branch.branchId, name: branch.name, mdmReferenceId: branchRecordOf(branch.branchId)?.recordId ?? null };
}

/** Un perfil de MDM por cada sede del nivel base, con el rol que el token lleva en ella. */
function profilesOf({ person, umsContracted }: Pick<PrototypeChoice, 'person' | 'umsContracted'>): SuiteProfile[] {
  return mdmBranchesOf(person.userId).flatMap((branch) => {
    const role = issuedRole(person.userId, branch.branchId, umsContracted);
    if (role === null) return [];
    const profile: SuiteProfile = { profileId: profileIdOf(person.userId, branch.branchId), system: 'MDM', role, site: null, siteRef: siteRefOf(branch) };
    return [profile];
  });
}

function initialsOf(fullName: string): string {
  const [first = '', last = ''] = fullName.split(' ');
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

/** La sesión de la persona en el tenant DEMO. Diego, sin MDM en el nivel base, recibe una sesión sin perfiles de MDM. */
export function prototypeSession(choice: PrototypeChoice, now: number = Date.now()): SuiteSession {
  const { person } = choice;
  const profiles = profilesOf(choice);
  const current = profiles.find((profile) => profile.siteRef?.code === choice.branchId) ?? profiles[0];
  const base = {
    version: 1,
    sessionId: `${SESSION_PREFIX}-${person.userId}-${String(now)}`,
    user: { id: person.userId, fullName: person.fullName, firstName: person.fullName.split(' ')[0] ?? person.fullName, initials: initialsOf(person.fullName) },
    tenant: { code: DEMO_TENANT.code, name: DEMO_TENANT.displayName },
    ...sessionWindow(now),
    profiles,
    currentSite: null,
  } as const satisfies Omit<SuiteSession, 'currentProfileBySystem'>;
  if (current === undefined) return { ...base, currentProfileBySystem: {} };
  return { ...base, currentProfileBySystem: { MDM: current.profileId }, currentSiteRef: current.siteRef ?? null };
}

/** La persona del prototipo a la que pertenece la sesión, o `undefined` si la sesión no es del prototipo. */
export function prototypePersonOf(session: SuiteSession): DemoPerson | undefined {
  if (session.tenant.code !== DEMO_TENANT.code) return undefined;
  return DEMO_PEOPLE.find((person) => person.userId === session.user.id);
}

/** ¿La sesión es del prototipo (tenant DEMO y una de sus personas)? */
export function isPrototypeSession(session: SuiteSession): boolean {
  return prototypePersonOf(session) !== undefined;
}

/** El token de MDM que representa la sesión: el rol y la sede de su perfil vigente. `null` si no tiene perfil de MDM. */
export function tokenOf(session: SuiteSession): SimulatedToken | null {
  const profile = currentProfileOf(session, 'MDM');
  const branchId = profile?.siteRef?.code;
  if (profile === null || branchId === undefined) return null;
  return { aud: MDM_AUDIENCE, tenant_id: DEMO_TENANT.tenantId, sub: session.user.id, name: session.user.fullName, role: profile.role, branch_id: branchId };
}

/**
 * Cómo la cabecera de MDM nombra los roles del token: los de serie del manifiesto y los propios del tenant. Sustituye al
 * `roleLabel` de `mdmModule`, que solo conoce los roles de MDM de producción. Un rol desconocido no se nombra (no abre MDM).
 */
export const PROTOTYPE_SYSTEM: SystemDescriptor = {
  code: 'MDM',
  roleLabel: (role) => resolveRole(role)?.name ?? null,
  // Como MDM: admite todas las sedes, porque segmenta solo por tenant.
  acceptsAllSites: true,
};

// --- Ajustes del panel, guardados en la pestaña ---------------------------------------------------------------------------

const SETTINGS_KEY = 'mdm.prototipo-acceso.v1';

export interface PrototypeSettings {
  readonly umsContracted: boolean;
  readonly panelOpen: boolean;
}

const DEFAULT_SETTINGS: PrototypeSettings = { umsContracted: false, panelOpen: false };

/** Los ajustes guardados; lo guardado es entrada no confiable: si no tiene la forma, los de partida. */
export function readSettings(storage: Storage): PrototypeSettings {
  try {
    const raw: unknown = JSON.parse(storage.getItem(SETTINGS_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS;
    const { umsContracted, panelOpen } = raw as Record<string, unknown>;
    return typeof umsContracted === 'boolean' && typeof panelOpen === 'boolean' ? { umsContracted, panelOpen } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function writeSettings(storage: Storage, settings: PrototypeSettings): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Almacenamiento bloqueado: los ajustes duran lo que la página.
  }
}

/** Primer caso de la especificación: Bruno Díaz en Callao, sin UMS. */
const FIRST_CASE = { userId: 'u-bruno', branchId: 'sede-callao' } as const;

/** Entra al prototipo con el primer caso y el panel abierto. */
export function startPrototype(open: (session: SuiteSession) => void, now: number = Date.now()): void {
  const person = DEMO_PEOPLE.find((item) => item.userId === FIRST_CASE.userId);
  if (person === undefined) return;
  writeSettings(globalThis.sessionStorage, { umsContracted: false, panelOpen: true });
  open(prototypeSession({ person, branchId: FIRST_CASE.branchId, umsContracted: false }, now));
}
