import {
  ALL_SITES,
  SUITE_CATALOG,
  businessUnitText,
  canChooseSite,
  currentGrantedProfile,
  currentSiteName,
  grantedProfiles,
  profileLabel,
  profileSiteText,
  roleText,
  siteLabel,
  sitesOf,
  type SuiteProfile,
  type SuiteSession,
  type SystemCode,
  type SystemDescriptor,
} from '@suite/contracts';
import { SESSION_TEXTS } from './session-texts.ts';

/** Una opción del cambio de perfil: «{Rol} · {Sede o Todas las sedes} · {Unidad o Todas las unidades}» (§3.3). */
export interface ProfileOption {
  readonly profileId: string;
  readonly label: string;
}

/** Lo que «Tu sesión» dice de UN sistema concedido (UX-SIL-001-A2 §3.2): el perfil vigente es por sistema (ADR-0287). */
export interface SystemSessionGroup {
  readonly code: SystemCode;
  /** «SIL — Sistema de Servicios Logísticos». */
  readonly heading: string;
  /** El rol del perfil vigente. */
  readonly role: string;
  /** Las sedes de todos los perfiles del sistema, por nombre, con «(actual)» en la del vigente si hay varias; o «Todas las sedes». */
  readonly sites: string;
  /** La unidad del perfil vigente: su código o «Todas las unidades». */
  readonly businessUnit: string;
  readonly currentProfileId: string;
  /** Los perfiles concedidos del sistema; con más de uno se ofrece «Cambiar perfil de {sigla}». */
  readonly options: readonly ProfileOption[];
}

/** El modelo de «Tu sesión»: solo lo que la UI pinta, derivado de la sesión (no autoriza nada, ADR-0165). */
export interface SessionOverview {
  /** «Unilog S.A.C. (UNILOG)». */
  readonly company: string;
  /**
   * La organización de MDM vinculada al tenant (F-3): la sesión aún no la trae (G-1135), así que siempre es `null` y la fila
   * no aparece. Nunca se muestra «Sin organización».
   */
  readonly organization: string | null;
  /** «Sede Callao» o «Todas las sedes». */
  readonly workSite: string;
  /** La persona tiene perfiles en más de una sede (D-030): se ofrece «Cambiar». */
  readonly canChangeSite: boolean;
  readonly systems: readonly SystemSessionGroup[];
  /** «Sesión iniciada a las 08:00; vence a las 16:00.» en hora de Lima. */
  readonly validity: string;
}

const LIMA_TIME = new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** La hora de Lima de un instante RFC 3339 ya validado por `parseSession`. */
export function limaTime(instant: string): string {
  return LIMA_TIME.format(new Date(instant));
}

/** La sede de trabajo como se nombra bajo el saludo de S-02 y en «Tu sesión»: con una sola sede, esa; sin elegir, todas. */
export function workSiteText(session: SuiteSession): string {
  const only = canChooseSite(session) ? undefined : sitesOf(session)[0];
  const name = currentSiteName(session) ?? only?.name ?? null;
  return name === null ? ALL_SITES : siteLabel(name);
}

function sitesText(group: readonly SuiteProfile[], currentId: string, systems: readonly SystemDescriptor[]): string {
  const byName = new Map<string, boolean>();
  for (const profile of group) {
    const name = profileSiteText(profile, systems);
    byName.set(name, (byName.get(name) ?? false) || profile.profileId === currentId);
  }
  // Con una sola sede no hay nada que distinguir: «(actual)» solo marca cuál de varias es la del perfil vigente.
  if (byName.size === 1) return [...byName.keys()].join('');
  return [...byName]
    .toSorted(([a], [b]) => a.localeCompare(b, 'es'))
    .map(([name, current]) => (current ? `${name} ${SESSION_TEXTS.current}` : name))
    .join(', ');
}

/** Los grupos por sistema concedido, en el orden de la rejilla de S-02 (alfabético por nombre canónico). */
function systemGroups(session: SuiteSession, systems: readonly SystemDescriptor[]): SystemSessionGroup[] {
  return systems
    .toSorted((a, b) => SUITE_CATALOG[a.code].name.localeCompare(SUITE_CATALOG[b.code].name, 'es'))
    .flatMap((system) => {
      const current = currentGrantedProfile(session, system);
      if (current === null) return [];
      const granted = grantedProfiles(session, system);
      return [
        {
          code: system.code,
          heading: `${system.code} — ${SUITE_CATALOG[system.code].name}`,
          role: roleText(current, systems),
          sites: sitesText(granted, current.profileId, systems),
          businessUnit: businessUnitText(current.businessUnit),
          currentProfileId: current.profileId,
          options: granted.map((profile) => ({ profileId: profile.profileId, label: profileLabel(profile, systems) })),
        },
      ];
    });
}

/** Deriva «Tu sesión» de la sesión y de los sistemas que registra el anfitrión. Función pura: se calcula en el render. */
export function sessionOverview(session: SuiteSession, systems: readonly SystemDescriptor[]): SessionOverview {
  return {
    company: `${session.tenant.name} (${session.tenant.code})`,
    organization: null,
    workSite: workSiteText(session),
    canChangeSite: canChooseSite(session),
    systems: systemGroups(session, systems),
    validity: SESSION_TEXTS.validity(limaTime(session.issuedAt), limaTime(session.expiresAt)),
  };
}

/** El chip de contexto de `compact` en S-02 (UX-SIL-001-A2 §3.4): «{tenant.code} · {Sede de trabajo}». */
export function homeChipText(session: SuiteSession): string {
  return `${session.tenant.code} · ${workSiteText(session)}`;
}

/** El chip de contexto de `compact` en un sistema (§3.4): «{Sede} · {Unidad}» de su perfil vigente. */
export function systemChipText(site: string, businessUnit: string): string {
  return `${site} · ${businessUnit}`;
}
