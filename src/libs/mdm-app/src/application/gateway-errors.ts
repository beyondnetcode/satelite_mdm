/** Errores que escribe el gateway (no el contrato de MDM); los usan la infraestructura y la presentación. */

/**
 * El gateway limitó la frecuencia (429, PROPUESTA G-977). No es una respuesta del contrato de MDM: la escribe el
 * gateway, así que se distingue de un Problem Details de negocio y lleva cuándo reintentar.
 */
export class GatewayThrottledError extends Error {
  readonly correlation: string;
  readonly retryAfterSeconds: number | null;

  constructor(correlation: string, retryAfterSeconds: number | null) {
    super(`Límite de frecuencia del gateway (${correlation})`);
    this.name = 'GatewayThrottledError';
    this.correlation = correlation;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
