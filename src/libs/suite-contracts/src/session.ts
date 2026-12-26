import { isSite, isSystemCode, type Site, type SystemCode } from './systems.ts';
import { isTenantCode, type SignInTenant } from './tenants.ts';

/**
 * Referencia a la sede tal como la publica su origen (G-427; organizacion_arch#ADR-0249): `code` es el código de la sucursal de UMS
 * (`UNI_CALLAO`) o, si la sucursal es la proyección de una sede de MDM, el código de esa sede en MDM (organizacion-ums#G-577);
 * `name` su nombre visible y `mdmReferenceId` el identificador de la sede en MDM si la sucursal lo trae, o `null`.
 * Desde el paso 3 (D-952) la web identifica y compara la sede por `code` (ver `WorkSite`); `site` queda como dato de
 * compatibilidad (expand/contract): un emisor anterior lo envía sin `siteRef` y una sede fuera de `SITES` llega con `site: null`.
 */
export interface SiteRef {
  readonly code: string;
  readonly name: string;
  readonly mdmReferenceId: string | null;
}

/**
 * La unidad de negocio de MDM a la que el administrador acotó un perfil (organizacion_arch#ADR-0296 D5-D6). Solo el código: UMS
 * publica `businessUnitCode` en el perfil del grafo (auth-graph 2.7.0) y no conoce su nombre. La unidad es de cada perfil, por
 * sistema (D6.4; organizacion_arch#ADR-0287: el perfil vigente es por sistema): no existe una unidad vigente de la sesión.
 */
export interface BusinessUnitRef {
  readonly code: string;
}

/** Perfil activo de una persona en un sistema. En el portal real lo publica UMS (G-107). */
export interface SuiteProfile {
  readonly profileId: string;
  readonly system: SystemCode;
  /** Para SIL, un `Rol` de `@sil/contracts`; para los demás sistemas, texto libre que no se interpreta. */
  readonly role: string;
  /**
   * La sede del perfil por su nombre en el catálogo `SITES` (compatibilidad, D-952), o `null`: o el perfil no tiene sede
   * concreta (`OrgWide` en UMS, también `siteRef: null`) o su sede está fuera de `SITES` y solo la nombra `siteRef`. Sin
   * `site` ni `siteRef`, un sistema que admite todas las sedes —MDM— lo lee como «Todas las sedes» (D-030); uno que no —SIL—,
   * como un usuario sin sede registrada, que no ingresa (US-SIL-004 escenario 4).
   */
  readonly site: Site | null;
  /**
   * La sucursal del perfil (G-427, opcional): ausente si el emisor aún no la envía, `null` si el perfil no tiene sucursal.
   * Con ella la sede del perfil es `siteRef.code` (D-952), venga o no `site`.
   */
  readonly siteRef?: SiteRef | null;
  /**
   * La unidad de negocio a la que está acotado el perfil (organizacion_arch#ADR-0296 D6.4, opcional y aditivo): ausente si el emisor
   * aún no la envía o el perfil no está acotado, `null` si no está acotado. Ausente o `null` = todas las unidades heredadas del
   * tenant que usan el sistema. Un perfil acotado a una unidad ya no vigente sigue acotado: muestra vacío (D6.1).
   */
  readonly businessUnit?: BusinessUnitRef | null;
}

export interface SuiteUser {
  readonly id: string;
  readonly fullName: string;
  readonly firstName: string;
  readonly initials: string;
}

/**
 * Sesión de la suite del prototipo (anexo A1, §7.1). Inmutable y SIN credenciales ni tokens: es
 * un contrato de mock que reemplaza el portal real (G-124, G-176). No lleva `menuAccess`,
 * `scopes` ni `featureFlags` (G-125).
 */
