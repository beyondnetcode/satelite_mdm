import { SUITE_GATEWAY_PROTOCOL } from '@suite/contracts';
import { GatewayInterruption, createGatewayFetch, type GatewayFetch, type GatewayReply } from '@suite/http';
import { getLocale } from '@suite/ui';
import { MdmContractError, MdmNetworkError, MdmProblemError, parseProblemDetails, problemOf } from '@mdm/contracts';
import { GatewayThrottledError } from '../../application/gateway-errors.ts';

/*
 * Transporte HTTP de MDM (API-MDM-002 §2) sobre el transporte común de la suite (`@suite/http`, G-1371: doble envío
 * antiforgery, correlación, `traceparent`, aviso de sesión terminada en 401 y tiempo límite): arma la URL y la consulta,
 * serializa el cuerpo, envía `If-Match` y
 * traduce las respuestas de error a los errores del contrato (`MdmProblemError`, `MdmNetworkError`,
 * `MdmContractError`). No conoce operaciones: eso es del cliente (`http-mdm-gateway.ts`). La validación de las
 * respuestas de éxito la hace `withResponseValidation`, no este archivo.
 */

export type QueryValue = string | number | boolean | null | undefined | ReadonlyArray<string | number>;
export type Query = Readonly<Record<string, QueryValue>>;

export interface RequestOptions {
  readonly query?: Query;
  /**
   * JSON, salvo un `FormData`, que viaja tal cual como `multipart/form-data` (IM-02), y un `Blob`, que viaja tal cual con su
   * propio tipo (`text/csv` de PI-07).
   */
  readonly body?: unknown;
  /** Versión del agregado que se escribe: viaja como `If-Match: "n"` (§2.1). */
  readonly ifMatch?: number;
  /** `If-None-Match: *`: solo crear (CO-06 al declarar la escalera). */
  readonly createOnly?: boolean;
  readonly signal?: AbortSignal;
  /**
   * `blob`: la respuesta de éxito es un archivo (DI-01, la plantilla `.xlsx` de las clases IMO) y llega como `Blob`; la
   * de error sigue siendo Problem Details. Por omisión, JSON.
   */
  readonly accept?: { readonly mediaType: string };
  /**
   * Tiempo límite de esta petición, si necesita más que el común: cuenta también el envío, y un archivo grande no cabe en él
   * (IM-02). Nunca acorta el del transporte.
   */
  readonly timeoutMs?: number;
  /**
   * No guarda nada aunque no sea un `GET` (una vista previa, un ensayo): sin respuesta, se trata como una lectura. Por omisión, todo lo
   * que no es `GET` es una escritura.
   */
  readonly savesNothing?: boolean;
}

/** Respuesta de éxito: el cuerpo ya interpretado (o `null` si no lo hay) y la versión del `ETag`, si vino. */
export interface TransportResponse {
  readonly status: number;
  readonly body: unknown;
  readonly etagVersion: number | null;
}

export interface HttpTransport {
  request(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, options?: RequestOptions): Promise<TransportResponse>;
}

export interface TransportConfig {
  /** Base del gateway único para MDM (`MDM_BFF_BASE`, `/api/mdm`): la ruta del contrato se le añade tal cual. */
  readonly baseUrl: string;
  readonly fetchFn?: typeof fetch;
  /** Cookie del navegador de la que se lee el token antiforgery del gateway (se inyecta en las pruebas). */
  readonly readCookie?: (name: string) => string | null;
  /** Qué hacer cuando el gateway responde 401 (por defecto, avisar al anfitrión: «Tu sesión terminó»). */
  readonly onUnauthenticated?: () => void;
  /** Una escritura se quedó sin respuesta y no se sabe si se guardó (D-138): lo que hay en pantalla puede estar atrasado. */
  readonly onUnansweredWrite?: () => void;
  /** Tiempo límite de cada petición; por omisión, el del transporte común (se acorta en las pruebas). */
  readonly timeoutMs?: number;
}

/** `Retry-After` en segundos (la forma de fecha HTTP no se interpreta: se trata como ausente). */
export function parseRetryAfter(header: string | null): number | null {
  if (header === null || !/^\d{1,5}$/.test(header.trim())) return null;
  return Number(header.trim());
}

