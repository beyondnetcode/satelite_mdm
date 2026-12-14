/*
 * Contrato del navegador con el gateway único (ADR-0281 aceptado, sin activar:
 * spike D13 pendiente). El navegador habla SOLO con el mismo origen bajo `/api/<sistema>`: sin CORS, sin
 * tokens (la sesión vive en la cookie `__Host-` HttpOnly que fija el gateway) y sin conocer a UMS ni a las APIs.
 * Los nombres marcados «supuesto» no están verificados contra un gateway real: se corrigen aquí, en un solo sitio.
 */

/** Raíz de todo lo que el gateway sirve en el mismo origen. */
export const GATEWAY_API_ROOT = '/api';

/** Base del gateway para un sistema (`mdm` → `/api/mdm`). Es el `bffBase` que declaran remote y manifiesto. */
export function gatewayBaseOf(system: string): string {
  return `${GATEWAY_API_ROOT}/${system}`;
}

/** Rutas de autenticación del gateway, que reenvía a UMS por lista blanca (supuesto: nombres de ruta). */
export const GATEWAY_AUTH = {
  tenants: `${GATEWAY_API_ROOT}/auth/tenants`,
  login: `${GATEWAY_API_ROOT}/auth/login`,
  logout: `${GATEWAY_API_ROOT}/auth/logout`,
  /**
   * La vista de la sesión de la cookie (`SuiteSession` v1); 401 sin sesión. Con `X-Suite-Background: 1` lee sin deslizar la
   * inactividad: así confirma la suite, antes de avisar o de darla por vencida, que otra pestaña no la mantuvo viva (SU-30).
   */
  session: `${GATEWAY_API_ROOT}/auth/session`,
  /** Cambio de perfil de UN sistema (organizacion_arch#ADR-0287 D5): `{ profileId, systemCode }`; solo con `Auth:SwitchProfileEnabled`. */
  switchProfile: `${GATEWAY_API_ROOT}/auth/switch-profile`,
  /**
   * Cambio de la contraseña local de la persona de la sesión: `{ currentPassword, newPassword }` con antiforgery. Con 200
   * responde la misma vista que `session` y ROTA las cookies de sesión y `gw-csrf` (el cliente relee la cookie en cada POST).
   * Errores problem+json por `code`: 400 `current-password-invalid` | `password-too-short` | `password-reused` | validación;
   * `invalid-body`; 403 cuenta federada o `csrf-token-invalid`; 423 bloqueo; 429 `rate-limited` (`Retry-After`); 401
   * sesión terminada; 502 `ums-unavailable` (sin cambios en la sesión; no se sabe si UMS aplicó el cambio),
   * `password-changed-reauth-required` (la contraseña SÍ cambió y el gateway borró la sesión; un gateway anterior lo decía con
   * `ums-response-without-token` | `ums-token-invalid` | `ums-session-incomplete`) o `ums-token-leak` (el gateway borró la sesión).
   * Las demás sesiones de la persona NO se cierran al instante: terminan en su siguiente renovación.
   */
  password: `${GATEWAY_API_ROOT}/auth/password`,
  /**
   * Pide el código de restablecimiento de la contraseña olvidada: `{ tenantCode, email }`, ANÓNIMA y sin antiforgery. 200
   * `{ message }` siempre que UMS responda, exista o no la cuenta (anti-enumeración); 400 `invalid-body`; 429 `rate-limited`
   * (`Retry-After`); 502 `ums-unavailable`; 403 por origen.
   */
  forgotPassword: `${GATEWAY_API_ROOT}/auth/forgot-password`,
  /**
   * Canjea el código de un solo uso y fija la contraseña nueva: `{ token, newPassword }`, ANÓNIMA y sin antiforgery. 200
   * `{ message }`; 400 problem+json con `code` `reset-token-invalid` (código inválido, vencido o ya usado) o `password-policy`
   * (con el detalle de la política de UMS); 429 `rate-limited` (`Retry-After`); 502 `ums-unavailable`.
   */
  resetPassword: `${GATEWAY_API_ROOT}/auth/reset-password`,
  /**
   * Actividad de la persona (SU-30): POST con sesión y antiforgery, sin cuerpo. 200 `{ idleExpiresAt, expiresAt }` (instantes ISO
   * 8601 UTC): desliza el plazo de inactividad y devuelve el nuevo fin por inactividad y el fin absoluto, que no cambia. 401 si
   * la sesión ya venció. La web la llama como mucho una vez por minuto mientras haya actividad.
   */
  activity: `${GATEWAY_API_ROOT}/auth/activity`,
  /** Reemite la cookie antiforgery de la sesión vigente (`204`): tras un `403 csrf-token-invalid` se pide y se reintenta una vez. */
  csrf: `${GATEWAY_API_ROOT}/auth/csrf`,
} as const;

