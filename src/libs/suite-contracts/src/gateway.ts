import { type SuiteSession, type SuiteProfile } from './session.ts';
import type { SystemCode, CatalogSystem } from './systems.ts';
import type { SignInTenant } from './tenants.ts';
import type { NotificationFilter, NotificationPage, MarkReadOutcome, MarkAllReadOutcome } from './notifications.ts';

/**
 * Resultado de iniciar sesión, por causa estable (UX-SIL-001-A2 §2.2): la web ramifica por el estado y el `type` del Problem
 * Details del gateway, nunca por su texto. Solo el anfitrión lo produce y lo consume (no cruza a los remotes).
 * - `throttled`: demasiados intentos (429 `rate-limited`); `retryAfterSeconds` sale de `Retry-After` si viene.
 * - `form-expired`: el token antiforgery no vale (403 `csrf-token-invalid`): la página estuvo abierta demasiado tiempo.
 * - `mfa-required`: el perfil exige un segundo factor, que la suite aún no admite.
 */
export type SignInOutcome =
  | { readonly type: 'ok'; readonly session: SuiteSession }
  | { readonly type: 'invalid-credentials' }
  | { readonly type: 'locked' }
  | { readonly type: 'throttled'; readonly retryAfterSeconds: number | null }
  | { readonly type: 'form-expired' }
  | { readonly type: 'mfa-required' }
  | { readonly type: 'ums-unavailable'; readonly correlation: string };

/**
 * Resultado de cambiar de perfil o de sede (organizacion_arch#ADR-0287 D5: el cambio es por sistema y no rota la cookie). Los
 * rechazos se distinguen por causa estable —el `type` de Problem Details del gateway, nunca su texto— y la UI los traduce
 * a un mensaje propio:
 * - `rejected`: el perfil o la sede no son de la sesión, o el perfil no es de ese sistema (403).
 * - `mfa-required`: el perfil exige segundo factor (403 `mfa-required`).
 * - `session-ended`: la sesión ya no existe (401); la suite muestra «Tu sesión terminó».
 * - `not-enabled`: este entorno no expone el cambio (`Auth:SwitchProfileEnabled` apagado: 404).
 * - `unavailable`: red caída, UMS o el gateway no respondieron, o la respuesta no cumple el contrato; lleva la correlación.
 */
export type SwitchOutcome =
  | { readonly type: 'ok'; readonly session: SuiteSession }
  | { readonly type: 'rejected' }
  | { readonly type: 'mfa-required' }
  | { readonly type: 'session-ended' }
  | { readonly type: 'not-enabled' }
  | { readonly type: 'unavailable'; readonly correlation: string };

/**
 * Resultado de cambiar la contraseña (`POST /api/auth/password`). Se ramifica por el estado y el `code` del Problem Details
 * del gateway, nunca por su texto; la longitud mínima y el historial los decide el servidor (el cliente no los replica):
 * - `ok`: la vista de la sesión con las cookies ya rotadas. El gateway NO cierra al instante las demás sesiones de la
 *   persona: terminan en su siguiente renovación.
 * - `current-password-invalid`, `password-too-short`, `password-reused`: 400 con ese `code`; `password-invalid`: otro 400.
 * - `federated`: 403, la cuenta entra con un proveedor externo y no tiene contraseña de la suite.
 * - `form-expired`: 403 `csrf-token-invalid`: la página estuvo abierta demasiado tiempo.
 * - `locked`: 423; `throttled`: 429, con `Retry-After` si viene; `session-ended`: 401, o el 502 `ums-token-leak` (el gateway ya
 *   borró la sesión); la suite muestra «Tu sesión terminó».
 * - `changed-reauth-required`: 502 `password-changed-reauth-required` (o, de un gateway anterior, `ums-response-without-token`,
 *   `ums-token-invalid` o `ums-session-incomplete`): la contraseña SÍ cambió en UMS, pero la sesión nueva no era utilizable y el
 *   gateway la borró. Hay que volver a entrar con la contraseña NUEVA; la suite lo dice así, no con un «Tu sesión terminó» genérico.
 * - `unconfirmed`: 502 `ums-unavailable` (UMS no respondió a tiempo) o la red falló antes de recibir respuesta: no se sabe si se
 *   aplicó el cambio; la sesión no cambia. Lleva la correlación.
 * - `unavailable`: otro error del servidor, 400 `invalid-body` o respuesta que no cumple el contrato; lleva la
 *   correlación.
 */