/** `traceparent` W3C (versión 00, muestreado): el del transporte común. El gateway lo reenvía tal cual (`ProxyHeaderTests`). */
export { newTraceparent } from '@suite/http';

/** Prefijo de la correlación de MDM en los logs (`mdm-http-0001`). */
const CORRELATION_PREFIX = 'mdm-http';
/** El de las peticiones con su propio tiempo límite: cada transporte numera aparte, y así no se repite ninguna correlación. */
const UPLOAD_CORRELATION_PREFIX = `${CORRELATION_PREFIX}-upload`;

let sequence = 0;

/** Una correlación local, para un error que no viene de una petición (p. ej. una escritura sin `ETag`). */
export function newCorrelation(): string {
  sequence += 1;
  return `${CORRELATION_PREFIX}-x${String(sequence).padStart(4, '0')}`;
}

/** Cadena de consulta: omite lo ausente, repite las listas y no codifica lo que no hace falta. */
export function buildQuery(query: Query | undefined): string {
  if (query === undefined) return '';
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') continue;
    if (typeof value === 'object') {
      for (const item of value) params.append(name, String(item));
    } else {
      params.append(name, String(value));
    }
  }
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

/** `ETag: "7"` → `7`; cualquier otra forma (débil, sin comillas, no numérica) no es una versión. */
export function parseEtagVersion(header: string | null): number | null {
  if (header === null) return null;
  const match = /^"(\d+)"$/.exec(header.trim());
  if (match === null) return null;
  const version = Number(match[1]);
  return Number.isSafeInteger(version) && version >= 1 ? version : null;
}

/** Respuestas que el servicio no escribió: el BFF o la red intermedia. Equivalen a «sin respuesta». */
function isGatewayFailure(status: number): boolean {
  return status === 408 || status === 502 || status === 503 || status === 504;
}

const SYNTHETIC_TITLE: Readonly<Record<number, string>> = { 401: 'No autenticado', 403: 'Sin permiso', 404: 'No encontrado', 500: 'Error inesperado' };
const SYNTHETIC_CODE: Readonly<Record<number, string>> = {
  401: 'auth.unauthenticated',
  403: 'auth.forbidden',
  404: 'common.not_found',
  500: 'server.unexpected_error',
};

/**
 * El código que la persona comunica a soporte (ADR-0096 §2.2) es la `reference` del transporte común: el `transactionId` que la
 * API puso en `X-Transaction-Id` y con el que ya cosió sus logs y trazas; si no llegó (el gateway o un proxy respondió antes), el
 * de `X-Correlation-Id` y, en último caso, la correlación que se envió.
 */
function failure(reply: GatewayReply, mayHaveSaved: boolean): Error {
  const transactionId = reply.headers.get('x-transaction-id');
  const correlation = reply.reference;
  if (reply.status === 429) return new GatewayThrottledError(correlation, parseRetryAfter(reply.headers.get('Retry-After')));
  const problem = parseProblemDetails(reply.body);
  if (problem !== null) return new MdmProblemError(problem, transactionId ?? problem.instance ?? correlation);
  // El gateway dejó de esperar (504) o el servicio no contestó a tiempo (408): un tiempo agotado, que no se reintenta (G-1373).
  if (isGatewayFailure(reply.status)) return new MdmNetworkError(correlation, { timedOut: reply.status === 504 || reply.status === 408, mayHaveSaved });
  // El BFF o un proxy puede rechazar sin Problem Details (sesión vencida, ruta inexistente): se conserva el estado.
  const code = SYNTHETIC_CODE[reply.status];
  if (code !== undefined) {
    const synthetic = problemOf(reply.status, code, { title: SYNTHETIC_TITLE[reply.status] ?? code, detail: null, instance: null, errors: {} });
    if (synthetic !== null) return new MdmProblemError(synthetic, correlation);
  }
  return new MdmContractError(`HTTP ${String(reply.status)}`, 'respuesta de error sin Problem Details', correlation);
}

