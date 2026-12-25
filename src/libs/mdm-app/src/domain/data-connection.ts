import { successResult } from './api-result.ts';
import {
  BROKERS,
  EMPTY_BROKER,
  MECHANISMS,
  areServers,
  destinationOf,
  destinationsOf,
  isDestination,
  isLoopbackHost,
  isPublicHost,
  isVirtualHost,
  normalizedBroker,
  type Broker,
  type BrokerTarget,
} from './broker-target.ts';
import { isProjectionTables, type ProjectionTables } from './database-target.ts';
import { CATALOG, ENTITIES, entityEvent, entityFields, fieldKind, isEntity, type DatasetField, type Entity } from './connection-catalog.ts';
import { activeKey, isDelivery, isPreviousKey, savedHealth, type DeliveryHealth, type PreviousKey, type WebhookDelivery } from './webhook-delivery.ts';

/**
 * PROTOTIPO de las conexiones de los sistemas del tenant con MDM (PADR-SSM-006 y 008 de satelite_ssm, sin efecto hasta que el
 * núcleo los acepte). El administrador crea la conexión, define su dataset, prueba la respuesta y la monitorea; solo una prueba
 * correcta la deja lista para consumir. Se conecta contra el bus de eventos (una proyección: copia que MDM mantiene al día con cada
 * cambio) o contra la API en línea, y el dataset dice qué entidades se ven y con qué campos.
 */
export type Consumption = 'projection' | 'api';
/**
 * Cómo llega la proyección al sistema del cliente (PADR-SSM-008 v0.3.0). Con `kafka` y `rabbitmq` MDM deja cada cambio en el topic o
 * la cola que indica el tenant, en su propio bróker: el Kafka de la suite mezcla a todos los tenants y no se abre a nadie de fuera.
 */
export const DELIVERIES = ['webhook', 'feed', ...BROKERS] as const;
export type Delivery = (typeof DELIVERIES)[number];
/** Lo que se elige primero: que MDM avise a una dirección, un bus (o la consulta de sus cambios) o preguntar a la API. */
export type Way = 'webhook' | 'bus' | 'api';
export const BUS_DELIVERIES = ['feed', ...BROKERS] as const satisfies readonly Delivery[];

export interface OrganizationRef {
  readonly id: string;
  readonly name: string;
}

/** Una entidad visible en la conexión: con todos sus campos o solo con los elegidos. */
export interface EntityDataset {
  readonly entity: Entity;
  readonly allFields: boolean;
  readonly fields: readonly DatasetField[];
}

/** Lo que elige el administrador. No hay tenant: sale de la sesión, nunca de un campo. */
export interface ConnectionDraft {
  readonly name: string;
  readonly consumption: Consumption;
  /** Las entidades visibles, sin repetir; las que no están aquí no se entregan. */
  readonly datasets: readonly EntityDataset[];
  /** Solo los socios de negocio elegidos; si no, todos los del tenant. */
  readonly onlySome: boolean;
  readonly organizations: readonly OrganizationRef[];
  readonly delivery: Delivery;
  readonly url: string;
  readonly broker: BrokerTarget;
}

export type TestState = 'untested' | 'passed' | 'failed';
export type ConnectionStatus = TestState | 'paused';

export interface DataConnection extends ConnectionDraft, DeliveryHealth {
  readonly id: string;
  readonly createdAt: string;
  readonly test: TestState;
  /** Solo los últimos caracteres: la clave completa se muestra una vez y no se guarda. Vacía si la credencial es del tenant. */
  readonly secretHint: string;
  /** La clave de firma anterior, si se cambió: sigue valiendo un tiempo. Solo con webhook. */
  readonly previousKey: PreviousKey | null;
  /** Las tablas de su proyección en la base del tenant; `null` si no se ha pedido crearlas. */
  readonly tables: ProjectionTables | null;
}