export type PasswordChangeOutcome =
  | { readonly type: 'ok'; readonly session: SuiteSession }
  | { readonly type: 'current-password-invalid' }
  | { readonly type: 'password-too-short' }
  | { readonly type: 'password-reused' }
  | { readonly type: 'password-invalid' }
  | { readonly type: 'federated' }
  | { readonly type: 'form-expired' }
  | { readonly type: 'locked' }
  | { readonly type: 'throttled'; readonly retryAfterSeconds: number | null }
  | { readonly type: 'session-ended' }
  | { readonly type: 'changed-reauth-required' }
  | { readonly type: 'unconfirmed'; readonly correlation: string }
  | { readonly type: 'unavailable'; readonly correlation: string };

/**
 * Resultado de pedir el código de restablecimiento (`POST /api/auth/forgot-password`, anónima). Copia del flujo de la web de
 * UMS (`ForgotPasswordForm`): la respuesta es la misma exista o no la cuenta (anti-enumeración), así que no hay rechazo por
 * cuenta:
 * - `sent`: el gateway respondió 200; `message` es el texto neutro que devolvió UMS, o `null` si no vino una cadena válida.
 * - `throttled`: 429, con `Retry-After` si viene.
 * - `unavailable`: red caída, 400 `invalid-body`, 403 por origen, 502 u otra respuesta fuera del contrato; lleva la correlación.
 */
export type PasswordResetRequestOutcome =
  | { readonly type: 'sent'; readonly message: string | null }
  | { readonly type: 'throttled'; readonly retryAfterSeconds: number | null }
  | { readonly type: 'unavailable'; readonly correlation: string };

/**
 * Resultado de canjear el código y fijar la contraseña nueva (`POST /api/auth/reset-password`, anónima). Se ramifica por el
 * estado y el `code` del Problem Details, nunca por su texto:
 * - `ok`: 200; `message` es el de UMS (p. ej. en qué inquilino se actualizó), o `null` si no vino una cadena válida.
 * - `reset-token-invalid`: 400 con ese `code`: el código no existe, venció o ya se usó (UMS no distingue: revelaría cuáles existen).
 * - `password-policy`: 400 con ese `code`: la contraseña nueva no cumple la política; `detail` es la explicación de UMS, o `null`.
 * - `throttled`: 429, con `Retry-After` si viene.
 * - `unavailable`: red caída, 502 u otra respuesta fuera del contrato; lleva la correlación.
 */
export type PasswordResetOutcome =
  | { readonly type: 'ok'; readonly message: string | null }
  | { readonly type: 'reset-token-invalid' }
  | { readonly type: 'password-policy'; readonly detail: string | null }
  | { readonly type: 'throttled'; readonly retryAfterSeconds: number | null }
  | { readonly type: 'unavailable'; readonly correlation: string };

/**
 * Resultado de anotar la actividad de la persona (`POST /api/auth/activity`, SU-30):
 * - `ok`: el gateway deslizó el plazo de inactividad; `idleExpiresAt` es el nuevo fin por inactividad y `expiresAt` el fin
 *   absoluto (no cambia). Instantes ISO 8601.
 * - `session-ended`: la sesión ya venció (401); la suite muestra «Tu sesión terminó».
 * - `unavailable`: red caída o respuesta fuera del contrato; lleva la correlación. No cambia nada: se reintenta con la siguiente
 *   actividad.
 */
export type ActivityOutcome =
  | { readonly type: 'ok'; readonly idleExpiresAt: string; readonly expiresAt: string }
  | { readonly type: 'session-ended' }
  | { readonly type: 'unavailable'; readonly correlation: string };

