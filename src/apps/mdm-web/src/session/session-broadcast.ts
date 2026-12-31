/**
 * Cierre global sin restos en el navegador (D-038). El servidor ya mata la sesión (gateway y UMS), pero una pestaña abierta
 * de la suite o de un sistema servido bajo su origen (MDM en `/mdm/`) seguía pintando datos hasta su siguiente llamada, y
 * «Atrás» podía mostrar una página autenticada desde la caché. Este canal avisa a todas las pestañas del mismo origen.
 *
 * Copia de `libs/suite-ums/src/session-broadcast.ts` de satelite_ssm: el nombre del canal y el mensaje son el contrato entre las dos.
 */
export const SESSION_CHANNEL = 'suite.sesion';
export const SIGNED_OUT = 'cerrada';

interface SessionMessage {
  readonly type: typeof SIGNED_OUT;
}

const isSignedOut = (data: unknown): data is SessionMessage =>
  typeof data === 'object' && data !== null && (data as { type?: unknown }).type === SIGNED_OUT;

/** Borra lo que el navegador guarda de esta sesión (`sessionStorage`); las preferencias (`localStorage`) se quedan. */
export function forgetSessionState(): void {
  try {
    globalThis.sessionStorage.clear();
  } catch {
    // Sin almacén accesible no hay nada que borrar.
  }
}

/**
 * La pestaña que cierra no debe reaccionar a su propio aviso: otro `BroadcastChannel` de la MISMA pestaña sí lo recibe, y
 * saltar al acceso cortaría el camino al cierre de UMS (`/oauth/logout`), que es el que borra su cookie.
 */
let signingOutHere = false;

/** Avisa a las demás pestañas del origen de que la sesión se cerró, y borra el estado de sesión de esta. */
export function announceSignOut(): void {
  signingOutHere = true;
  forgetSessionState();
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(SESSION_CHANNEL);
  channel.postMessage({ type: SIGNED_OUT } satisfies SessionMessage);
  channel.close();
}

/** Escucha el cierre hecho en otra pestaña. Devuelve la función que deja de escuchar. */
export function onSignOutElsewhere(handler: () => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  const channel = new BroadcastChannel(SESSION_CHANNEL);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    if (isSignedOut(event.data) && !signingOutHere) handler();
  };
  return () => channel.close();
}

/** Solo para pruebas: vuelve a escuchar como una pestaña que no ha cerrado. */
export function resetSignOutForTesting(): void {
  signingOutHere = false;
}

/**
 * Una página restaurada desde la caché de «Atrás/Adelante» no vuelve a preguntar por la sesión: se recarga, y la recarga
 * pasa por la guarda de sesión. Devuelve la función que deja de vigilar.
 */
export function reloadPagesRestoredFromCache(reload: () => void = () => globalThis.location.reload()): () => void {
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) reload();
  };
  globalThis.addEventListener('pageshow', onPageShow);
  return () => globalThis.removeEventListener('pageshow', onPageShow);
}

/** Lo que hace una pestaña de la suite cuando otra cierra la sesión: olvidar y volver al acceso. */
export function watchSuiteSession(signInPath = '/sign-in'): () => void {
  const stopChannel = onSignOutElsewhere(() => {
    forgetSessionState();
    globalThis.location.replace(signInPath);
  });
  const stopCache = reloadPagesRestoredFromCache();
  return () => {
    stopChannel();
    stopCache();
  };
}