/** Una respuesta registrada en el monitoreo: solo sus medidas, nunca los datos que llevaba. */
export interface ConnectionCall {
  readonly id: string;
  readonly connectionId: string;
  readonly at: string;
  readonly kind: 'test' | 'use';
  /** La hizo de verdad un sistema del tenant, por el borde de demostración; si no, el consumo es simulado. */
  readonly real?: boolean;
  readonly ok: boolean;
  /** El código del Result, si fue el sistema del tenant quien preguntó. */
  readonly code?: string;
  /** Los intentos, si MDM entregó un cambio por webhook. El `id` de la respuesta es su `webhook-id`, el mismo en cada intento. */
  readonly delivery?: WebhookDelivery;
  readonly records: number;
  readonly milliseconds: number;
}

export interface ConnectionBook {
  readonly connections: readonly DataConnection[];
  readonly calls: readonly ConnectionCall[];
}

export const EMPTY_BOOK: ConnectionBook = { connections: [], calls: [] };
/** El prototipo guarda solo las últimas respuestas de cada conexión. */
export const CALL_LIMIT = 20;
export const NAME_MAX = 80;

export const EMPTY_DRAFT: ConnectionDraft = {
  name: '',
  consumption: 'projection',
  datasets: [],
  onlySome: false,
  organizations: [],
  delivery: 'webhook',
  url: '',
  broker: EMPTY_BROKER,
};

export function usesWebhook(draft: Pick<ConnectionDraft, 'consumption' | 'delivery'>): boolean {
  return draft.consumption === 'projection' && draft.delivery === 'webhook';
}

export function wayOf(draft: Pick<ConnectionDraft, 'consumption' | 'delivery'>): Way {
  if (draft.consumption === 'api') return 'api';
  return draft.delivery === 'webhook' ? 'webhook' : 'bus';
}

export function withWay(draft: ConnectionDraft, way: Way): ConnectionDraft {
  if (way === 'api') return { ...draft, consumption: 'api' };
  if (way === 'webhook') return { ...draft, consumption: 'projection', delivery: 'webhook' };
  return { ...draft, consumption: 'projection', delivery: draft.delivery === 'webhook' ? 'feed' : draft.delivery };
}

/** El bróker del tenant en el que MDM deja los cambios; `null` si llegan de otra forma. */
export function brokerOf(draft: Pick<ConnectionDraft, 'consumption' | 'delivery'>): Broker | null {
  if (draft.consumption === 'api') return null;
  return BROKERS.find((broker) => broker === draft.delivery) ?? null;
}

const entitiesOf = (draft: Pick<ConnectionDraft, 'datasets'>): readonly Entity[] => draft.datasets.map(({ entity }) => entity);

/** Los topics o colas del tenant que usa la conexión, sin repetir. */
export function brokerDestinations(draft: Pick<ConnectionDraft, 'datasets' | 'broker'>): readonly string[] {
  return destinationsOf(draft.broker, entitiesOf(draft));
}

/**
 * Si hay que escribir la contraseña del bróker: al crear, y también al cambiar a dónde o con qué usuario se entra. Así, quien edita
 * una conexión no puede mandar la contraseña ya guardada a otro servidor.
 */
export function needsPassword(current: ConnectionDraft | null, draft: ConnectionDraft): boolean {
  const broker = brokerOf(draft);
  if (broker === null) return false;
  if (current === null || brokerOf(current) !== broker) return true;
  const [before, after] = [current, draft].map((item) => normalizedBroker(broker, item.broker, []));
  return (['servers', 'user', 'mechanism', 'virtualHost'] as const).some((key) => before?.[key] !== after?.[key]);
}

/** Los campos visibles de una entidad, en el orden del contrato. */
export function datasetFields({ entity, allFields, fields }: EntityDataset): readonly DatasetField[] {
  const all = entityFields(entity);
  return allFields ? all : all.filter((field) => fields.includes(field));
}

