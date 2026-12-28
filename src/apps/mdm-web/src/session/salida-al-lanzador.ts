/**
 * Salida de MDM hacia el lanzador de la suite (decisión del propietario del 2026-12-17, D-031 de `satelite_ssm`).
 *
 * Cerrar sesión en una aplicación lanzada desde el shell cierra SOLO esa aplicación y devuelve al lanzador, por si
 * la persona quiere seguir trabajando. El cierre global (la sesión de la suite y todas las aplicaciones) es solo del
 * shell. Los lanzadores permitidos se configuran (`VITE_SUITE_URL`, separados por comas): se vuelve al que abrió MDM
 * —el origen del `referrer` al entrar— solo si está en la lista; si no, al primero. El `referrer` elige en la lista,
 * nunca decide el destino.
 */

declare global {
  interface ImportMetaEnv {
    /** Lanzadores de la suite (shell de SSM) a los que se vuelve al cerrar sesión, separados por comas (D-040 de SSM). */
    readonly VITE_SUITE_URL?: string;
  }
}

/** Clave de `sessionStorage` con el lanzador que abrió MDM en esta pestaña. */
export const CLAVE_DEL_LANZADOR = "suite.lanzador";

/** Una URL http(s) válida, o `null`. */
export function urlDelLanzador(valor: unknown): string | null {
  if (typeof valor !== "string" || valor.trim() === "") return null;
  try {
    const url = new URL(valor.trim());
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Los lanzadores permitidos, en orden: el primero es el de por omisión. */
export function lanzadoresPermitidos(configurados: unknown): string[] {
  if (typeof configurados !== "string") return [];
  return configurados
    .split(",")
    .map(urlDelLanzador)
    .filter((u): u is string => u !== null);
}

/** El lanzador permitido con el mismo origen que `referrer`, o `null`. */
export function lanzadorDelReferrer(
  referrer: unknown,
  permitidos: readonly string[],
): string | null {
  const origen = urlDelLanzador(referrer);
  if (origen === null) return null;
  const buscado = new URL(origen).origin;
  return permitidos.find((p) => new URL(p).origin === buscado) ?? null;
}

/** El lanzador al que se vuelve: el recordado si sigue permitido; si no, el primero; sin ninguno, `null`. */
export function lanzadorDeVuelta(
  recordado: unknown,
  permitidos: readonly string[],
): string | null {
  return typeof recordado === "string" && permitidos.includes(recordado)
    ? recordado
    : (permitidos[0] ?? null);
}

const permitidos = (): string[] =>
  lanzadoresPermitidos(import.meta.env.VITE_SUITE_URL);

function leer(): string | null {
  try {
    return globalThis.sessionStorage.getItem(CLAVE_DEL_LANZADOR);
  } catch {
    return null;
  }
}

/** Al cargar MDM: recuerda el lanzador que lo abrió, si es uno permitido. */
export function recordarLanzador(
  referrer: string = globalThis.document.referrer,
): void {
  const lanzador = lanzadorDelReferrer(referrer, permitidos());
  if (lanzador === null) return;
  try {
    globalThis.sessionStorage.setItem(CLAVE_DEL_LANZADOR, lanzador);
  } catch {
    // Sin almacén se vuelve al lanzador por omisión.
  }
}

/** Página completa hacia el lanzador; aislado para que las pruebas lo sustituyan. */
export const navegacion = {
  ir(url: string): void {
    globalThis.location.assign(url);
  },
};

/**
 * Tras cerrar la sesión de MDM (solo su subsesión en el gateway): si MDM corre en la suite, vuelve al lanzador con la
 * sesión de la suite viva (D-040 de `satelite_ssm`, reemplaza a D-039); el cierre global solo se pide desde la suite.
 * Si no, se queda en su acceso.
 */
export function volverALaSuite(): void {
  const destino = lanzadorDeVuelta(leer(), permitidos());
  if (destino !== null) navegacion.ir(destino);
}
