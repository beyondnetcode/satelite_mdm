import { isBackgroundSignal } from './background-reads.ts';

/**
 * Transporte común de la web hacia el gateway único de la suite (ADR-0246 D4, G-977, G-1371): lo que SIL y MDM hacían cada uno
 * por su lado. La sesión viaja en la cookie del mismo origen (sin tokens en el navegador); cada petición lleva correlación y
 * `traceparent`; todo método no seguro devuelve el token antiforgery de doble envío; un 401 avisa al anfitrión de que la sesión
 * terminó; y cada petición tiene un tiempo límite (`AbortSignal.timeout`, ADR-0109 P-FE-10), para que un gateway colgado no deje
 * la pantalla cargando sin fin. No interpreta respuestas: eso es de cada sistema y de su contrato.
 */

/**
 * Lo que fija el contrato del gateway (`@suite/contracts`, `SUITE_GATEWAY_PROTOCOL`): nombres de la cookie y las cabeceras, cómo
 * leer la cookie y qué hacer ante un 401. Se inyecta para que esta librería no dependa de la capa de contratos.
 */
export interface GatewayProtocol {
  readonly csrfCookie: string;
  readonly csrfHeader: string;
  readonly correlationHeader: string;
  readonly traceparentHeader: string;
  /**
   * Cabecera del sondeo automático (`X-Suite-Background`, SU-30): con ella el gateway no desliza el plazo de inactividad. Opcional
   * porque un remote puede montarse sobre un anfitrión cuyo protocolo aún no la trae: entonces no se envía.
   */
  readonly backgroundHeader?: string;
  readonly readCookie: (name: string) => string | null;
  readonly onUnauthenticated: () => void;
  /**
   * Evento de ventana con el que el anfitrión anuncia que la sesión volvió (`suite:session-restored`). Opcional porque un remote
   * puede montarse sobre un anfitrión cuyo protocolo aún no lo trae: entonces lo caído se recarga al navegar o con la próxima
   * respuesta buena.
   */
  readonly sessionRestoredEvent?: string;
}

/**
 * Si la sesión está caída para este transporte: la última respuesta del gateway fue un 401 y no llegó ninguna buena después. Con
 * ella caída, volver a la pestaña no repite las lecturas que fallaron (todas volverían a dar 401); la próxima respuesta buena,
 * o el aviso de sesión restaurada, la levanta.
 */
let sessionDown = false;

export function isGatewaySessionDown(): boolean {
  return sessionDown;
}

/**
 * Escucha el aviso de sesión restaurada del anfitrión (`protocol.sessionRestoredEvent`): levanta el estado de sesión caída y llama a
 * `onRestored` (cada sistema recarga lo que falló). Devuelve cómo dejar de escuchar. Fuera del navegador, o sin el evento en el
 * protocolo, no escucha nada.
 */
export function onGatewaySessionRestored(protocol: GatewayProtocol, onRestored: () => void): () => void {
  const event = protocol.sessionRestoredEvent;
  if (event === undefined || typeof window === 'undefined') return () => undefined;
  const listen = (): void => {
    sessionDown = false;
    onRestored();
  };
  window.addEventListener(event, listen);
  return () => window.removeEventListener(event, listen);
}

/**
 * Lo que espera una petición antes de cortarla. Es mayor que el corte del gateway (30 s: `Timeout` de cada ruta y
 * `HttpRequest.ActivityTimeout` de cada clúster en `apps/gateway-api/Organización.Gateway/appsettings.json`), para que la persona vea el
 * `504` del gateway, con su referencia, antes que el corte propio (G-1373). Margen de 5 s para el tránsito de la respuesta.
 */
export const REQUEST_TIMEOUT_MS = 35_000;