export interface SuiteSession {
  readonly version: 1;
  readonly sessionId: string;
  readonly user: SuiteUser;
  /** El inquilino con el que se inició sesión (D-029): acota todo lo que la sesión concede. */
  readonly tenant: SignInTenant;
  readonly issuedAt: string;
  /** Fin ABSOLUTO de la sesión (tope de jornada); la actividad no lo mueve. */
  readonly expiresAt: string;
  /**
   * Fin por INACTIVIDAD (SU-30), opcional y aditivo: ausente si el emisor aún no lo envía. Lo desliza la actividad de la persona
   * (`POST /api/auth/activity`, `SuiteGateway.recordActivity`), no el sondeo automático (`X-Suite-Background`). Instante ISO 8601.
   */
  readonly idleExpiresAt?: string;
  readonly profiles: readonly SuiteProfile[];
  readonly currentProfileBySystem: Readonly<Partial<Record<SystemCode, string>>>;
  /**
   * La sede de trabajo de S-02 por su nombre en `SITES` (compatibilidad), o `null`: se trabaja en todas (D-030) o la sede
   * elegida está fuera de `SITES` y solo la nombra `currentSiteRef`. Siempre una sede de la sesión.
   */
  readonly currentSite: Site | null;
  /**
   * La sucursal de la sede de trabajo (G-427, opcional): la de un perfil de esa sede; `null` sin sede de trabajo o sin
   * referencia. Con ella la sede de trabajo es `currentSiteRef.code` (D-952), aunque `currentSite` sea `null`.
   */
  readonly currentSiteRef?: SiteRef | null;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' && value.length <= 200 ? value : null;
}

function instant(value: unknown): string | null {
  const t = text(value);
  return t !== null && Number.isFinite(Date.parse(t)) ? t : null;
}

function parseUser(value: unknown): SuiteUser | null {
  if (!isObject(value)) return null;
  const id = text(value.id);
  const fullName = text(value.fullName);
  const firstName = text(value.firstName);
  const initials = text(value.initials);
  if (id === null || fullName === null || firstName === null || initials?.length !== 2) return null;
  return { id, fullName, firstName, initials };
}

/** La sede de UMS: una del catálogo, `null` si el usuario no tiene sede, `undefined` si el dato no es válido. */
function siteOf(value: unknown): Site | null | undefined {
  if (value === null) return null;
  return isSite(value) ? value : undefined;
}

function parseTenant(value: unknown): SignInTenant | null {
  if (!isObject(value)) return null;
  const name = text(value.name);
  if (!isTenantCode(value.code) || name === null) return null;
  return { code: value.code, name };
}

/** Códigos de sucursal como los de UMS (`UNI_CALLAO`): letras, dígitos, `_`, `-` y `.`; nada que pueda pintar otra cosa. */
const SITE_CODE = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * Una referencia de sede: `null` si viene nula, `undefined` si no cumple la forma. Su ausencia la decide quien llama (expand
 * de expand/contract: el emisor puede no enviarla todavía).
 */
function siteRefOf(value: unknown): SiteRef | null | undefined {
  if (value === null) return null;
  if (!isObject(value)) return undefined;
  const code = typeof value.code === 'string' && SITE_CODE.test(value.code) ? value.code : null;
  const name = text(value.name);
  const mdmReferenceId = value.mdmReferenceId === null ? null : text(value.mdmReferenceId);
  if (code === null || name === null || (value.mdmReferenceId !== null && mdmReferenceId === null)) return undefined;
  return { code, name, mdmReferenceId };
}

/**
 * `siteRef` de un perfil: ausente → `{}`; `undefined` si no cumple la forma. Puede venir con `site: null` (D-952): es una
 * sede fuera de `SITES`, que solo nombra la sucursal.
 */
function profileSiteRef(value: Record<string, unknown>): { readonly siteRef?: SiteRef | null } | undefined {
  if (!('siteRef' in value) || value.siteRef === undefined) return {};
  const siteRef = siteRefOf(value.siteRef);
  return siteRef === undefined ? undefined : { siteRef };
}

/** Longitud máxima del código de unidad de negocio: la de MDM (`nvarchar(50)`) y la de `businessUnitCode` en auth-graph 2.7.0. */
const BUSINESS_UNIT_CODE_MAX_LENGTH = 50;

/** Caracteres de control: un código que los trae no es un código de MDM, es entrada alterada. */
const CONTROL_CHARACTERS = /\p{Cc}/u;

/**
 * `businessUnit` de un perfil (organizacion_arch#ADR-0296 D6.4): ausente → `{}` (sesiones anteriores siguen valiendo); `undefined`
 * si no cumple la forma. El código de MDM es texto libre de hasta 50 caracteres: no se reescribe ni se recorta.
 */
function profileBusinessUnit(value: Record<string, unknown>): { readonly businessUnit?: BusinessUnitRef | null } | undefined {
  if (!('businessUnit' in value) || value.businessUnit === undefined) return {};
  const unit = value.businessUnit;
  if (unit === null) return { businessUnit: null };
  if (!isObject(unit)) return undefined;
  const code = unit.code;
  if (
    typeof code !== 'string' ||
    code.trim() === '' ||
    code !== code.trim() ||
    code.length > BUSINESS_UNIT_CODE_MAX_LENGTH ||
    CONTROL_CHARACTERS.test(code)
  ) {
    return undefined;
  }
  return { businessUnit: { code } };
}

