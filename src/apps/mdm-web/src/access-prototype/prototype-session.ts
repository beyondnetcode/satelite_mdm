import { currentProfileOf, type SiteRef, type SuiteProfile, type SuiteSession, type SystemDescriptor } from '@suite/contracts';
import { sessionWindow } from '../session/mdm-session.ts';
import { DEMO_BRANCHES, DEMO_PEOPLE, DEMO_TENANT, type DemoBranch, type DemoPerson } from './access-data.ts';
import { MDM_AUDIENCE, launchesMdm, type SimulatedToken } from './access-model.ts';
import { branchRecordOf } from './demo-records.ts';
import { ACCESS_TEXTS as T } from './texts.ts';

/*
 * SESIÓN DEL PROTOTIPO «niveles de acceso». Es la forma en que MDM autónomo recibe a la persona: el token solo dice quién es y de
 * qué tenant (AA-SSM-004 R-3), y la sede es un filtro de MDM (R-6). Por eso la sesión lleva, para quien lanza MDM, una sede de
 * trabajo por cada opción del filtro: «Todas las sedes» y cada sede del tenant. Las sedes de la especificación no están en el
 * catálogo `SITES` de la suite, así que llegan solo como sucursal (`siteRef`, D-952). «Todas las sedes» es una sucursal sin id de
 * MDM. La sede elegida decide qué roles suman, pero NO filtra los datos: MDM segmenta solo por tenant (D-059). No hay
 * credenciales: es un mock (G-124).
 */

const SESSION_PREFIX = 'mdm-prototipo';

/** Código de la sucursal que representa «Todas las sedes» en la sesión del prototipo. */
export const ALL_BRANCHES_CODE = 'todas';

/** Lo que se elige en el panel: la persona y el filtro de sede (`null`: «Todas las sedes»). */
export interface PrototypeChoice {
  readonly person: DemoPerson;
  readonly branchId: string | null;
}

/** El rol del perfil: ninguno en el token; dentro de MDM lo resuelve el UMS del tenant o el predeterminado. */
const PROFILE_ROLE = 'MDM';

function profileIdOf(userId: string, code: string): string {
  return `${userId}:MDM:${code}`;
}

function siteRefOf(branch: DemoBranch | null): SiteRef {
  if (branch === null) return { code: ALL_BRANCHES_CODE, name: T.allBranches, mdmReferenceId: null };
  return { code: branch.branchId, name: branch.name, mdmReferenceId: branchRecordOf(branch.branchId)?.recordId ?? null };
}

/** El perfil de MDM de la persona en cada opción del filtro de sede. El rol del perfil solo se muestra: el token no lo lleva. */
function profilesOf(person: DemoPerson): SuiteProfile[] {
  if (!launchesMdm(person.userId)) return [];
  return [null, ...DEMO_BRANCHES].map((branch) => {
    const siteRef = siteRefOf(branch);
    return { profileId: profileIdOf(person.userId, siteRef.code), system: 'MDM', role: PROFILE_ROLE, site: null, siteRef };
  });
}

function initialsOf(fullName: string): string {
  const [first = '', last = ''] = fullName.split(' ');
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

/** La sesión de la persona en el tenant DEMO. Diego, sin MDM en el nivel base, recibe una sesión sin perfiles de MDM. */
export function prototypeSession(choice: PrototypeChoice, now: number = Date.now()): SuiteSession {
  const { person } = choice;
  const profiles = profilesOf(person);
  const current = profiles.find((profile) => profile.siteRef?.code === (choice.branchId ?? ALL_BRANCHES_CODE)) ?? profiles[0];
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

/** El token de MDM que representa la sesión: la persona y el tenant. `null` si no tiene perfil de MDM. */
export function tokenOf(session: SuiteSession): SimulatedToken | null {
  if (currentProfileOf(session, 'MDM') === null) return null;
  return { aud: MDM_AUDIENCE, tenant_id: DEMO_TENANT.tenantId, sub: session.user.id, name: session.user.fullName };
}

/** El filtro de sede de la sesión: la sede de trabajo o, con «Todas las sedes» o sin perfil, `null`. */
export function branchFilterOf(session: SuiteSession): string | null {
  const code = currentProfileOf(session, 'MDM')?.siteRef?.code;
  return code === undefined || code === ALL_BRANCHES_CODE ? null : code;
}

/**
 * Cómo la cabecera de MDM nombra el perfil: «Acceso a MDM». El rol que de verdad aplica lo nombra el acceso simulado
 * (`roleLabel` de `MdmAccessOverride`), porque sale de la consulta al UMS del tenant, no del perfil.
 */
export const PROTOTYPE_SYSTEM: SystemDescriptor = {
  code: 'MDM',
  roleLabel: (role) => (role === PROFILE_ROLE ? T.profileRole : null),
  // Como MDM: admite todas las sedes, porque segmenta solo por tenant.
  acceptsAllSites: true,
};

// --- Ajustes del panel, guardados en la pestaña ---------------------------------------------------------------------------

const SETTINGS_KEY = 'mdm.prototipo-acceso.v2';

export interface PrototypeSettings {
  /** La contratación de `UMS` que MDM proyecta de SSM (`ssm.tenant.estado`). */
  readonly umsContracted: boolean;
  /** Simula que el UMS del tenant no responde (D-P10). */
  readonly umsDown: boolean;
  readonly panelOpen: boolean;
}

const DEFAULT_SETTINGS: PrototypeSettings = { umsContracted: false, umsDown: false, panelOpen: false };

/** Los ajustes guardados; lo guardado es entrada no confiable: si no tiene la forma, los de partida. */
export function readSettings(storage: Storage): PrototypeSettings {
  try {
    const raw: unknown = JSON.parse(storage.getItem(SETTINGS_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return DEFAULT_SETTINGS;
    const { umsContracted, umsDown, panelOpen } = raw as Record<string, unknown>;
    return typeof umsContracted === 'boolean' && typeof umsDown === 'boolean' && typeof panelOpen === 'boolean' ? { umsContracted, umsDown, panelOpen } : DEFAULT_SETTINGS;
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

/** Primer caso: Ana Torres en «Todas las sedes», sin UMS, con el rol predeterminado (todo MDM, AA-SSM-004 D-P1). */
const FIRST_CASE = { userId: 'u-ana', branchId: null } as const;

/** Entra al prototipo con el primer caso y el panel abierto. */
export function startPrototype(open: (session: SuiteSession) => void, now: number = Date.now()): void {
  const person = DEMO_PEOPLE.find((item) => item.userId === FIRST_CASE.userId);
  if (person === undefined) return;
  writeSettings(globalThis.sessionStorage, { umsContracted: false, umsDown: false, panelOpen: true });
  open(prototypeSession({ person, branchId: FIRST_CASE.branchId }, now));
}