/** JSON por omisión; un archivo (DI-01) acepta su tipo y, si falla, el Problem Details. */
function acceptOf(options: RequestOptions): string {
  return options.accept === undefined ? 'application/json' : `${options.accept.mediaType}, application/problem+json`;
}

/**
 * `Content-Type` del cuerpo: JSON salvo `multipart/form-data` (IM-02), en el que el navegador pone el suyo con su `boundary`,
 * y un `Blob`, que declara el suyo (`text/csv` de PI-07). Sin cuerpo, ninguno.
 */
function contentTypeOf(body: unknown): string | null {
  if (body === undefined || body instanceof FormData) return null;
  if (body instanceof Blob) return body.type === '' ? 'application/octet-stream' : body.type;
  return 'application/json';
}

/**
 * Las cabeceras propias de MDM; las del protocolo (correlación, traza, antiforgery) las pone el transporte común. Ninguna de
 * alcance: el tenant lo pone el BFF a partir del JWT y no hay filtro por sede (decisión del propietario 2026-12-18).
 */
function headersOf(options: RequestOptions): Record<string, string> {
  const headers: Record<string, string> = { Accept: acceptOf(options) };
  const contentType = contentTypeOf(options.body);
  if (contentType !== null) headers['Content-Type'] = contentType;
  if (options.ifMatch !== undefined) headers['If-Match'] = `"${String(options.ifMatch)}"`;
  if (options.createOnly === true) headers['If-None-Match'] = '*';
  return headers;
}

/** El cuerpo tal cual (`FormData` de IM-02, `Blob` de PI-07) o en JSON. */
function bodyOf(body: unknown): BodyInit | undefined {
  if (body === undefined) return undefined;
  return body instanceof FormData || body instanceof Blob ? body : JSON.stringify(body);
}

export function createHttpTransport({ baseUrl, fetchFn, readCookie, onUnauthenticated, onUnansweredWrite, timeoutMs }: TransportConfig): HttpTransport {
  const common = { baseUrl, protocol: SUITE_GATEWAY_PROTOCOL, fetchFn, readCookie, onUnauthenticated, language: getLocale };
  const gateway = createGatewayFetch({ ...common, correlationPrefix: CORRELATION_PREFIX, timeoutMs });
  // El tiempo límite es de cada transporte, así que una espera distinta pide otro; se guarda para que su numeración siga.
  const patient = new Map<number, GatewayFetch>();
  function gatewayFor(requested: number | undefined): GatewayFetch {
    if (requested === undefined) return gateway;
    const limit = Math.max(timeoutMs ?? 0, requested);
    const known = patient.get(limit) ?? createGatewayFetch({ ...common, correlationPrefix: UPLOAD_CORRELATION_PREFIX, timeoutMs: limit });
    patient.set(limit, known);
    return known;
  }

  async function exchange(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, options: RequestOptions): Promise<TransportResponse> {
    const mayHaveSaved = method !== 'GET' && options.savesNothing !== true;
    let reply: GatewayReply;
    try {
      reply = await gatewayFor(options.timeoutMs).send(method, `${path}${buildQuery(options.query)}`, {
        headers: headersOf(options),
        body: bodyOf(options.body),
        signal: options.signal,
        responseType: options.accept === undefined ? 'json' : 'blob',
      });
    } catch (error) {
      // Una petición cancelada no es un fallo de red: React Query la descarta por su cuenta.
      if (!(error instanceof GatewayInterruption)) throw error;
      throw new MdmNetworkError(error.correlation, { cause: error, timedOut: error.kind === 'timeout', mayHaveSaved });
    }
    // Un 401 ya lo avisó el transporte común: el gateway no pudo renovar la sesión y se reinicia sin recargar.
    if (!reply.ok) throw failure(reply, mayHaveSaved);
    return { status: reply.status, body: reply.body ?? null, etagVersion: parseEtagVersion(reply.headers.get('ETag')) };
  }

  return {
    async request(method, path, options = {}) {
      try {
        return await exchange(method, path, options);
      } catch (error) {
        if (error instanceof MdmNetworkError && error.mayHaveSaved) onUnansweredWrite?.();
        throw error;
      }
    },
  };
}
