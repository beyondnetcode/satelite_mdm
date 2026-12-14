import { MdmNetworkError } from '@mdm/contracts';
import { SUITE_GATEWAY_PROTOCOL } from '@suite/contracts';
import { READ_RETRIES, isGatewaySessionDown, markRefetchesAsBackground, onGatewaySessionRestored, retryDelay, shouldRetryRead as shouldRetry, type ReadFailureKind } from '@suite/http';
import { QueryClient } from '@tanstack/react-query';

export { READ_RETRIES };

/** Cómo falló una lectura de MDM, para la política común de reintento (`@suite/http`). */
function failureKind(error: unknown): ReadFailureKind {
  if (!(error instanceof MdmNetworkError)) return 'final';
  return error.timedOut ? 'timeout' : 'transient';
}

/**
 * Si una lectura fallida se reintenta: la misma política que SIL (`@suite/http`, G-1371 y G-1373). Solo lo que falla deprisa y puede
 * cambiar al repetir —sin respuesta de la red, un `502` o un `503`— y como mucho `READ_RETRIES` veces. Un tiempo agotado, un
 * Problem Details (un `4xx` o un `500`), un `429` (que pide esperar lo que diga `Retry-After`) o una respuesta que no cumple el
 * contrato no se repiten.
 */
export function shouldRetryRead(failureCount: number, error: unknown): boolean {
  return shouldRetry(failureCount, failureKind(error));
}

export interface MdmQueryClientOptions {
  /**
   * Si las lecturas se reintentan: con la API (`MDM_DATA_SOURCE=http`). El simulador es determinista: reintentar solo retrasaría
   * ver el estado de error que se está simulando.
   */
  readonly retryReads: boolean;
}

/**
 * La caché de servidor de MDM (ADR-0004). Solo se reintentan las LECTURAS; las mutaciones nunca: una escritura repetida tras un
 * corte podría aplicarse dos veces. Las consultas que fijan `retry: false` (p. ej. la comprobación de un código libre) mandan.
 */
export function createMdmQueryClient({ retryReads }: MdmQueryClientOptions = { retryReads: false }): QueryClient {
  // Un refresco de lo ya cargado (volver el foco, reconectar, intervalo, invalidar) no cuenta como actividad de la persona: viaja con
  // `X-Suite-Background` y no desliza la inactividad de la sesión (SU-30, RS-21; F-37). La carga inicial sí cuenta.
  const client = markRefetchesAsBackground(new QueryClient({
    defaultOptions: {
      queries: {
        retry: retryReads ? shouldRetryRead : false,
        retryDelay: (attempt) => retryDelay(attempt),
        staleTime: 30_000,
        // Con la sesión caída (un 401 sin respuesta buena después) volver a la pestaña no repite las lecturas: darían 401 otra vez.
        refetchOnWindowFocus: () => !isGatewaySessionDown(),
      },
      mutations: { retry: false },
    },
  }));
  // Vuelta la sesión («Tu sesión terminó» → reingreso, o la de otra pestaña), se recarga lo que falló con el 401 sin esperar a
  // navegar. La caché vive lo que la aplicación: la escucha no se retira.
  onGatewaySessionRestored(SUITE_GATEWAY_PROTOCOL, () => void client.refetchQueries({ predicate: (query) => query.state.status === 'error' }));
  return client;
}