/** El filtro de socios de negocio solo acota las entidades cuyos registros son de uno; los catálogos van completos. */
export function hasOrganizationData(draft: Pick<ConnectionDraft, 'datasets'>): boolean {
  return draft.datasets.some(({ entity }) => CATALOG[entity].ofOrganization);
}

/** Si la conexión se limita a unos socios de negocio. */
export function isLimited(draft: Pick<ConnectionDraft, 'datasets' | 'onlySome'>): boolean {
  return draft.onlySome && hasOrganizationData(draft);
}

/** Los campos con los que casi siempre basta: datos simples que nunca vienen vacíos. */
export function essentialFields(entity: Entity): readonly DatasetField[] {
  return entityFields(entity).filter((field) => ['text', 'number', 'flag'].includes(fieldKind(entity, field)) && !field.endsWith('At'));
}

/** Una entidad con estos campos; si son todos, queda como «todos los campos». */
export function datasetOf(entity: Entity, fields: readonly DatasetField[]): EntityDataset {
  const all = entityFields(entity);
  const allFields = all.every((field) => fields.includes(field));
  return { entity, allFields, fields: allFields ? [] : all.filter((field) => fields.includes(field)) };
}

/** El borrador con ese dataset en lugar del que tuviera la entidad, o añadido si no estaba. */
export function withDataset(draft: ConnectionDraft, dataset: EntityDataset): ConnectionDraft {
  const known = draft.datasets.some(({ entity }) => entity === dataset.entity);
  return { ...draft, datasets: known ? draft.datasets.map((item) => (item.entity === dataset.entity ? dataset : item)) : [...draft.datasets, dataset] };
}

/** El borrador con una entidad visible (al principio, con todos sus campos) o sin ella. */
export function withEntity(draft: ConnectionDraft, entity: Entity, visible: boolean): ConnectionDraft {
  const others = draft.datasets.filter((dataset) => dataset.entity !== entity);
  return { ...draft, datasets: visible ? [...others, { entity, allFields: true, fields: [] }] : others };
}

/** Un receptor público por HTTPS: sin credenciales en la dirección ni direcciones IP o nombres de red interna. */
export function isReceiverUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'https:' && url.username === '' && url.password === '' && isPublicHost(url.hostname);
}

/** Una dirección de esta misma máquina: solo vale con el borde de demostración. */
export function isLoopbackUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol) && url.username === '' && url.password === '' && isLoopbackHost(url.hostname);
}

/** `passwordMissing`: falta la contraseña del bróker. `local`: se admiten destinos en esta máquina, los del borde de demostración. */
export interface DraftChecks {
  readonly passwordMissing?: boolean;
  readonly local?: boolean;
}

export type DraftProblem = 'name' | 'entities' | 'fields' | 'organizations' | 'url' | 'servers' | 'virtualHost' | 'user' | 'password' | 'destination';

function brokerProblems(draft: ConnectionDraft, { passwordMissing = false, local = false }: DraftChecks): ReadonlyArray<readonly [DraftProblem, boolean]> {
  const broker = brokerOf(draft);
  if (broker === null) return [];
  const { servers, virtualHost, user } = draft.broker;
  return [
    ['servers', !areServers(broker, servers, local)],
    ['virtualHost', broker === 'rabbitmq' && !isVirtualHost(virtualHost)],
    ['user', user.trim() === ''],
    ['password', passwordMissing],
    ['destination', brokerDestinations(draft).some((name) => !isDestination(broker, name))],
  ];
}

