import { describe, expect, it } from 'vitest';
import { EMPTY_BROKER, type BrokerTarget } from './broker-target.ts';
import { CATALOG, ENTITIES, entityFields, entityTopic } from './connection-catalog.ts';
import { EMPTY_DATABASE } from './database-target.ts';
import { successResult } from './api-result.ts';
import {
  CALL_LIMIT,
  EMPTY_BOOK,
  EMPTY_DRAFT,
  datasetFields,
  draftProblems,
  isLoopbackUrl,
  isReceiverUrl,
  isUndelivered,
  needsPassword,
  normalizedDraft,
  parseBook,
  projectRecord,
  requestText,
  sampleResponses,
  statusOf,
  summarize,
  withCall,
  withRealCalls,
  withEntity,
  withResent,
  withWay,
  wayOf,
  type ConnectionCall,
  type ConnectionDraft,
  type DataConnection,
  type EntityDataset,
  type EntitySample,
} from './data-connection.ts';

const PARTNERS: EntityDataset = { entity: 'businessPartner', allFields: false, fields: ['status', 'code'] };
const SITES: EntityDataset = { entity: 'site', allFields: true, fields: [] };
const VALID: ConnectionDraft = { ...EMPTY_DRAFT, name: 'ERP', datasets: [SITES], url: 'https://erp.example.com/mdm' };
const BOTH: ConnectionDraft = { ...VALID, datasets: [PARTNERS, SITES] };
const BROKER: BrokerTarget = { ...EMPTY_BROKER, servers: 'broker.example.com:9093', user: 'mdm', destination: 'erp.mdm' };
const TARGET = { id: 'c', tenantCode: 'ORG' };
const NEVER_DELIVERED = { previousKey: null, autoPaused: false, failingSince: null };
const SAMPLES: readonly EntitySample[] = [
  { entity: 'businessPartner', records: [{ id: '1' }, { id: '2' }] },
  { entity: 'site', records: [{ id: '9' }] },
];
const call = (id: string, changes: Partial<ConnectionCall> = {}): ConnectionCall => ({ id, connectionId: 'c', at: `T${id}`, kind: 'test', ok: true, records: 1, milliseconds: 10, ...changes });

