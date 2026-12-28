import { failureResult, successResult, type ResultError } from '../../domain/api-result.ts';
import { CATALOG } from '../../domain/connection-catalog.ts';
import { lastPosition, messageOf, parseSamples, recordsOf, withRecords, type ChangeLog } from './change-log.ts';
import { createDemoDelivery, type SendToKafka, type SigningKeys } from './demo-delivery.ts';
import { brokerOf, datasetFields, parseBook, statusOf, usesWebhook, visibleRecord, type ConnectionCall, type DataConnection, type EntityDataset } from '../../domain/data-connection.ts';
import { TOKEN_SECONDS, createDemoTokens } from './demo-token.ts';

/**
 * BORDE DE DEMOSTRACIÓN, solo para la máquina de quien desarrolla: hace de UMS (token), de borde de API pública (PADR-SSM-006) y de
 * entrega de cambios (PADR-SSM-008) hasta que existan, para que un sistema externo use una conexión creada en «Conexiones» (G-721). El
 * contrato es el del diseño: token de sistema a sistema, tenant sacado del token, solo las entidades y los campos visibles, Result,
 * webhooks firmados y cambios en orden. No hay cuotas, TLS, WAF ni auditoría, y nunca entrega fuera de esta máquina.
 *
 * La pantalla de MDM le publica las conexiones y los datos que muestra. De la clave de cliente solo recibe la huella; la de firma hace
 * falta entera para firmar, y solo la tiene en memoria.
 */
export interface StoredConnection {
  readonly connection: DataConnection;
  /** Huella SHA-256 de la clave de cliente; `null` si el borde no la conoce: hay que cambiarla. */
  readonly secretHash: string | null;
  readonly log: ChangeLog;
  /** Hasta qué cambio recibió ya su sistema por webhook o en su Kafka. */
  readonly delivered: number;
}

/** Las conexiones de cada tenant, por su código. */
export type EdgeState = Readonly<Record<string, readonly StoredConnection[]>>;

export interface DemoEdgeOptions {
  /** Las páginas que pueden publicar conexiones: las de MDM en esta máquina. */
  readonly origins: readonly string[];
  readonly state?: EdgeState;
  readonly onChange?: (state: EdgeState) => void;
  readonly sendToKafka?: SendToKafka;
  readonly now?: () => number;
}

export interface DemoEdge {
  readonly handle: (request: Request) => Promise<Response>;
  readonly stop: () => void;
}