/** Lo que falta o está mal. La contraseña del bróker no va en el borrador: quien la pide dice si falta. */
export function draftProblems(draft: ConnectionDraft, given: DraftChecks = {}): readonly DraftProblem[] {
  const checks: ReadonlyArray<readonly [DraftProblem, boolean]> = [
    ['name', draft.name.trim() === '' || draft.name.trim().length > NAME_MAX],
    ['entities', draft.datasets.length === 0],
    ['fields', draft.datasets.some((dataset) => datasetFields(dataset).length === 0)],
    ['organizations', isLimited(draft) && draft.organizations.length === 0],
    ['url', usesWebhook(draft) && !isReceiverUrl(draft.url) && !(given.local === true && isLoopbackUrl(draft.url))],
    ...brokerProblems(draft, given),
  ];
  return checks.filter(([, wrong]) => wrong).map(([problem]) => problem);
}

/** Lo que se guarda, sin lo que ya no aplica a lo elegido. */
export function normalizedDraft(draft: ConnectionDraft): ConnectionDraft {
  const broker = brokerOf(draft);
  return {
    name: draft.name.trim(),
    consumption: draft.consumption,
    datasets: ENTITIES.flatMap((entity) => draft.datasets.filter((dataset) => dataset.entity === entity)).map((dataset) => ({
      ...dataset,
      fields: dataset.allFields ? [] : datasetFields(dataset),
    })),
    onlySome: isLimited(draft),
    organizations: isLimited(draft) ? draft.organizations : [],
    delivery: draft.delivery,
    url: usesWebhook(draft) ? draft.url.trim() : '',
    broker: broker === null ? EMPTY_BROKER : normalizedBroker(broker, draft.broker, entitiesOf(draft)),
  };
}

export function statusOf(connection: Pick<DataConnection, 'paused' | 'test'>): ConnectionStatus {
  return connection.paused ? 'paused' : connection.test;
}

export type DatasetRecord = Readonly<Record<string, unknown>>;

/** Quién creó, cambió o solicitó algo: dato interno de MDM que ninguna conexión entrega, tampoco dentro de otro campo. */
const isActor = (key: string): boolean => key.endsWith('By');

function withoutActors(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutActors);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !isActor(key)).map(([key, inner]) => [key, withoutActors(inner)]));
}

/** Un registro leído de MDM, con la clave y la versión que lo identifican. */
export interface SourceRecord {
  readonly id: string;
  readonly version: number;
  readonly values: object;
}

/** Un registro con solo los campos elegidos. `id` y `version` van siempre: así el receptor sabe cuál es el último. */
export function projectRecord({ id, version, values }: SourceRecord, fields: readonly DatasetField[]): DatasetRecord {
  const source: DatasetRecord = { ...values };
  return { id, version, ...Object.fromEntries(fields.map((field) => [field, withoutActors(source[field] ?? null)])) };
}

export const API_BASE = 'https://api.example.com/mdm/v1';

/** La consulta en línea de una entidad: solo sus campos visibles. */
export function datasetUrl(dataset: EntityDataset): string {
  const { resource } = CATALOG[dataset.entity];
  return `${API_BASE}/${resource}${resource.includes('?') ? '&' : '?'}fields=${datasetFields(dataset).join(',')}`;
}

export function changesUrl(): string {
  return `${API_BASE}/changes`;
}

/** Una conexión guardada, con el código del tenant de la sesión. */
export type ConnectionTarget = ConnectionDraft & Pick<DataConnection, 'id'> & { readonly tenantCode: string; readonly previousKey?: PreviousKey | null };

/** Cómo entrega MDM en el bróker del tenant: cifrado, con confirmación y con la clave del registro para conservar su orden. */
function brokerText(draft: ConnectionDraft, broker: Broker): string {
  const { servers, user, mechanism, virtualHost } = draft.broker;
  const targets = draft.datasets.map(({ entity }) => `${entityEvent(entity)} → ${destinationOf(draft.broker, entity)}`);
  const access =
    broker === 'kafka'
      ? [`bootstrap.servers: ${servers}`, 'security.protocol: SASL_SSL', `sasl.mechanisms: ${mechanism}`, `sasl.username: ${user}`, 'acks: all', 'key: <entidad>:<id>']
      : [`amqps://${servers}`, `virtual host: ${virtualHost}`, `user: ${user}`, 'delivery mode: persistent', 'publisher confirms: on'];
  return [...access, '', ...targets].join('\n');
}