function parseProfile(value: unknown): SuiteProfile | null {
  if (!isObject(value)) return null;
  const profileId = text(value.profileId);
  const role = text(value.role);
  const site = siteOf(value.site);
  if (profileId === null || role === null || !isSystemCode(value.system) || site === undefined) return null;
  const siteRef = profileSiteRef(value);
  const businessUnit = profileBusinessUnit(value);
  if (siteRef === undefined || businessUnit === undefined) return null;
  return { profileId, system: value.system, role, site, ...siteRef, ...businessUnit };
}

function parseProfiles(value: unknown): SuiteProfile[] | null {
  if (!Array.isArray(value)) return null;
  const profiles: SuiteProfile[] = [];
  for (const raw of value as unknown[]) {
    const profile = parseProfile(raw);
    if (profile === null) return null;
    profiles.push(profile);
  }
  return profiles;
}

function parseCurrentProfiles(value: unknown, profiles: readonly SuiteProfile[]): Partial<Record<SystemCode, string>> | null {
  if (!isObject(value)) return null;
  const current: Partial<Record<SystemCode, string>> = {};
  for (const [code, id] of Object.entries(value)) {
    // Un perfil vigente que la sesión no concede no es una preferencia: es una sesión alterada.
    if (!isSystemCode(code) || typeof id !== 'string' || !profiles.some((p) => p.profileId === id && p.system === code)) return null;
    current[code] = id;
  }
  return current;
}

/** `undefined` si es inválida: una sede de trabajo que ningún perfil concede no es una preferencia, es una sesión alterada. */
function parseCurrentSite(value: unknown, profiles: readonly SuiteProfile[]): Site | null | undefined {
  if (value === null) return null;
  return isSite(value) && profiles.some((p) => p.site === value) ? value : undefined;
}

/**
 * Lo guardado en `sessionStorage` es entrada no confiable (ADR-0109 P-FE-06): se valida campo a
 * campo y cualquier incoherencia descarta la sesión entera; nunca se completa a ojo.
 */
/** Lo que la sesión trae de su emisión: identificador, persona, inquilino e instantes. */
function parseIssue(value: Record<string, unknown>): Pick<SuiteSession, 'sessionId' | 'user' | 'tenant' | 'issuedAt' | 'expiresAt'> | null {
  const sessionId = text(value.sessionId);
  const user = parseUser(value.user);
  const tenant = parseTenant(value.tenant);
  const issuedAt = instant(value.issuedAt);
  const expiresAt = instant(value.expiresAt);
  if (sessionId === null || user === null || tenant === null || issuedAt === null || expiresAt === null) return null;
  return { sessionId, user, tenant, issuedAt, expiresAt };
}

/** `idleExpiresAt` (aditivo): ausente o `null` → `{}`; `undefined` si viene y no es un instante. */
function parseIdleExpiry(value: Record<string, unknown>): { readonly idleExpiresAt?: string } | undefined {
  if (value.idleExpiresAt === undefined || value.idleExpiresAt === null) return {};
  const idleExpiresAt = instant(value.idleExpiresAt);
  return idleExpiresAt === null ? undefined : { idleExpiresAt };
}

/**
 * `currentSiteRef` (G-427): ausente → `{}`; `undefined` si no cumple la forma o no es la sucursal de la sede de trabajo. Con
 * `currentSite`, debe ser la de un perfil de esa sede si alguno la trae. Con `currentSite: null` (D-952) solo vale la sucursal
 * de perfiles sin `site`, es decir, una sede fuera de `SITES` que la sesión concede; si no, es «todas las sedes» y no lleva.
 */
function parseCurrentSiteRef(
  value: Record<string, unknown>,
  profiles: readonly SuiteProfile[],
  currentSite: Site | null,
): { readonly currentSiteRef?: SiteRef | null } | undefined {
  if (!('currentSiteRef' in value) || value.currentSiteRef === undefined) return {};
  const ref = siteRefOf(value.currentSiteRef);
  if (ref === undefined) return undefined;
  if (ref === null) return { currentSiteRef: null };
  if (currentSite === null) {
    const holders = profiles.filter((p) => p.siteRef?.code === ref.code);
    return holders.length > 0 && holders.every((p) => p.site === null) ? { currentSiteRef: ref } : undefined;
  }
  const known = profiles.flatMap((p) => (p.site === currentSite && p.siteRef ? [p.siteRef.code] : []));
  return known.length === 0 || known.includes(ref.code) ? { currentSiteRef: ref } : undefined;
}

