import { SITES, parseSession, type Site, type SiteRef, type SuiteSession } from '@suite/contracts';
import { getLocale } from '@suite/ui';

/**
 * SESIÓN DE MDM DESDE EL GATEWAY DE LA SUITE (PI-SSM-SSO-001 H4, PT 1.9a-b; `satelite_ssm/src/apps/suite-gateway`).
 *
 * Con `VITE_MDM_SESSION=gateway`, MDM se sirve en el MISMO origen que el shell (`/mdm/`) y su sesión es la del gateway: la
 * cookie `__Host-suite` (HttpOnly) que el navegador ya tiene por el shell. MDM no ve tokens ni pide clave: si el gateway aún
 * no tiene el subticket de MDM, navega a `/auth/mdm/login` y UMS vuelve sin pantalla de acceso, porque la sesión de la suite
 * sigue viva (SSO, ADR-0245 D3). Todo lo que se lee del gateway es entrada no confiable: la sesión se arma y se valida con el
 * mismo contrato `SuiteSession` que la de prueba (falla cerrado).
 */

declare global {
  interface ImportMetaEnv {
    /** `gateway`: la sesión la da el gateway de la suite (H4). Ausente: la sesión de prueba propia de MDM (D-051). */
    readonly VITE_MDM_SESSION?: 'gateway';
  }
}

export const GATEWAY_SESSION_ENABLED: boolean = import.meta.env.VITE_MDM_SESSION === 'gateway';

/** Rutas del gateway para MDM, relativas al origen de la suite. */
export const MDM_GATEWAY = {
  session: '/auth/mdm/session',
  login: '/auth/mdm/login',
  logout: '/auth/mdm/logout',
  legacyAddresses: '/auth/legacy-addresses',
} as const;

/** Cookie (legible) y cabecera del token anti-CSRF de doble envío del gateway (ADR-0165). */
export const CSRF_COOKIE = 'gw-csrf';
export const CSRF_HEADER = 'X-CSRF-Token';