/** La petición que haría cada forma de consumo (diseño propuesto; las direcciones de MDM son de ejemplo). */
export function requestText(draft: ConnectionTarget, now = Date.now()): string {
  const broker = brokerOf(draft);
  if (broker !== null) return brokerText(draft, broker);
  if (usesWebhook(draft)) {
    // Mientras vale la clave anterior van las dos firmas, separadas por un espacio: el receptor acepta la que conozca.
    const signatures = activeKey(draft.previousKey ?? null, now) === null ? 'v1,…' : 'v1,… v1,…';
    return `POST ${draft.url}\nwebhook-id: msg_…\nwebhook-timestamp: …\nwebhook-signature: ${signatures}`;
  }
  const urls = draft.consumption === 'api' ? draft.datasets.map(datasetUrl) : [`${changesUrl()}?cursor=…`];
  return urls.map((url) => `GET ${url}\nAuthorization: Bearer …`).join('\n\n');
}

/** Es el sistema del tenant quien pregunta a MDM, y recibe un Result; con webhook o en su bróker es MDM quien entrega. */
export const asksMdm = (draft: ConnectionDraft): boolean => brokerOf(draft) === null && !usesWebhook(draft);

/** La muestra leída de una entidad. */
export interface EntitySample {
  readonly entity: Entity;
  readonly records: readonly DatasetRecord[];
}

export interface SampleResponse {
  /** `null`: la respuesta mezcla todas las entidades de la conexión. */
  readonly entity: Entity | null;
  readonly body: object;
}

/**
 * Lo que recibiría el sistema del tenant: con la API, la página de cada entidad; con webhook o en su bróker, el primer cambio de cada una;
 * con la consulta de cambios, una página con los de todas.
 */
export function sampleResponses(draft: ConnectionDraft, samples: readonly EntitySample[], timestamp: string): readonly SampleResponse[] {
  if (draft.consumption === 'api') return samples.map(({ entity, records }) => ({ entity, body: successResult(records) }));
  const changes = samples.map(({ entity, records }) => ({ entity, items: records.map((data) => ({ type: entityEvent(entity), timestamp, data })) }));
  if (draft.delivery === 'feed') return [{ entity: null, body: successResult(changes.flatMap(({ items }) => items)) }];
  return changes.flatMap(({ entity, items }) => items.slice(0, 1).map((body) => ({ entity, body })));
}

/** De un registro leído con todos sus campos, solo lo que entrega el dataset. */
export function visibleRecord(record: DatasetRecord, dataset: EntityDataset): DatasetRecord {
  return Object.fromEntries(['id', 'version', ...datasetFields(dataset)].map((key) => [key, record[key] ?? null]));
}

/** El primer mensaje o la respuesta de una entidad tal como llegaría con lo elegido en el borrador; `null` si no hay registros. */
export function previewBody(draft: ConnectionDraft, dataset: EntityDataset, records: readonly DatasetRecord[], timestamp: string): object | null {
  const visible = records.slice(0, 1).map((record) => visibleRecord(record, dataset));
  return visible.length === 0 ? null : (sampleResponses(draft, [{ entity: dataset.entity, records: visible }], timestamp)[0]?.body ?? null);
}

export interface CallSummary {
  readonly total: number;
  readonly failed: number;
  readonly averageMilliseconds: number | null;
  readonly lastOkAt: string | null;
}

export function summarize(calls: readonly ConnectionCall[]): CallSummary {
  const ok = calls.filter((call) => call.ok);
  return {
    total: calls.length,
    failed: calls.length - ok.length,
    averageMilliseconds: calls.length === 0 ? null : Math.round(calls.reduce((sum, call) => sum + call.milliseconds, 0) / calls.length),
    lastOkAt: ok[0]?.at ?? null,
  };
}