export type GatewayMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface GatewayFetchConfig {
  /** Base del sistema en el gateway (`/api/sil`): la ruta se le añade tal cual. */
  readonly baseUrl: string;
  readonly protocol: GatewayProtocol;
  /** Prefijo de la correlación en los logs (`sil-http-mp` → `sil-http-mp-0001`). */
  readonly correlationPrefix: string;
  readonly fetchFn?: typeof fetch | undefined;
  /** Sustituye la lectura de la cookie del protocolo (se inyecta en las pruebas). */
  readonly readCookie?: ((name: string) => string | null) | undefined;
  /** Sustituye el aviso de sesión terminada del protocolo. */
  readonly onUnauthenticated?: (() => void) | undefined;
  /** Por omisión, `REQUEST_TIMEOUT_MS` (se acorta en las pruebas). */
  readonly timeoutMs?: number | undefined;
  /** Idioma elegido, para `Accept-Language`: se lee en cada petición, porque puede cambiar. Sin él, el del navegador. */
  readonly language?: (() => string) | undefined;
}

export interface GatewayRequest {
  /** Cabeceras propias de la petición (`Accept`, `Content-Type`, `If-Match`…): las del protocolo las pone el transporte. */
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: BodyInit | undefined;
  readonly signal?: AbortSignal | undefined;
  readonly cache?: RequestCache | undefined;
  /** Cómo leer el cuerpo de una respuesta de éxito: JSON (por omisión) o un archivo. Un error se lee siempre como JSON. */
  readonly responseType?: 'json' | 'blob';
  /**
   * Refresco automático (el sondeo de la bandeja o de la campana), no la carga inicial ni algo que pidió la persona: viaja con la
   * cabecera del sondeo (`X-Suite-Background: 1`) y el gateway no lo cuenta como actividad (SU-30).
   */
  readonly background?: boolean;
}

export interface GatewayReply {
  readonly status: number;
  readonly ok: boolean;
  readonly headers: Headers;
  /** JSON interpretado (`null` si vino vacío, `undefined` si no era JSON) o un `Blob`. */
  readonly body: unknown;
  /** La correlación enviada en esta petición. */
  readonly correlation: string;
  /** Lo que la persona comunica a soporte: el `X-Transaction-Id` de la API o, sin él, la correlación devuelta o la enviada. */
  readonly reference: string;
}

/**
 * La petición no llegó a responder: `timeout` si saltó el tiempo límite, `network` si falló la red. Cada sistema la traduce a su
 * error genérico con la correlación, nunca el detalle (ADR-0165 P-SEC-04).
 */
export class GatewayInterruption extends Error {
  readonly kind: 'timeout' | 'network';
  readonly correlation: string;

  constructor(kind: 'timeout' | 'network', correlation: string, options?: ErrorOptions) {
    super(kind === 'timeout' ? `Sin respuesta a tiempo (${correlation})` : `Sin respuesta de la red (${correlation})`, options);
    this.name = 'GatewayInterruption';
    this.kind = kind;
    this.correlation = correlation;
  }
}

export interface GatewayFetch {
  send(method: GatewayMethod, path: string, request?: GatewayRequest): Promise<GatewayReply>;
}

const SAFE_METHODS: ReadonlySet<GatewayMethod> = new Set(['GET', 'HEAD']);

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** `traceparent` W3C (versión 00, muestreado). El gateway lo reenvía tal cual. */
export function newTraceparent(): string {
  return `00-${randomHex(16)}-${randomHex(8)}-01`;
}

/** El cuerpo como `unknown`: vacío es `null`; lo que no es JSON, `undefined` (y no cumple ninguna validación). */
export async function readJsonBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === '') return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** El cuerpo leído: un archivo de éxito como `Blob`; lo demás (y todo error), como JSON. */
function bodyOf(response: Response, request: GatewayRequest): Promise<unknown> {
  return response.ok && request.responseType === 'blob' ? response.blob() : readJsonBody(response);
}

/** La referencia para soporte: el `X-Transaction-Id` de la API; si no, la correlación devuelta; si no, la enviada. */
function referenceOf(response: Response, correlation: string): string {
  return response.headers.get('x-transaction-id') ?? response.headers.get('x-correlation-id') ?? correlation;
}