/** Prefijo del `type` de los Problem Details propios del gateway (`ProblemExtensions.TypePrefix`). */
export const GATEWAY_PROBLEM_PREFIX = 'urn:organizacion:gateway:';

/**
 * Evento de ventana que un cliente HTTP emite cuando el gateway responde 401 con una petición que llevaba sesión:
 * la renovación (refresh con single-flight) es del gateway, así que un 401 que llega al navegador significa que la
 * sesión ya no se pudo renovar. El anfitrión lo escucha y muestra «Tu sesión terminó» sin recargar (SU-16).
 */
export const SESSION_EXPIRED_EVENT = 'suite:session-expired';

/**
 * Evento de ventana que el anfitrión emite cuando la sesión vuelve tras «Tu sesión terminó» (reingreso en el diálogo o la sesión
 * que abrió otra pestaña de la misma cuenta): los sistemas montados recargan lo que falló con el 401. No es un export propio
 * (añadirlo exigiría subir `SUITE_CONTRACT_VERSION`): viaja en `SUITE_GATEWAY_PROTOCOL.sessionRestoredEvent`.
 */
const SESSION_RESTORED_EVENT = 'suite:session-restored';

/**
 * Contrato antiforgery de DOBLE ENVÍO (decidido en el gateway; ADR-0281 aceptado, sin activar): al iniciar sesión el gateway fija la cookie
 * `gw-csrf` (legible por JS, `SameSite=Strict`, `Secure`, sin `HttpOnly`, valor ligado a la sesión) y la web devuelve ese mismo
 * valor en la cabecera `X-CSRF-Token` en todo método no seguro (POST/PUT/PATCH/DELETE, incluido el logout). El token NO viaja
 * en el cuerpo del login. Si la cookie se perdiera, `GET /api/auth/csrf` la reemite (204). No es `ums.xsrf`. El nombre lo
 * comparte una prueba del gateway (`CsrfContractTests`): si cambia aquí o allí, esa prueba falla.
 */
export const GATEWAY_CSRF_HEADER = 'X-CSRF-Token';
export const GATEWAY_CSRF_COOKIE = 'gw-csrf';

/** Valor de una cookie legible del navegador (`null` si no existe o no hay `document`). Único lector del doble envío. */
export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split('; ')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator) === name) return decodeURIComponent(part.slice(separator + 1));
  }
  return null;
}

/** Cabeceras de correlación que el cliente envía (el gateway regenera `traceparent` si no lo confía). */
export const CORRELATION_HEADER = 'X-Correlation-Id';
export const TRACEPARENT_HEADER = 'traceparent';

/**
 * Cabecera del sondeo automático (SU-30): `X-Suite-Background: 1` marca una petición que la web hace sola —el refresco periódico de
 * la bandeja o de la campana—, y el gateway no desliza con ella el plazo de inactividad. La carga inicial y lo que pide la persona
 * no la llevan. No es un export propio (añadirlo exigiría subir `SUITE_CONTRACT_VERSION`): viaja en `SUITE_GATEWAY_PROTOCOL`.
 */
const BACKGROUND_HEADER = 'X-Suite-Background';

/** Avisa al anfitrión de que la sesión terminó. No hace nada fuera del navegador. */
export function announceSessionExpired(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
}

/**
 * El protocolo del gateway que aplica el transporte común de la web (`@suite/http`, G-1371): la cookie y la cabecera del doble
 * envío, las de correlación y traza, la del sondeo automático, cómo se lee la cookie y qué se hace ante un 401. Una sola fuente para SIL y MDM: el
 * transporte lo recibe inyectado porque no depende de esta capa.
 */
export const SUITE_GATEWAY_PROTOCOL = {
  csrfCookie: GATEWAY_CSRF_COOKIE,
  csrfHeader: GATEWAY_CSRF_HEADER,
  correlationHeader: CORRELATION_HEADER,
  traceparentHeader: TRACEPARENT_HEADER,
  backgroundHeader: BACKGROUND_HEADER,
  readCookie,
  onUnauthenticated: announceSessionExpired,
  sessionRestoredEvent: SESSION_RESTORED_EVENT,
} as const;