const API_PREFIX = '/mdm/v1/';
const CHANGES = 'changes';
const CALLS_KEPT = 200;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const sha256 = async (text: string): Promise<string> => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).toString('hex');
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const transactionId = (): string => `TX-${String(new Date().getFullYear())}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

const NOT_FOUND = 'common.not_found';
class EdgeFailure extends Error {
  readonly code: ResultError | typeof NOT_FOUND;
  constructor(code: ResultError | typeof NOT_FOUND) {
    super(code);
    this.code = code;
  }
}

function failureResponse(code: EdgeFailure['code']): Response {
  const body =
    code === NOT_FOUND
      ? { ...failureResult('auth.forbidden'), code, type: '/problems/common-not-found', title: 'No encontrado', status: 404, detail: 'No existe ese registro o ese recurso.' }
      : failureResult(code);
  return Response.json({ ...body, transactionId: transactionId() }, { status: body.status, headers: { 'content-type': 'application/problem+json' } });
}

interface Resource {
  readonly dataset: EntityDataset;
  /** `null`: la lista. */
  readonly recordId: string | null;
}

/** El recurso y el rol de una entidad: `parties?roleTypeCode=CUSTOMER` son dos cosas en la petición. */
function resourceOf(dataset: EntityDataset): { readonly path: string; readonly role: string | null } {
  const [path = '', query] = CATALOG[dataset.entity].resource.split('?');
  return { path, role: new URLSearchParams(query).get('roleTypeCode') };
}

/** Qué entidad de la conexión se pide. Lo que la conexión no entrega se niega igual, exista o no en MDM. */
function requestedResource(connection: DataConnection, url: URL): Resource {
  const target = url.pathname.slice(API_PREFIX.length);
  const role = url.searchParams.get('roleTypeCode');
  for (const dataset of connection.datasets) {
    const resource = resourceOf(dataset);
    if (resource.role !== role) continue;
    if (target === resource.path) return { dataset, recordId: null };
    if (target.startsWith(`${resource.path}/`)) return { dataset, recordId: decodeURIComponent(target.slice(resource.path.length + 1)) };
  }
  throw new EdgeFailure('auth.forbidden');
}

/** Los campos pedidos, siempre dentro de los visibles; sin `fields`, todos los visibles. */
function requestedDataset(dataset: EntityDataset, url: URL): EntityDataset {
  const wanted = url.searchParams.get('fields')?.split(',').filter((field) => field !== '' && field !== 'id' && field !== 'version');
  if (wanted === undefined) return dataset;
  const visible = datasetFields(dataset);
  const fields = visible.filter((field) => wanted.includes(field));
  if (fields.length !== new Set(wanted).size) throw new EdgeFailure('auth.forbidden');
  return { entity: dataset.entity, allFields: false, fields };
}

/** El cursor es opaco para quien consulta: la posición desde la que sigue. */
const cursorAt = (position: number): string => Buffer.from(String(position)).toString('base64url');
function positionOf(cursor: string | null): number {
  if (cursor === null) return 0;
  const position = Number(Buffer.from(cursor, 'base64url').toString('utf8'));
  return Number.isInteger(position) && position > 0 ? position : 0;
}

function limitOf(url: URL): number {
  const text = url.searchParams.get('limit');
  const limit = text === null ? DEFAULT_LIMIT : Number(text);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) throw new EdgeFailure('validation.limit_out_of_range');
  return limit;
}

/** RFC 6749: la petición del token no responde con un Result, sino con el error de OAuth (PADR-SSM-006 D11.7). */
const tokenFailure = (error: string, status: number): Response => Response.json({ error }, { status, headers: { 'cache-control': 'no-store' } });

function clientCredentials(request: Request): readonly [id: string, secret: string] | null {
  const [scheme, value] = (request.headers.get('authorization') ?? '').split(' ');
  if (scheme?.toLowerCase() !== 'basic' || value === undefined) return null;
  const text = Buffer.from(value, 'base64').toString('utf8');
  const separator = text.indexOf(':');
  return separator < 1 ? null : [text.slice(0, separator), text.slice(separator + 1)];
}

/** A dónde entrega: si cambia, el receptor es otro y recibe todo desde el principio. */
const targetOf = ({ consumption, delivery, url, broker }: DataConnection): string => JSON.stringify([consumption, delivery, url, broker]);

/** La página y dónde seguir. Con los cambios hay cursor mientras haya algo: quien lo guarda no repite ni pierde ninguno. */
interface Answer {
  readonly body: object;
  readonly records: number;
}

function changesPage(log: ChangeLog, url: URL): Answer {
  const limit = limitOf(url);
  const from = positionOf(url.searchParams.get('cursor'));
  const pending = log.filter(({ position }) => position > from);
  const page = pending.slice(0, limit);
  const nextCursor = page.length === 0 ? null : cursorAt(lastPosition(page));
  return { body: { ...successResult(page.map(messageOf)), transactionId: transactionId(), nextCursor, hasMore: pending.length > page.length }, records: page.length };
}

function recordsPage(log: ChangeLog, connection: DataConnection, url: URL): Answer {
  const { dataset, recordId } = requestedResource(connection, url);
  const visible = requestedDataset(dataset, url);
  const limit = limitOf(url);
  const records = recordsOf(log, dataset.entity);
  if (recordId !== null) {
    const record = records.find(({ id }) => id === recordId);
    if (record === undefined) throw new EdgeFailure(NOT_FOUND);
    return { body: { isSuccess: true, code: 'ok', transactionId: transactionId(), data: visibleRecord(record, visible) }, records: 1 };
  }
  const from = positionOf(url.searchParams.get('cursor'));
  const page = records.slice(from, from + limit).map((record) => visibleRecord(record, visible));
  const hasMore = from + limit < records.length;
  return { body: { ...successResult(page), transactionId: transactionId(), nextCursor: hasMore ? cursorAt(from + limit) : null, hasMore }, records: page.length };
}

/** Solo una prueba correcta la deja lista; pausarla la apaga aunque el token siga vigente. Cada forma de conexión tiene su recurso. */
function answer({ connection, log }: StoredConnection, url: URL): Answer {
  if (statusOf(connection) !== 'passed') throw new EdgeFailure('auth.forbidden');
  const asksChanges = url.pathname === `${API_PREFIX}${CHANGES}`;
  if (connection.consumption === 'api' && !asksChanges) return recordsPage(log, connection, url);
  if (connection.consumption === 'projection' && connection.delivery === 'feed' && asksChanges) return changesPage(log, url);
  throw new EdgeFailure('auth.forbidden');
}

interface NewKey {
  readonly id: string;
  /** Solo de una clave de cliente. */
  readonly hash: string | null;
}

/** La conexión publicada, con lo que ya se sabía de ella y los datos nuevos. */
function published(connection: DataConnection, before: StoredConnection | undefined, { key, samples, at }: { readonly key: NewKey | null; readonly samples: ReturnType<typeof parseSamples>; readonly at: string }): StoredConnection {
  const { secretHash, log, delivered } = before ?? { secretHash: null, log: [], delivered: 0 };
  const sameTarget = before !== undefined && targetOf(before.connection) === targetOf(connection);
  return {
    connection,
    secretHash: (key?.id === connection.id ? key.hash : null) ?? secretHash,
    log: samples === null ? log : withRecords(log, samples, at),
    delivered: sameTarget ? delivered : 0,
  };
}

export async function createDemoEdge({ origins, state: saved = {}, onChange, sendToKafka, now = Date.now }: DemoEdgeOptions): Promise<DemoEdge> {
  const tokens = await createDemoTokens(now);
  const calls = new Map<string, ConnectionCall[]>();
  const signing = new Map<string, SigningKeys>();
  let state = saved;

  const find = (id: string) => Object.entries(state).flatMap(([tenantCode, items]) => items.filter(({ connection }) => connection.id === id).map((item) => ({ tenantCode, ...item })))[0];
  const setDelivered = (id: string, delivered: number): void => {
    state = Object.fromEntries(Object.entries(state).map(([tenantCode, items]) => [tenantCode, items.map((item) => (item.connection.id === id ? { ...item, delivered } : item))]));
    onChange?.(state);
  };
  const record = (tenantCode: string, call: ConnectionCall): void => {
    calls.set(tenantCode, [call, ...(calls.get(tenantCode) ?? []).filter(({ id }) => id !== call.id)].slice(0, CALLS_KEPT));
  };
  const delivery = createDemoDelivery({ find, keysOf: (id) => signing.get(id) ?? [], onDelivered: setDelivered, onCall: record, sendToKafka: sendToKafka ?? null, now });

  /** La clave nueva de una conexión: de firma, entera y solo en memoria; de cliente, su huella. */
  const learnKey = (key: unknown): NewKey | null => {
    if (!isRecord(key) || typeof key.id !== 'string') return null;
    // Al cambiarla, la anterior sigue firmando mientras MDM diga que vale.
    if (typeof key.secret === 'string') signing.set(key.id, [key.secret, ...(signing.get(key.id) ?? []).slice(0, 1)]);
    return { id: key.id, hash: typeof key.hash === 'string' ? key.hash : null };
  };
  /** La anterior deja de firmar cuando MDM ya no la guarda. */
  const forgetOldKeys = (connections: readonly DataConnection[]): void => {
    for (const { id, previousKey } of connections) {
      const [current] = signing.get(id) ?? [];
      if (previousKey === null && current !== undefined) signing.set(id, [current]);
    }
  };
  const knowsKey = ({ connection, secretHash }: StoredConnection): boolean => {
    if (brokerOf(connection) !== null) return true; // La credencial es del tenant.
    return usesWebhook(connection) ? signing.has(connection.id) : secretHash !== null;
  };

  /** Lo que tiene la pantalla de MDM: las conexiones que ya no están dejan de valer. */
  const publish = async (request: Request): Promise<Response> => {
    const body = (await request.json()) as unknown;
    if (!isRecord(body) || typeof body.tenantCode !== 'string') return new Response(null, { status: 400 });
    const { tenantCode } = body;
    const key = learnKey(body.key);
    const records = isRecord(body.records) ? body.records : {};
    const { connections } = parseBook({ connections: body.connections, calls: [] });
    const known = new Map((state[tenantCode] ?? []).map((item) => [item.connection.id, item]));
    const at = new Date(now()).toISOString();
    const items = connections.map((connection) => published(connection, known.get(connection.id), { key, samples: parseSamples(records[connection.id]), at }));
    forgetOldKeys(connections);
    state = { ...state, [tenantCode]: items };
    onChange?.(state);
    for (const { id } of connections) delivery.wake(id);
    return Response.json({ withoutKey: items.filter((item) => !knowsKey(item)).map(({ connection }) => connection.id) });
  };

  /** El tenant pide recibirlo todo otra vez (PADR-SSM-008, carga inicial). */
  const resend = async (request: Request): Promise<Response> => {
    const body = (await request.json()) as unknown;
    if (!isRecord(body) || typeof body.id !== 'string' || find(body.id) === undefined) return new Response(null, { status: 404 });
    setDelivered(body.id, 0);
    delivery.wake(body.id);
    return new Response(null, { status: 204 });
  };

  const token = async (request: Request): Promise<Response> => {
    const credentials = clientCredentials(request);
    const form = new URLSearchParams(await request.text());
    if (form.get('grant_type') !== 'client_credentials') return tokenFailure('unsupported_grant_type', 400);
    const found = credentials === null ? undefined : find(credentials[0]);
    if (credentials === null || found?.secretHash !== (await sha256(credentials[1]))) return tokenFailure('invalid_client', 401);
    // Apagada, ni siquiera obtiene un token (PADR-SSM-006 D5.4).
    if (found.connection.paused) return tokenFailure('unauthorized_client', 400);
    const accessToken = await tokens.issue({ sub: found.connection.id, tenant_id: found.tenantCode });
    return Response.json({ access_token: accessToken, token_type: 'Bearer', expires_in: TOKEN_SECONDS }, { headers: { 'cache-control': 'no-store' } });
  };

  const consult = async (request: Request, url: URL): Promise<Response> => {
    const claims = await tokens.read((request.headers.get('authorization') ?? '').replace(/^bearer /i, ''));
    const found = claims === null ? undefined : find(claims.sub);
    // El tenant es el del token: si la conexión ya no existe o es de otro, el token no vale.
    if (claims === null || found?.tenantCode !== claims.tenant_id) return failureResponse('auth.unauthenticated');
    const start = performance.now();
    const log = (ok: boolean, code: string, records: number) => {
      const call: ConnectionCall = { id: `msg_${crypto.randomUUID()}`, connectionId: claims.sub, at: new Date(now()).toISOString(), kind: 'use', real: true, ok, code, records, milliseconds: Math.round(performance.now() - start) };
      record(found.tenantCode, call);
    };
    try {
      const { body, records } = answer(found, url);
      log(true, 'ok', records);
      return Response.json(body);
    } catch (error) {
      const code = error instanceof EdgeFailure ? error.code : 'server.unexpected_error';
      if (!(error instanceof EdgeFailure)) console.error('Borde de demostración:', error);
      log(false, code, 0);
      return failureResponse(code);
    }
  };

  /** Lo que usa la pantalla de MDM: publicar sus conexiones y ver quién consultó. Solo desde sus páginas. */
  const administer = async (request: Request, url: URL): Promise<Response> => {
    const origin = request.headers.get('origin') ?? '';
    if (!origins.includes(origin)) return new Response(null, { status: 403 });
    const reply = async (): Promise<Response> => {
      if (request.method === 'OPTIONS') return new Response(null, { status: 204 });
      if (request.method === 'PUT' && url.pathname === '/demo/connections') return publish(request);
      if (request.method === 'POST' && url.pathname === '/demo/resend') return resend(request);
      if (request.method === 'GET' && url.pathname === '/demo/calls') return Response.json({ calls: calls.get(url.searchParams.get('tenant') ?? '') ?? [] });
      return new Response(null, { status: 404 });
    };
    const response = await reply();
    response.headers.set('access-control-allow-origin', origin);
    response.headers.set('access-control-allow-methods', 'GET, POST, PUT');
    response.headers.set('access-control-allow-headers', 'content-type');
    response.headers.set('vary', 'origin');
    return response;
  };

  const handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/demo/')) return administer(request, url);
    if (url.pathname === '/health') return Response.json({ status: 'ok' });
    if (request.method === 'POST' && url.pathname === '/oauth/token') return token(request);
    if (request.method === 'GET' && url.pathname.startsWith(API_PREFIX)) return consult(request, url);
    return failureResponse(NOT_FOUND);
  };
  return { handle, stop: delivery.stop };
}