/** Una cancelación de quien llama (o de la plataforma) no es un fallo: la descarta React Query. */
function isCancellation(error: unknown, signal: AbortSignal | undefined, timeout: AbortSignal): boolean {
  if (signal?.aborted === true) return true;
  return !timeout.aborted && error instanceof DOMException && error.name === 'AbortError';
}

/** El transporte de un cliente. Cada instancia numera sus correlaciones (`<prefijo>-0001`, `<prefijo>-0002`…). */
export function createGatewayFetch(config: GatewayFetchConfig): GatewayFetch {
  const { protocol, correlationPrefix } = config;
  const base = config.baseUrl.replace(/\/+$/, '');
  const readCookie = config.readCookie ?? protocol.readCookie;
  const onUnauthenticated = config.onUnauthenticated ?? protocol.onUnauthenticated;
  const timeoutMs = config.timeoutMs ?? REQUEST_TIMEOUT_MS;
  let sequence = 0;

  function headersFor(method: GatewayMethod, request: GatewayRequest, correlation: string): Record<string, string> {
    const headers: Record<string, string> = { ...request.headers, [protocol.correlationHeader]: correlation, [protocol.traceparentHeader]: newTraceparent() };
    // El sondeo automático no cuenta como actividad (SU-30); sin la cabecera en el protocolo, no se marca. Tampoco un refresco de una
    // lectura ya cargada (`markRefetchesAsBackground`: volver el foco, reconectar, intervalo, invalidar; F-37). Una escritura siempre cuenta.
    const background = request.background === true || (SAFE_METHODS.has(method) && isBackgroundSignal(request.signal));
    if (background && protocol.backgroundHeader !== undefined) headers[protocol.backgroundHeader] = '1';
    // El gateway exige un token antiforgery en todo método no seguro (G-977); el navegador pone `Origin`.
    if (config.language !== undefined) headers['Accept-Language'] = config.language();
    const csrf = SAFE_METHODS.has(method) ? null : readCookie(protocol.csrfCookie);
    if (csrf !== null) headers[protocol.csrfHeader] = csrf;
    return headers;
  }

  /** La petición: la sesión viaja en la cookie del mismo origen (ADR-0246 D4), sin tokens en el navegador. */
  function initFor(method: GatewayMethod, request: GatewayRequest, correlation: string, signal: AbortSignal): RequestInit {
    return {
      method,
      headers: headersFor(method, request, correlation),
      credentials: 'same-origin',
      signal,
      ...(request.body === undefined ? {} : { body: request.body }),
      ...(request.cache === undefined ? {} : { cache: request.cache }),
    };
  }

  async function send(method: GatewayMethod, path: string, request: GatewayRequest = {}): Promise<GatewayReply> {
    sequence += 1;
    const correlation = `${correlationPrefix}-${String(sequence).padStart(4, '0')}`;
    // La señal de quien llama y el tiempo límite, combinados: corta la primera que salte (también al leer el cuerpo).
    const timeout = AbortSignal.timeout(timeoutMs);
    const signal = request.signal === undefined ? timeout : AbortSignal.any([request.signal, timeout]);
    try {
      const response = await (config.fetchFn ?? fetch)(`${base}${path}`, initFor(method, request, correlation, signal));
      // El gateway ya no pudo renovar la sesión: el anfitrión avisa «Tu sesión terminó» sin recargar.
      if (response.status === 401) {
        sessionDown = true;
        onUnauthenticated();
      } else if (response.ok) sessionDown = false;
      const body = await bodyOf(response, request);
      return { status: response.status, ok: response.ok, headers: response.headers, body, correlation, reference: referenceOf(response, correlation) };
    } catch (error) {
      if (isCancellation(error, request.signal, timeout)) throw error;
      throw new GatewayInterruption(timeout.aborted ? 'timeout' : 'network', correlation, { cause: error });
    }
  }

  return { send };
}