/** Añade una respuesta (la más reciente primero) y recorta solo las de su conexión. */
export function withCall(book: ConnectionBook, call: ConnectionCall): ConnectionBook {
  const own = [call, ...book.calls.filter((item) => item.connectionId === call.connectionId)].slice(0, CALL_LIMIT);
  return { ...book, calls: [...own, ...book.calls.filter((item) => item.connectionId !== call.connectionId)] };
}

/** Añade las consultas que hicieron los sistemas del tenant y aún no estaban, de la más antigua a la más reciente. */
export function withRealCalls(book: ConnectionBook, calls: readonly ConnectionCall[]): ConnectionBook {
  const known = new Set(book.calls.map(({ id }) => id));
  // Un webhook que se reintenta es la misma entrega con un intento más.
  const retried = new Map(calls.filter(isCall).map((call) => [call.id, call]));
  const attemptsOf = (call: ConnectionCall | undefined): number => call?.delivery?.attempts.length ?? 0;
  const isRetried = (call: ConnectionCall): boolean => attemptsOf(retried.get(call.id)) > attemptsOf(call);
  const current = book.calls.some(isRetried) ? { ...book, calls: book.calls.map((call) => (isRetried(call) ? (retried.get(call.id) ?? call) : call)) } : book;
  const ids = new Set(book.connections.map(({ id }) => id));
  // Las que el libro ya recortó por antiguas no vuelven a entrar.
  const oldest = (id: string): string => book.calls.filter(({ connectionId }) => connectionId === id).at(CALL_LIMIT - 1)?.at ?? '';
  const fresh = calls.filter((call) => isCall(call) && ids.has(call.connectionId) && !known.has(call.id) && call.at > oldest(call.connectionId));
  return fresh.length === 0 ? current : [...fresh].sort((a, b) => a.at.localeCompare(b.at)).reduce(withCall, current);
}

/** Un cambio que no llegó por webhook y que el tenant puede reenviar. Los del borde de demostración los reintenta él. */
export const isUndelivered = (call: ConnectionCall): boolean => call.delivery !== undefined && !call.ok && call.real !== true;

/** Reenvía esos cambios: un intento más en cada uno, con el mismo `webhook-id`. */
export function withResent(book: ConnectionBook, ids: readonly string[], at: string, status: number): ConnectionBook {
  return {
    ...book,
    calls: book.calls.map((call) => {
      if (call.delivery === undefined || !ids.includes(call.id) || !isUndelivered(call)) return call;
      const delivery = { ...call.delivery, attempts: [...call.delivery.attempts, { at, status }] };
      return { ...call, at, ok: status >= 200 && status < 300, delivery };
    }),
  };
}