/** Lo que `GET /auth/mdm/session` entrega: persona, tenant, perfil y sede, sin tokens. */
export interface GatewaySessionView {
  readonly person: { readonly username: string; readonly name?: string | null };
  readonly tenant: { readonly code: string; readonly name?: string | null };
  readonly profile: { readonly id?: string | null; readonly system?: string | null; readonly role?: string | null };
  readonly branch?: { readonly code: string } | null;
  /** Los scopes del token de MDM: las opciones del menú que UMS concede (G-163 de SSM). */
  readonly scopes?: readonly string[];
  readonly startedAt: string;
  readonly expiresAt: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const textOf = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** Dos letras para el avatar: las iniciales del nombre y el apellido, o las dos primeras del usuario. */
export function initialsOf(name: string): string {
  const [first = 'MD', second] = name.split(/[\s._@-]+/u).filter((w) => /\p{L}/u.test(w));
  const letters = second === undefined ? first.slice(0, 2) : `${first.charAt(0)}${second.charAt(0)}`;
  return letters.padEnd(2, letters.charAt(0)).toUpperCase();
}

/** La sede del catálogo `SITES` con ese código de sucursal (`CALLAO` → `Callao`), o `null` si está fuera del catálogo. */
export function siteOfBranch(code: string): Site | null {
  return SITES.find((site) => site.toUpperCase() === code.toUpperCase()) ?? null;
}

/** Lo mínimo de la vista para abrir MDM: persona, tenant y un rol de un perfil de MDM; `null` si falta algo. */
function essentialsOf(value: unknown): { username: string; tenantCode: string; role: string; view: Record<string, unknown> } | null {
  if (!isObject(value) || !isObject(value.person) || !isObject(value.tenant) || !isObject(value.profile)) return null;
  const username = textOf(value.person.username);
  const tenantCode = textOf(value.tenant.code);
  const role = textOf(value.profile.role);
  const mdm = textOf(value.profile.system)?.toUpperCase() === 'MDM';
  return username === null || tenantCode === null || role === null || !mdm ? null : { username, tenantCode, role, view: value };
}

/** La sede del perfil: `site` si está en el catálogo y `siteRef` con el código de la sucursal; sin sede, ambas `null`. */
function branchOf(value: unknown): { site: Site | null; siteRef: SiteRef | null } {
  const code = isObject(value) ? textOf(value.code) : null;
  if (code === null) return { site: null, siteRef: null };
  const site = siteOfBranch(code);
  return { site, siteRef: { code, name: site ?? code, mdmReferenceId: null } };
}

const field = (value: unknown, key: string): unknown => (isObject(value) ? value[key] : undefined);

/**
 * La sesión de la suite a partir de la vista del gateway, o `null` si la vista no es válida o no es de MDM. Un perfil = una
 * sede (ADR-0280 D5): el token trae una sola, por `branch_code` (G-090); sin sede, MDM no deja entrar (US-SIL-004 esc. 4).
 */
export function sessionFromView(value: unknown): SuiteSession | null {
  const essentials = essentialsOf(value);
  if (essentials === null) return null;
  const { username, tenantCode, role, view } = essentials;
  const fullName = textOf(field(view.person, 'name')) ?? username;
  const { site, siteRef } = branchOf(view.branch);
  const profileId = textOf(field(view.profile, 'id')) ?? `${username}:MDM:${siteRef?.code ?? 'SIN_SEDE'}`;
  return parseSession({
    version: 1,
    sessionId: `gw:${tenantCode}:${username}`,
    user: { id: username, fullName, firstName: fullName.split(/\s+/u)[0], initials: initialsOf(fullName) },
    tenant: { code: tenantCode, name: textOf(field(view.tenant, 'name')) ?? tenantCode },
    issuedAt: view.startedAt,
    expiresAt: view.expiresAt,
    profiles: [{ profileId, system: 'MDM', role, site, siteRef }],
    currentProfileBySystem: { MDM: profileId },
    currentSite: site,
    ...(siteRef === null ? {} : { currentSiteRef: siteRef }),
  });
}

/** Los scopes de la vista, en minúsculas y sin repetir; lo que no es una lista de textos se descarta (falla cerrado: ninguno). */
export function scopesFromView(value: unknown): readonly string[] {
  const scopes = field(value, 'scopes');
  if (!Array.isArray(scopes)) return [];
  return [...new Set(scopes.map(textOf).filter((s): s is string => s !== null).map((s) => s.toLowerCase()))];
}

/** Resultado de leer la sesión: abierta (con los scopes del token), sin sesión de MDM (hay que entrar) o el gateway no respondió. */
export type GatewayRead =
  | { readonly type: 'open'; readonly session: SuiteSession; readonly scopes: readonly string[] }
  | { readonly type: 'none' }
  | { readonly type: 'error' };

/** `GET /auth/mdm/session`: 200 con una vista válida abre; 401 es «sin sesión»; lo demás, error (no se reintenta en bucle). */
export async function readGatewaySession(fetcher: typeof fetch = globalThis.fetch): Promise<GatewayRead> {
  try {
    const response = await fetcher(MDM_GATEWAY.session, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (response.status === 401) return { type: 'none' };
    if (!response.ok) return { type: 'error' };
    const view: unknown = await response.json();
    const session = sessionFromView(view);
    return session === null ? { type: 'error' } : { type: 'open', session, scopes: scopesFromView(view) };
  } catch {
    return { type: 'error' };
  }
}

/** Ruta de vuelta segura: solo una ruta propia de MDM (`/mdm/…`); cualquier otra vuelve al inicio de MDM. */
export function safeReturnPath(path: string): string {
  return /^\/mdm(\/[^\\]*)?$/u.test(path) && !path.startsWith('//') ? path : '/mdm/business-partners';
}

/**
 * `/auth/mdm/login?returnTo=…&ui_locales=…&tenant_hint=…`: el acceso de UMS abre en el idioma elegido (D-086). La pista solo
 * preselecciona; el tenant lo decide el token (G-045).
 */
export function loginUrl(returnTo: string, tenantHint?: string): string {
  const query = new URLSearchParams({ returnTo: safeReturnPath(returnTo), ui_locales: getLocale() });
  if (tenantHint !== undefined) query.set('tenant_hint', tenantHint);
  return `${MDM_GATEWAY.login}?${query.toString()}`;
}

function csrfToken(cookies: string): string {
  const pair = cookies.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${CSRF_COOKIE}=`));
  return pair === undefined ? '' : decodeURIComponent(pair.slice(CSRF_COOKIE.length + 1));
}

/**
 * `POST /auth/mdm/logout`: cierra SOLO MDM en el gateway; la sesión de la suite y las demás aplicaciones siguen abiertas
 * (D-031 de SSM). Sin red, la sesión local ya se cerró y el subticket vencerá en el gateway.
 */
export async function signOutOfGateway(fetcher: typeof fetch = globalThis.fetch, cookies: string = globalThis.document.cookie): Promise<void> {
  try {
    await fetcher(MDM_GATEWAY.logout, {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { [CSRF_HEADER]: csrfToken(cookies) },
    });
  } catch {
    // Sin red: se sigue hacia el lanzador.
  }
}

/**
 * `POST /auth/legacy-addresses/mdm-<área>`: el gateway cuenta el uso de una dirección en español (D-105; D-106 de SSM). Va sin
 * cookies y no se espera: si falla, la persona no lo nota. Sin gateway no hay a quién avisar.
 */
export function reportLegacyAddress(area: string): void {
  if (!GATEWAY_SESSION_ENABLED) return;
  void globalThis
    .fetch(`${MDM_GATEWAY.legacyAddresses}/mdm-${area}`, { method: 'POST', credentials: 'omit', keepalive: true })
    .catch(() => undefined);
}