describe('conexiones de datos (prototipo de PADR-SSM-006 y 008)', () => {
  it('el receptor es una dirección pública por HTTPS, sin credenciales, IP ni red interna', () => {
    expect(isReceiverUrl('https://erp.example.com/mdm')).toBe(true);
    for (const url of ['', 'erp.example.com', 'http://erp.example.com', 'https://localhost/x', 'https://10.0.0.1/x', 'https://[::1]/x', 'https://erp.internal', 'https://intranet/x', 'https://a:b@erp.example.com']) {
      expect(isReceiverUrl(url), url).toBe(false);
    }
  });

  it('dice qué falta; la dirección solo se pide con webhook', () => {
    expect(draftProblems(VALID)).toEqual([]);
    expect(draftProblems({ ...VALID, name: ' ', datasets: [], url: '' })).toEqual(['name', 'entities', 'url']);
    expect(draftProblems({ ...VALID, onlySome: true })).toEqual(['organizations']);
    expect(draftProblems({ ...VALID, datasets: [SITES, { ...PARTNERS, fields: [] }] })).toEqual(['fields']);
    expect(draftProblems({ ...VALID, delivery: 'feed', url: '' })).toEqual([]);
    expect(draftProblems({ ...VALID, consumption: 'api', url: '' })).toEqual([]);
  });

  it('cada entidad visible lleva todos sus campos o solo los elegidos, en el orden del contrato', () => {
    expect(datasetFields(SITES)).toEqual(entityFields('site'));
    expect(datasetFields(PARTNERS)).toEqual(['code', 'status']);
    const added = withEntity(VALID, 'businessPartner', true);
    expect(added.datasets).toEqual([SITES, { entity: 'businessPartner', allFields: true, fields: [] }]);
    expect(withEntity(added, 'site', false).datasets).toHaveLength(1);
  });

  it('el registro lleva solo los campos elegidos, más id y versión', () => {
    const source = { id: '1', version: 4, values: { code: 'A', legalName: 'Andes', secreto: 'x' } };
    expect(projectRecord(source, ['code', 'tradeName'])).toEqual({ id: '1', version: 4, code: 'A', tradeName: null });
  });

  it('quién creó o cambió algo no sale nunca, tampoco dentro de otro campo', () => {
    const values = { roles: [{ roleTypeCode: 'CLIENT', updatedBy: 'ana' }], location: { path: [{ closedBy: 'ana', code: '15' }] } };
    expect(projectRecord({ id: '1', version: 1, values }, ['roles', 'location'])).toEqual({ id: '1', version: 1, roles: [{ roleTypeCode: 'CLIENT' }], location: { path: [{ code: '15' }] } });
    for (const entity of ENTITIES) expect(entityFields(entity).filter((field) => field.endsWith('By')), entity).toEqual([]);
  });

  it('cada entidad del catálogo tiene su recurso, su topic y su modelo, sin repetirse', () => {
    for (const key of ['resource', 'model'] as const) expect(new Set(ENTITIES.map((entity) => CATALOG[entity][key])).size, key).toBe(ENTITIES.length);
    for (const entity of ENTITIES) expect(entityTopic(entity)).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it('el filtro de socios de negocio no cuenta si ninguna entidad es de un socio de negocio', () => {
    const catalogs: ConnectionDraft = { ...VALID, datasets: [{ entity: 'country', allFields: true, fields: [] }], onlySome: true };
    expect(draftProblems(catalogs)).toEqual([]);
    expect(normalizedDraft(catalogs)).toMatchObject({ onlySome: false, organizations: [] });
  });

  it('contra la API, cada entidad visible tiene su consulta y su respuesta', () => {
    const api: ConnectionDraft = { ...BOTH, consumption: 'api' };
    expect(requestText({ ...api, ...TARGET })).toMatch(/\/parties\?fields=code,status\n[^]*\/establishments\?fields=partyId,code,name,/);
    expect(sampleResponses(api, SAMPLES, 'T')).toEqual([
      { entity: 'businessPartner', body: successResult([{ id: '1' }, { id: '2' }]) },
      { entity: 'site', body: successResult([{ id: '9' }]) },
    ]);
  });

  it('contra el bus, webhook y bróker traen un cambio por mensaje; la consulta, todos en una página', () => {
    const first = [
      { entity: 'businessPartner', body: { type: 'mdm.business-partner.state', timestamp: 'T', data: { id: '1' } } },
      { entity: 'site', body: { type: 'mdm.site.state', timestamp: 'T', data: { id: '9' } } },
    ];
    expect(requestText({ ...BOTH, ...TARGET })).toContain('POST https://erp.example.com/mdm');
    expect(sampleResponses(BOTH, SAMPLES, 'T')).toEqual(first);
    expect(sampleResponses({ ...BOTH, delivery: 'kafka', broker: BROKER }, SAMPLES, 'T')).toEqual(first);
    expect(requestText({ ...BOTH, ...TARGET, delivery: 'feed' })).toContain('/changes?cursor=');
    expect(sampleResponses({ ...BOTH, delivery: 'feed' }, SAMPLES, 'T')).toMatchObject([{ entity: null, body: { isSuccess: true, code: 'ok', items: [{ data: { id: '1' } }, { data: { id: '2' } }, { data: { id: '9' } }] } }]);
  });

  it('en el bróker del tenant, cada cambio va al destino que indicó', () => {
    const kafka: ConnectionDraft = { ...BOTH, delivery: 'kafka', url: '', broker: BROKER };
    expect(draftProblems(kafka)).toEqual([]);
    expect(draftProblems(kafka, { passwordMissing: true })).toEqual(['password']);
    expect(draftProblems({ ...kafka, broker: EMPTY_BROKER })).toEqual(['servers', 'user', 'destination']);
    expect(draftProblems({ ...kafka, broker: { ...BROKER, separate: true, destinations: { businessPartner: 'a' } } })).toEqual(['destination']);
    expect(draftProblems({ ...kafka, delivery: 'rabbitmq', broker: { ...BROKER, virtualHost: '' } })).toEqual(['virtualHost']);
    const text = requestText({ ...kafka, ...TARGET });
    expect(text).toContain('mdm.business-partner.state → erp.mdm\nmdm.site.state → erp.mdm');
    expect(text).toContain('SASL_SSL');
    expect(requestText({ ...kafka, ...TARGET, delivery: 'rabbitmq' })).toContain('amqps://broker.example.com:9093');
  });

  it('la contraseña del bróker se pide al crear y al cambiar de servidor o de usuario, no al cambiar el dataset', () => {
    const kafka: ConnectionDraft = { ...BOTH, delivery: 'kafka', broker: BROKER };
    expect(needsPassword(null, kafka)).toBe(true);
    expect(needsPassword(null, BOTH)).toBe(false);
    expect(needsPassword(kafka, { ...kafka, datasets: [SITES], broker: { ...BROKER, destination: 'otro' } })).toBe(false);
    expect(needsPassword(kafka, { ...kafka, broker: { ...BROKER, servers: 'otro.example.com:9093' } })).toBe(true);
    expect(needsPassword(kafka, { ...kafka, broker: { ...BROKER, user: 'otro' } })).toBe(true);
    expect(needsPassword(kafka, { ...kafka, delivery: 'rabbitmq' })).toBe(true);
    expect(needsPassword(BOTH, kafka)).toBe(true);
  });

  it('al guardar quita lo que ya no aplica y ordena las entidades', () => {
    const draft: ConnectionDraft = { ...BOTH, consumption: 'api', datasets: [SITES, { ...PARTNERS, allFields: true }], organizations: [{ id: '1', name: 'A' }] };
    expect(normalizedDraft(draft)).toMatchObject({ datasets: [{ entity: 'businessPartner', fields: [] }, { entity: 'site' }], organizations: [], url: '' });
  });

  it('solo una prueba correcta y sin pausa la deja lista', () => {
    expect(statusOf({ paused: false, test: 'passed' })).toBe('passed');
    expect(statusOf({ paused: true, test: 'passed' })).toBe('paused');
  });

  it('resume las respuestas y guarda solo las últimas de cada conexión', () => {
    expect(summarize([])).toEqual({ total: 0, failed: 0, averageMilliseconds: null, lastOkAt: null });
    expect(summarize([call('2', { ok: false, milliseconds: 30 }), call('1')])).toEqual({ total: 2, failed: 1, averageMilliseconds: 20, lastOkAt: 'T1' });
    let book = withCall(EMPTY_BOOK, call('otra', { connectionId: 'd' }));
    for (let i = 0; i < CALL_LIMIT + 3; i += 1) book = withCall(book, call(String(i)));
    expect(book.calls.filter((item) => item.connectionId === 'c')).toHaveLength(CALL_LIMIT);
    expect(book.calls.filter((item) => item.connectionId === 'd')).toHaveLength(1);
  });

  it('añade una sola vez las consultas reales de sus conexiones, sin recuperar las ya recortadas', () => {
    const connection = { ...EMPTY_DRAFT, id: 'c' } as DataConnection;
    const real = (id: string, at: string, connectionId = 'c') => call(id, { at, connectionId, kind: 'use', real: true });
    const book = { connections: [connection], calls: [] };
    const once = withRealCalls(book, [real('2', 'T2'), real('1', 'T1'), real('3', 'T3', 'ajena')]);
    expect(once.calls.map(({ id }) => id)).toEqual(['2', '1']);
    expect(withRealCalls(once, [real('2', 'T2'), real('1', 'T1')])).toBe(once);
    const many = Array.from({ length: CALL_LIMIT + 5 }, (_, index) => real(`m${String(index)}`, `T${String(index + 10)}`));
    const full = withRealCalls(book, many);
    expect(full.calls).toHaveLength(CALL_LIMIT);
    expect(withRealCalls(full, many)).toBe(full);
  });

  it('un webhook real que se reintenta es la misma entrega con un intento más, y no se ofrece reenviarlo', () => {
    const connection = { ...EMPTY_DRAFT, id: 'c' } as DataConnection;
    const attempt = (statuses: ReadonlyArray<number | null>) =>
      call('msg', { connectionId: 'c', kind: 'use', real: true, ok: statuses.at(-1) === 204, delivery: { event: 'mdm.customer.state', attempts: statuses.map((status) => ({ at: '2026-12-24T00:00:00.000Z', status })) } });
    const failed = withRealCalls({ connections: [connection], calls: [] }, [attempt([null])]);
    expect(failed.calls.some(isUndelivered)).toBe(false);
    const recovered = withRealCalls(failed, [attempt([null, 204])]);
    expect(recovered.calls).toEqual([attempt([null, 204])]);
    expect(withRealCalls(recovered, [attempt([null, 204])])).toBe(recovered);
  });

  it('solo admite destinos de esta máquina con el borde de demostración', () => {
    const webhook = { ...EMPTY_DRAFT, name: 'ERP', url: 'http://127.0.0.1:4350/webhook' };
    expect(draftProblems(webhook)).toContain('url');
    expect(draftProblems(webhook, { local: true })).not.toContain('url');
    for (const url of ['http://127.0.0.1.example.com/x', 'http://erp.example.com', 'http://a:b@localhost/x', 'ftp://localhost/x']) expect(isLoopbackUrl(url), url).toBe(false);
  });

  it('se elige entre webhook, bus y API; al pasar al bus desde el webhook, la consulta de cambios', () => {
    expect(wayOf(EMPTY_DRAFT)).toBe('webhook');
    const bus = withWay(EMPTY_DRAFT, 'bus');
    expect([wayOf(bus), bus.delivery]).toEqual(['bus', 'feed']);
    expect(withWay({ ...bus, delivery: 'kafka' }, 'bus').delivery).toBe('kafka');
    const api = withWay(EMPTY_DRAFT, 'api');
    expect([wayOf(api), wayOf(withWay(api, 'bus')), wayOf(withWay(api, 'webhook'))]).toEqual(['api', 'bus', 'webhook']);
  });

  it('mientras vale la clave anterior, cada cambio lleva las dos firmas', () => {
    const now = Date.parse('2026-12-23T12:00:00.000Z');
    const previousKey = { hint: 'abcd', validUntil: '2026-12-24T12:00:00.000Z' };
    expect(requestText({ ...VALID, ...TARGET, previousKey }, now)).toContain('webhook-signature: v1,… v1,…');
    expect(requestText({ ...VALID, ...TARGET, previousKey }, now + 86_400_000)).toMatch(/webhook-signature: v1,…$/);
  });

  it('reenviar añade un intento a los cambios que no llegaron, con el mismo identificador, y no toca lo demás', () => {
    const failed = call('msg_1', { kind: 'use', ok: false, delivery: { event: 'mdm.site.state', attempts: [{ at: 'T1', status: 503 }] } });
    const book = { connections: [], calls: [failed, { ...failed, id: 'msg_2' }, call('3', { ok: false })] };
    expect(book.calls.map(isUndelivered)).toEqual([true, true, false]);
    const [resent, ...others] = withResent(book, ['msg_1', '3'], 'T9', 204).calls;
    expect(resent).toEqual({ ...failed, at: 'T9', ok: true, delivery: { event: 'mdm.site.state', attempts: [{ at: 'T1', status: 503 }, { at: 'T9', status: 204 }] } });
    expect(others).toEqual(book.calls.slice(1));
  });

  it('descarta lo guardado que no cumple la forma', () => {
    const good = { ...VALID, id: 'c', createdAt: 'T', secretHint: 'abcd', paused: false, test: 'passed', tables: null, previousKey: null, autoPaused: false, failingSince: null };
    expect(parseBook('x')).toEqual(EMPTY_BOOK);
    expect(parseBook({ connections: [good, { ...good, datasets: [] }, { ...good, datasets: [SITES, SITES] }, { ...good, datasets: [{ ...SITES, entity: 'otra' }] }, { ...good, datasets: [{ ...SITES, fields: ['secreto'] }] }, null], calls: [call('1'), {}] })).toEqual({ connections: [good], calls: [call('1')] });
  });

  it('conserva las conexiones de antes del bróker y de las tablas, salvo las que leían de Kafka, que no tienen destino', () => {
    const { broker, ...before } = { ...VALID, id: 'c', createdAt: 'T', secretHint: 'abcd', paused: false, test: 'passed' };
    expect(parseBook({ connections: [before, { ...before, delivery: 'kafka' }] }).connections).toEqual([{ ...before, ...NEVER_DELIVERED, broker, tables: null }]);
    // El socio de negocio se llamaba organización: conserva sus campos y su destino, pero sus tablas hay que volver a crearlas.
    const old = { ...before, datasets: [{ ...PARTNERS, entity: 'organization' }, SITES], broker: { ...BROKER, separate: true, destinations: { organization: 'a', site: 'b' } }, tables: { target: EMPTY_DATABASE, createdAt: 'T' } };
    expect(parseBook({ connections: [old] }).connections).toEqual([{ ...old, ...NEVER_DELIVERED, datasets: [PARTNERS, SITES], broker: { ...old.broker, destinations: { businessPartner: 'a', site: 'b' } }, tables: { target: EMPTY_DATABASE, createdAt: null } }]);
    // Unas tablas que no cumplen la forma se olvidan; la conexión sigue.
    expect(parseBook({ connections: [{ ...before, broker, tables: { target: 'x' } }] }).connections[0]?.tables).toBeNull();
    expect(parseBook({ connections: [{ ...before, broker: { ...BROKER, mechanism: 'NINGUNO' } }] }).connections).toEqual([]);
  });
});
