/**
 * Direcciones propias del anfitrión de la suite, en inglés (ADR-0248 D2): la ruta del navegador y sus parámetros de consulta son un
 * límite. `/acceso` y `/notificaciones`, publicadas en español por D-025, redirigen a estas desde `host-legacy-routes.ts` de
 * `@suite/shell` (ola 3 de D7).
 */

/** Filtros de la pantalla «Notificaciones»: los tipos (`?type=credit-red,order-issued`) y solo no leídas (`?unread=1`). */
export const NOTIFICATIONS_TYPE_PARAM = 'type';
export const NOTIFICATIONS_UNREAD_PARAM = 'unread';

/** S-01 Inicio de sesión. */
export const SIGN_IN_PATH = '/sign-in';

/** Pantalla completa «Notificaciones» (anexo A1 §10.3). */
export const NOTIFICATIONS_PATH = '/notifications';

/** Pantalla «Cambiar contraseña» de la cuenta: la abre el menú de cuenta de la cabecera (solo el anfitrión). */
export const ACCOUNT_PASSWORD_PATH = '/account/password';

/**
 * «¿Olvidaste tu contraseña?» (solo el anfitrión): pide el código por correo y lo canjea. Es ANÓNIMA, fuera de la guarda de
 * sesión. S-01 le pasa empresa y correo por el estado de la navegación, nunca por la dirección.
 */
export const FORGOT_PASSWORD_PATH = '/forgot-password';

/** A dónde volver tras iniciar sesión (`?return-to=`); lo valida `safeReturnPath`. */
export const RETURN_TO_PARAM = 'return-to';

/** Por qué se llega a S-01 (`?reason=expired|password-changed|verification`). */
export const SIGN_IN_REASON_PARAM = 'reason';

/**
 * Por qué se llega a S-01: la sesión terminó, terminó tras cambiar la contraseña (hay que entrar con la NUEVA) o un segundo factor
 * exigido.
 */
export type SignInReason = 'expired' | 'password-changed' | 'verification';

/** La dirección de S-01 con el motivo y la vuelta, si los hay. Sin vuelta útil (`null` o el inicio) no se escribe `return-to`. */
export function signInPath(options: { readonly reason?: SignInReason; readonly returnTo?: string | null } = {}): string {
  const params = new URLSearchParams();
  if (options.reason !== undefined) params.set(SIGN_IN_REASON_PARAM, options.reason);
  if (options.returnTo !== undefined && options.returnTo !== null && options.returnTo !== '/') params.set(RETURN_TO_PARAM, options.returnTo);
  const query = params.toString();
  return query === '' ? SIGN_IN_PATH : `${SIGN_IN_PATH}?${query}`;
}