export function parseSession(value: unknown): SuiteSession | null {
  if (!isObject(value) || value.version !== 1) return null;
  const issue = parseIssue(value);
  const profiles = parseProfiles(value.profiles);
  if (issue === null || profiles === null) return null;
  const currentProfileBySystem = parseCurrentProfiles(value.currentProfileBySystem, profiles);
  if (currentProfileBySystem === null) return null;
  const currentSite = parseCurrentSite(value.currentSite, profiles);
  if (currentSite === undefined) return null;
  const currentSiteRef = parseCurrentSiteRef(value, profiles, currentSite);
  if (currentSiteRef === undefined) return null;
  const idle = parseIdleExpiry(value);
  if (idle === undefined) return null;
  return { version: 1, ...issue, ...idle, profiles, currentProfileBySystem, currentSite, ...currentSiteRef };
}

/** Texto crudo (p. ej. de `sessionStorage`) a sesión; el JSON inválido es «sin sesión». */
export function parseRawSession(raw: string | null): SuiteSession | null {
  if (raw === null) return null;
  try {
    return parseSession(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function profilesOf(session: SuiteSession, system: SystemCode): readonly SuiteProfile[] {
  return session.profiles.filter((p) => p.system === system);
}

/** Perfil con el que se abre el sistema: el vigente de la sesión o, si no hay, el primero concedido. */
export function currentProfileOf(session: SuiteSession, system: SystemCode): SuiteProfile | null {
  const granted = profilesOf(session, system);
  const id = session.currentProfileBySystem[system];
  return granted.find((p) => p.profileId === id) ?? granted[0] ?? null;
}

/**
 * Una sede como la identifica y la muestra la web (D-952, paso 3 de G-427): `code` es su identidad —el código de la sucursal
 * (`siteRef.code`, que es el código de MDM si la sucursal es su proyección) o, si el emisor aún no envía `siteRef`, el nombre
 * de `site`— y `name`, lo que se muestra. No se usa `mdmReferenceId` como identidad: cuando existe, `code` ya es el código de
 * la misma sede en MDM, y mezclar dos claves partiría una sede en dos.
 */
export interface WorkSite {
  readonly code: string;
  readonly name: string;
}

type SiteHolder = Pick<SuiteProfile, 'site' | 'siteRef'>;

/**
 * La sede de un perfil, o `null` si no tiene (`OrgWide`). Un perfil de un emisor anterior (con `site` y sin `siteRef`) toma la
 * sucursal de otro perfil de la misma sede en `context`, si alguno la trae: así una sesión mixta no parte la sede en dos.
 */
export function profileWorkSite(profile: SiteHolder, context: readonly SiteHolder[] = []): WorkSite | null {
  const ref = profile.siteRef ?? (profile.site === null ? null : context.find((p) => p.site === profile.site && p.siteRef)?.siteRef);
  if (ref) return { code: ref.code, name: ref.name };
  return profile.site === null ? null : { code: profile.site, name: profile.site };
}

/** Las sedes concretas de los perfiles, sin repetir y por nombre; los perfiles de todas las sedes no suman ninguna. */
export function sitesOf(session: Pick<SuiteSession, 'profiles'>): WorkSite[] {
  const byCode = new Map<string, WorkSite>();
  for (const profile of session.profiles) {
    const site = profileWorkSite(profile, session.profiles);
    if (site !== null && !byCode.has(site.code)) byCode.set(site.code, site);
  }
  return [...byCode.values()].toSorted((a, b) => a.name.localeCompare(b.name, 'es'));
}

/**
 * S-02 deja elegir la sede de trabajo solo si la persona tiene perfiles en más de una (D-030): con una sola,
 * los perfiles de todas las sedes no cambian lo que ve, y elegir sería una pregunta sin consecuencia.
 */
export function canChooseSite(session: Pick<SuiteSession, 'profiles'>): boolean {
  return sitesOf(session).length > 1;
}

/**
 * La sede de trabajo con la que abre una sesión nueva que NO la trae: la única que tiene; con varias o ninguna, todas
 * (`null`). La sesión que emite el servidor es la fuente de verdad: si trae `currentSite` o `currentSiteRef`, la web abre
 * en esa sede (el adaptador del gateway la adopta tal cual) y esta función no decide. Solo la usan las sesiones que construye
 * el propio cliente: el mock y los ayudantes de prueba.
 */
export function initialSite(profiles: readonly SuiteProfile[]): WorkSite | null {
  const sites = sitesOf({ profiles });
  return sites.length === 1 ? (sites[0] ?? null) : null;
}

/**
 * Los perfiles que valen en la sede de trabajo (por su código, D-952): los de esa sede y los de todas las sedes; sin sede
 * elegida, todos. `context` son los perfiles de la sesión, para resolver la sede de un perfil sin `siteRef`.
 */
export function profilesInSite(profiles: readonly SuiteProfile[], siteCode: string | null, context: readonly SuiteProfile[] = profiles): SuiteProfile[] {
  return profiles.filter((p) => {
    if (siteCode === null) return true;
    const site = profileWorkSite(p, context);
    return site === null || site.code === siteCode;
  });
}

/** La sede de una sesión con ese código, o `undefined` si ningún perfil la concede. */
export function workSiteIn(session: Pick<SuiteSession, 'profiles'>, siteCode: string): WorkSite | undefined {
  return sitesOf(session).find((site) => site.code === siteCode);
}

/** El código de la sede de trabajo (D-952): el de `currentSiteRef` o, sin él, el de la sede `currentSite`; `null` = todas. */
export function currentSiteCode(session: Pick<SuiteSession, 'profiles' | 'currentSite' | 'currentSiteRef'>): string | null {
  if (session.currentSiteRef) return session.currentSiteRef.code;
  if (session.currentSite === null) return null;
  return profileWorkSite({ site: session.currentSite }, session.profiles)?.code ?? session.currentSite;
}

/**
 * Los campos de la sesión para la sede de trabajo con ese código (`null`: todas): `currentSite` con el nombre de `SITES` si
 * la sede lo tiene (compatibilidad) y `currentSiteRef` con su sucursal si algún perfil la trae. `undefined` si la sede no es
 * de la sesión.
 */
export function workSiteFields(
  session: Pick<SuiteSession, 'profiles'>,
  siteCode: string | null,
): Pick<SuiteSession, 'currentSite' | 'currentSiteRef'> | undefined {
  if (siteCode === null) return { currentSite: null, currentSiteRef: null };
  const holders = session.profiles.filter((p) => profileWorkSite(p, session.profiles)?.code === siteCode);
  if (holders.length === 0) return undefined;
  return {
    currentSite: holders.find((p) => p.site !== null)?.site ?? null,
    currentSiteRef: holders.find((p) => p.siteRef)?.siteRef ?? null,
  };
}

/** El nombre visible de la sede con ese código: el de su sucursal o, sin ella, el código (que es el nombre de `site`). */
export function siteNameIn(session: Pick<SuiteSession, 'profiles'>, siteCode: string): string {
  return workSiteIn(session, siteCode)?.name ?? siteCode;
}

/** El nombre visible de la sede de trabajo: `currentSiteRef` si viene y, si no, el de la sede `currentSite`; `null` = todas. */
export function currentSiteName(session: Pick<SuiteSession, 'profiles' | 'currentSite' | 'currentSiteRef'>): string | null {
  const code = currentSiteCode(session);
  if (code === null) return null;
  return session.currentSiteRef?.name ?? siteNameIn(session, code);
}

/**
 * Palabras con las que un nombre de sucursal ya dice qué es («Sucursal Paita», «Operaciones Callao»): ante ellas no se
 * antepone «Sede». Se comparan sin mayúsculas ni tildes.
 */
const SITE_KIND_WORDS = new Set(['sede', 'sucursal', 'operaciones', 'oficina', 'almacen', 'planta', 'deposito', 'terminal', 'agencia']);

function normalizedFirstWord(name: string): string {
  const [first = ''] = name.trim().split(/\s+/u);
  return first.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/**
 * «Sede Callao» para un nombre corto del catálogo; el nombre tal cual si ya empieza por un tipo de sede («Sucursal
 * Piura», no «Sede Sucursal Piura»). Función pura: solo da forma al texto.
 */
export function siteLabel(name: string): string {
  const trimmed = name.trim();
  return SITE_KIND_WORDS.has(normalizedFirstWord(trimmed)) ? trimmed : `Sede ${trimmed}`;
}