/**
 * Resultado de confirmar con el gateway que la sesión sigue viva SIN deslizar su inactividad (`GET /api/auth/session` con
 * `X-Suite-Background: 1`, SU-30). La suite lo pide antes de avisar de la inactividad o de darla por vencida: con varias pestañas,
 * el fin por inactividad que conoce una pestaña sin uso puede haberlo movido otra.
 * - `active`: la sesión sigue; `session` es la vigente, ya con los fines que dio el gateway.
 * - `session-ended`: 401 (o la cookie ya es de otra cuenta): la sesión de esta pestaña terminó.
 * - `unavailable`: red caída o respuesta fuera del contrato; no confirma nada. Lleva la correlación.
 */
export type SessionCheckOutcome =
  | { readonly type: 'active'; readonly session: SuiteSession }
  | { readonly type: 'session-ended' }
  | { readonly type: 'unavailable'; readonly correlation: string };

/**
 * Cómo cerrar la sesión en esta pestaña. `keepServerSession`: solo se olvida aquí, sin pedir al gateway que la cierre. Es la salida
 * de «Tu sesión terminó» hacia S-01: esa sesión ya terminó en el servidor o la cookie compartida es ya la de otra pestaña, y
 * cerrarla mataría la sesión con la que otra pestaña sigue trabajando.
 */
export interface SignOutOptions {
  readonly keepServerSession?: boolean;
}

/**
 * Cómo se pide una lectura que se repite sola (sondeo): `background` la marca como refresco automático —no la carga inicial ni
 * lo que pide la persona—, que no cuenta como actividad (`X-Suite-Background`, SU-30).
 */
export interface PollOptions {
  readonly background?: boolean;
}

/** Lo que consume S-02 por sistema: el catálogo más los perfiles de la sesión en él. */
export interface SystemCard extends CatalogSystem {
  readonly profiles: readonly SuiteProfile[];
}

/** Falla de lectura del lanzador (red caída, error del servicio). Lleva la correlación para soporte. */
export class SuiteGatewayError extends Error {
  readonly correlation: string;
  constructor(correlation: string) {
    super('No se pudo leer la suite');
    this.name = 'SuiteGatewayError';
    this.correlation = correlation;
  }
}

/**
 * Interfaz que sustituye el portal de la suite (anexo A1, §7.1). El mock la implementa en
 * memoria; el portal real traerá cookie `HttpOnly` y UMS (ADR-0245 como referencia, G-124).
 */