export function withoutConnection(book: ConnectionBook, id: string): ConnectionBook {
  return { connections: book.connections.filter((item) => item.id !== id), calls: book.calls.filter((item) => item.connectionId !== id) };
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is string => typeof value === 'string';
const isFlag = (value: unknown): value is boolean => typeof value === 'boolean';
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isOneOf = (value: unknown, options: readonly string[]): boolean => isText(value) && options.includes(value);
const isOrganization = (value: unknown): boolean => isRecord(value) && isText(value.id) && isText(value.name);

function isDataset(value: unknown): value is EntityDataset {
  if (!isRecord(value)) return false;
  const { entity, fields } = value;
  if (!isEntity(entity)) return false;
  const known = entityFields(entity);
  return isFlag(value.allFields) && Array.isArray(fields) && fields.every((field) => isOneOf(field, known));
}

/** Al menos una entidad y ninguna repetida. */
function areDatasets(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(isDataset) && new Set(value.map(({ entity }) => entity)).size === value.length;
}

function isBrokerTarget(value: unknown): value is BrokerTarget {
  if (!isRecord(value) || !isRecord(value.destinations)) return false;
  return [
    isText(value.servers),
    isText(value.user),
    isOneOf(value.mechanism, MECHANISMS),
    isText(value.virtualHost),
    isFlag(value.separate),
    isText(value.destination),
    Object.entries(value.destinations).every(([entity, name]) => isEntity(entity) && isText(name)),
  ].every(Boolean);
}

/** Hasta D-067 el socio de negocio se entregaba como `organization`. */
const renamed = (entity: unknown): unknown => (entity === 'organization' ? 'businessPartner' : entity);

/** La misma conexión con el nombre de ahora; sus tablas tienen otro nombre, así que hay que volver a crearlas. */
function withBusinessPartner(value: Record<string, unknown>): Record<string, unknown> {
  const { broker, tables } = value;
  const datasets: readonly unknown[] = Array.isArray(value.datasets) ? value.datasets : [];
  if (!datasets.some((dataset) => isRecord(dataset) && dataset.entity === 'organization')) return value;
  const destinations = isRecord(broker) && isRecord(broker.destinations) ? broker.destinations : null;
  return {
    ...value,
    datasets: datasets.map((dataset) => (isRecord(dataset) ? { ...dataset, entity: renamed(dataset.entity) } : dataset)),
    ...(isRecord(broker) && destinations !== null ? { broker: { ...broker, destinations: Object.fromEntries<unknown>(Object.entries(destinations).map(([entity, name]) => [String(renamed(entity)), name] as const)) } } : {}),
    ...(isRecord(tables) ? { tables: { ...tables, createdAt: null } } : {}),
  };
}

/** Hasta el 2026-12-22 las conexiones no llevaban bróker ni tablas, y hasta el 23, ni entregas ni clave anterior. Las que leían de Kafka quedan sin destino, así que se descartan. */
function withDefaults(saved: unknown): unknown {
  if (!isRecord(saved)) return saved;
  const value = withBusinessPartner(saved);
  const broker = value.broker === undefined && value.delivery !== 'kafka' ? { broker: EMPTY_BROKER } : {};
  return { ...value, ...broker, tables: isProjectionTables(value.tables) ? value.tables : null, previousKey: isPreviousKey(value.previousKey) ? value.previousKey : null, ...savedHealth(value) };
}

function isDraft(value: Record<string, unknown>): boolean {
  const { organizations } = value;
  return [
    isText(value.name),
    isText(value.url),
    isOneOf(value.consumption, ['projection', 'api']),
    isOneOf(value.delivery, DELIVERIES),
    areDatasets(value.datasets),
    isBrokerTarget(value.broker),
    isFlag(value.onlySome),
    Array.isArray(organizations) && organizations.every(isOrganization),
  ].every(Boolean);
}

function isConnection(value: unknown): value is DataConnection {
  if (!isRecord(value) || !isDraft(value)) return false;
  return isText(value.id) && isText(value.createdAt) && isText(value.secretHint) && isFlag(value.paused) && isOneOf(value.test, ['untested', 'passed', 'failed']);
}

function isCall(value: unknown): value is ConnectionCall {
  if (!isRecord(value)) return false;
  return [isText(value.id), isText(value.connectionId), isText(value.at), isOneOf(value.kind, ['test', 'use']), value.real === undefined || isFlag(value.real), isFlag(value.ok), value.code === undefined || isText(value.code), value.delivery === undefined || isDelivery(value.delivery), isCount(value.records), isCount(value.milliseconds)].every(Boolean);
}

/** Lo guardado en el navegador puede ser viejo o ajeno: lo que no cumple la forma se descarta. */
export function parseBook(value: unknown): ConnectionBook {
  if (!isRecord(value)) return EMPTY_BOOK;
  const { connections, calls } = value;
  return {
    connections: Array.isArray(connections) ? connections.map(withDefaults).filter(isConnection) : [],
    calls: Array.isArray(calls) ? calls.filter(isCall) : [],
  };
}
