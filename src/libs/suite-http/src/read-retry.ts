/**
 * Política de reintento de LECTURAS hacia el gateway (ADR-0109, resiliencia de red; cifras calibradas en G-1373). Solo se reintenta
 * lo que falla deprisa y puede cambiar al repetir —la red, un `502` o un `503`—, como mucho `READ_RETRIES` veces. Un tiempo
 * agotado (el `504` del gateway a los 30 s, o el corte propio) NO se reintenta: repetirlo doblaría la espera de la persona sobre
 * un servicio que ya no respondía. Las escrituras no se reintentan nunca: una repetida tras un corte podría aplicarse dos veces.
 */

/** Reintentos de una lectura tras el primer intento: tres intentos en total. */
export const READ_RETRIES = 2;
/** La espera del primer reintento y su tope: crece al doble en cada uno. */
export const RETRY_BASE_MS = 500;
export const RETRY_CAP_MS = 8_000;

/** Cómo falló una lectura, para decidir si se repite: `transient` (red, `502`, `503`), `timeout` u otro (`final`). */
export type ReadFailureKind = 'transient' | 'timeout' | 'final';

/** Si se repite una lectura que falló `failureCount` veces con un fallo de ese tipo. */
export function shouldRetryRead(failureCount: number, kind: ReadFailureKind): boolean {
  return failureCount < READ_RETRIES && kind === 'transient';
}

/**
 * La espera antes del reintento `attempt` (0, 1…): exponencial con tope y jitter «igual» —la mitad fija y la otra mitad al azar—,
 * para que las pestañas que fallaron a la vez no vuelvan a la vez sobre un gateway que se recupera.
 */
export function retryDelay(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** attempt);
  return ceiling / 2 + random() * (ceiling / 2);
}