export interface SuiteGateway {
  /**
   * Los inquilinos que S-01 ofrece, ordenados por nombre (D-029): en el portal real, `GET /api/v1/auth/tenants`
   * de UMS, anónimo. Lanza `SuiteGatewayError` si no se pueden leer.
   */
  listSignInTenants(): Promise<readonly SignInTenant[]>;
  /** Un inquilino que no existe o al que la persona no pertenece responde como credencial inválida (anti-enumeración). */
  signIn(tenant: string, user: string, key: string): Promise<SignInOutcome>;
  /**
   * La sesión vigente o `null` si no hay o venció por su fin absoluto. El fin por INACTIVIDAD no la anula aquí: lo confirma el
   * gateway (`checkSession`), porque otra pestaña pudo moverlo; un adaptador que guarda la sesión en la propia pestaña (el mock)
   * puede anularla también por inactividad.
   */
  currentSession(): SuiteSession | null;
  /**
   * El fin por inactividad de la sesión vigente expresado en el reloj de ESTE equipo (ms de época), o `null` si no se conoce. El
   * gateway da `idleExpiresAt` en su reloj: el adaptador le aplica el desfase servidor-cliente medido al recibirlo, así un reloj del
   * equipo adelantado o atrasado no adelanta ni retrasa el aviso.
   */
  idleDeadline(): number | null;
  /**
   * Confirma con el gateway, sin deslizar la inactividad, que la sesión sigue viva (SU-30). Con `active` la sesión vigente pasa a
   * llevar los fines que dio el gateway; con `session-ended` se olvida. Nunca lanza. Solo el anfitrión lo usa.
   */
  checkSession(): Promise<SessionCheckOutcome>;
  /** Cierra la sesión: la olvida en esta pestaña y, salvo `keepServerSession`, pide al gateway que la cierre. */
  signOut(options?: SignOutOptions): void;
  systemsOf(session: SuiteSession): Promise<readonly SystemCard[]>;
  /**
   * Cambia el perfil vigente de UN sistema (en el gateway, `POST /api/auth/switch-profile`; organizacion_arch#ADR-0287 D5): los
   * demás sistemas no cambian. Es asíncrono: el puerto no tiene consumidores en los remotes (solo el anfitrión lo implementa
   * y lo usa; un remote recibe `SystemContext.selectProfile`), así que pasar a `Promise` no exige expand/contract.
   */
  chooseProfile(system: SystemCode, profileId: string): Promise<SwitchOutcome>;
  /**
   * Cambia la sede de trabajo de S-02 (`null`: todas) y, en cada sistema cuyo perfil vigente no valga en ella, pasa
   * al primero que sí (un perfil = una sede, ADR-0280 D5: `switch-profile` por sistema). Un sistema sin perfil en esa
   * sede no cambia. `rejected` si la sede no es de la sesión. La sede va por su código (`WorkSite.code`, D-952): el de
   * su sucursal, o el nombre de `site` si el emisor no trae `siteRef`. Solo el anfitrión implementa y usa el puerto.
   */
  chooseSite(siteCode: string | null): Promise<SwitchOutcome>;
  /**
   * Cambia la contraseña local de la persona de la sesión (`POST /api/auth/password`). Con éxito la sesión vigente pasa a ser
   * la que devuelve el gateway (rotada). Nunca lanza: todo fallo es una variante del resultado. Solo el anfitrión lo usa.
   */
  changePassword(currentPassword: string, newPassword: string): Promise<PasswordChangeOutcome>;
  /**
   * «¿Olvidaste tu contraseña?», paso 1: pide que UMS envíe un código de un solo uso al correo de la cuenta. Anónima: no toca
   * la sesión. Nunca lanza. Solo el anfitrión lo usa.
   */
  requestPasswordReset(tenantCode: string, email: string): Promise<PasswordResetRequestOutcome>;
  /** «¿Olvidaste tu contraseña?», paso 2: canjea el código y fija la contraseña nueva. Anónima. Nunca lanza. Solo el anfitrión. */
  resetPassword(token: string, newPassword: string): Promise<PasswordResetOutcome>;
  /**
   * Anota la actividad de la persona: alimenta la inactividad de la sesión (SU-30). En el gateway, `POST /api/auth/activity`. Quien
   * llama decide la frecuencia (la suite, como mucho una vez por minuto); el adaptador envía siempre. Nunca lanza. Con `ok`, la
   * sesión vigente (`currentSession`) pasa a llevar el nuevo `idleExpiresAt`. Solo el anfitrión lo usa.
   */
  recordActivity(): Promise<ActivityOutcome>;

  /*
   * Notificaciones de la suite (anexo A1 §10.7). Todas actúan sobre el usuario y el perfil vigente de
   * SIL de la sesión. Las lecturas lanzan `SuiteGatewayError`; las escrituras devuelven uniones.
   */
  /** `options.background`: refresco automático (sondeo de la campana), que no cuenta como actividad. */
  listNotifications(session: SuiteSession, filter?: NotificationFilter, options?: PollOptions): Promise<NotificationPage>;
  /** Barata: alimenta la insignia de la campana. `options.background`: refresco automático, que no cuenta como actividad. */
  countUnread(session: SuiteSession, options?: PollOptions): Promise<{ readonly unread: number }>;
  /** Idempotente. */
  markRead(session: SuiteSession, id: string): Promise<MarkReadOutcome>;
  /** Marca todas las del perfil, no solo las filtradas ni las cargadas. */
  markAllRead(session: SuiteSession): Promise<MarkAllReadOutcome>;
}
