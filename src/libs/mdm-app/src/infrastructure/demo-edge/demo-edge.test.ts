import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { MdmMockTenantStores, MockMdmGateway } from '@mdm/mock';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDataset } from '../../application/connection-samples.ts';
import { EMPTY_DRAFT, type DataConnection } from '../../domain/data-connection.ts';
import { HEALTHY } from '../../domain/webhook-delivery.ts';
import { createDemoEdge, type EdgeState } from './demo-edge.ts';
import type { BrokerMessage } from './demo-delivery.ts';

const EDGE = 'http://127.0.0.1:4340';
const MDM = 'http://suite.localhost:4210';
const SECRET = 'demo_clave-de-prueba'; // gitleaks:allow

const connection = (changes: Partial<DataConnection> = {}): DataConnection => ({
  ...EMPTY_DRAFT,
  ...HEALTHY,
  id: 'con_1',
  name: 'TMS',
  consumption: 'api',
  datasets: [
    { entity: 'customer', allFields: false, fields: ['code', 'legalName', 'status'] },
    { entity: 'site', allFields: true, fields: [] },
  ],
  createdAt: '2026-12-24T00:00:00.000Z',
  test: 'passed',
  secretHint: 'ueba',
  previousKey: null,
  tables: null,
  ...changes,
});

const hashOf = async (text: string) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).toString('hex');

const stops: Array<() => void> = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
});

/** Los datos que muestra MDM a ese tenant. */
const gateway = new MockMdmGateway({ store: new MdmMockTenantStores().for('ACME') });
const recordsOf = async (connections: readonly DataConnection[]) =>
  Object.fromEntries(await Promise.all(connections.map(async (item) => [item.id, await readDataset(gateway, item, { countryCode: 'PE', size: Number.POSITIVE_INFINITY })] as const)));

async function start(options: { state?: EdgeState; now?: () => number; sendToKafka?: (servers: string, messages: readonly BrokerMessage[]) => Promise<void> } = {}) {
  const onChange = vi.fn<(state: EdgeState) => void>();
  const { handle: edge, stop } = await createDemoEdge({ origins: [MDM], onChange, ...options });
  stops.push(stop);
  const publish = async (connections: readonly DataConnection[], { tenantCode = 'ACME', origin = MDM, secret = SECRET }: { tenantCode?: string; origin?: string; secret?: string | null } = {}) =>
    edge(
      new Request(`${EDGE}/demo/connections`, {
        method: 'PUT',
        headers: { origin },
        body: JSON.stringify({ tenantCode, connections, key: secret === null ? null : { id: connections[0]?.id, ...(secret.startsWith('whsec_') ? { secret } : { hash: await hashOf(secret) }) }, records: await recordsOf(connections) }),
      }),
    );
  const askToken = (secret = SECRET, id = 'con_1') =>
    edge(new Request(`${EDGE}/oauth/token`, { method: 'POST', headers: { authorization: `Basic ${btoa(`${id}:${secret}`)}` }, body: new URLSearchParams({ grant_type: 'client_credentials' }) }));
  const tokenOf = async (secret?: string, id?: string) => ((await (await askToken(secret, id)).json()) as { access_token: string }).access_token;
  const get = async (path: string, token: string) => {
    const response = await edge(new Request(`${EDGE}/mdm/v1/${path}`, { headers: { authorization: `Bearer ${token}` } }));
    return { status: response.status, body: (await response.json()) as { isSuccess: boolean; code: string; items: Array<Record<string, unknown>>; data: Record<string, unknown>; nextCursor: string | null; hasMore: boolean } };
  };
  return { edge, onChange, publish, askToken, tokenOf, get };
}

describe('Borde de demostración de MDM', () => {
  it('da un token con la clave de la conexión y entrega solo sus campos visibles, por páginas', async () => {
    const { publish, tokenOf, get } = await start();
    await publish([connection()]);
    const token = await tokenOf();
    const first = await get('parties?roleTypeCode=CUSTOMER&limit=20', token);
    expect(first.status).toBe(200);
    expect(first.body.items).toHaveLength(20);
    expect(Object.keys(first.body.items[0] ?? {})).toEqual(['id', 'version', 'code', 'legalName', 'status']);
    expect(first.body.hasMore).toBe(true);
    const second = await get(`parties?roleTypeCode=CUSTOMER&limit=20&cursor=${first.body.nextCursor ?? ''}`, token);
    expect(second.body).toMatchObject({ isSuccess: true, nextCursor: null, hasMore: false });
    const codes = [...first.body.items, ...second.body.items].map(({ code }) => code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('entrega un registro por su identificador y 404 si no existe', async () => {
    const { publish, tokenOf, get } = await start();
    await publish([connection()]);
    const token = await tokenOf();
    const { body } = await get('parties?roleTypeCode=CUSTOMER&limit=1&fields=code', token);
    const id = String(body.items[0]?.id);
    expect((await get(`parties/${id}?roleTypeCode=CUSTOMER`, token)).body.data).toMatchObject({ id, code: body.items[0]?.code, status: 'Active' });
    expect(await get('parties/no-existe?roleTypeCode=CUSTOMER', token)).toMatchObject({ status: 404, body: { isSuccess: false, code: 'common.not_found' } });
  });

  it('niega la entidad y el campo que la conexión no entrega, y un límite fuera de rango', async () => {
    const { publish, tokenOf, get } = await start();
    await publish([connection()]);
    const token = await tokenOf();
    expect((await get('parties?roleTypeCode=CARRIER', token)).status).toBe(403);
    expect((await get('parties', token)).status).toBe(403);
    expect((await get('parties?roleTypeCode=CUSTOMER&fields=code,identifiers', token)).status).toBe(403);
    expect((await get('establishments?limit=0', token)).body.code).toBe('validation.limit_out_of_range');
  });

  it('no da token con otra clave ni a una conexión pausada, y corta el que ya se dio', async () => {
    const { publish, askToken, tokenOf, get } = await start();
    await publish([connection()]);
    expect((await askToken('otra')).status).toBe(401);
    const token = await tokenOf();
    await publish([connection({ paused: true })], { secret: null });
    expect((await askToken()).status).toBe(400);
    expect((await get('establishments', token)).status).toBe(403);
    await publish([], { secret: null });
    expect((await get('establishments', token)).status).toBe(401);
  });

  it('pide que la prueba haya salido bien', async () => {
    const { publish, tokenOf, get } = await start();
    await publish([connection({ test: 'untested' })]);
    expect(await get('establishments', await tokenOf())).toMatchObject({ status: 403, body: { code: 'auth.forbidden' } });
  });

  it('rechaza un token ajeno, alterado o caducado', async () => {
    let time = Date.parse('2026-12-24T12:00:00Z');
    const { publish, tokenOf, get } = await start({ now: () => time });
    await publish([connection()]);
    const token = await tokenOf();
    const [header = '', payload = '', signature = ''] = token.split('.');
    const forged = Buffer.from(Buffer.from(payload, 'base64url').toString().replace('ACME', 'OTRO')).toString('base64url');
    expect((await get('establishments', `${header}.${forged}.${signature}`)).status).toBe(401);
    expect((await get('establishments', 'nada')).status).toBe(401);
    expect((await get('establishments', token)).status).toBe(200);
    time += 15 * 60 * 1000;
    expect((await get('establishments', token)).status).toBe(401);
  });

  it('registra cada consulta para su tenant, sin los datos', async () => {
    const { edge, publish, tokenOf, get } = await start();
    await publish([connection()]);
    const token = await tokenOf();
    await get('establishments?limit=5', token);
    await get('parties', token);
    const callsOf = async (tenant: string) => ((await (await edge(new Request(`${EDGE}/demo/calls?tenant=${tenant}`, { headers: { origin: MDM } }))).json()) as { calls: object[] }).calls;
    expect(await callsOf('ACME')).toMatchObject([
      { connectionId: 'con_1', kind: 'use', real: true, ok: false, code: 'auth.forbidden', records: 0 },
      { connectionId: 'con_1', kind: 'use', real: true, ok: true, code: 'ok', records: 5 },
    ]);
    expect(await callsOf('ALICORP')).toEqual([]);
  });

  it('solo deja publicar a las páginas de MDM, guarda la huella y nunca la clave', async () => {
    const { publish, onChange, askToken } = await start();
    expect((await publish([connection()], { origin: 'http://otro.example' })).status).toBe(403);
    expect(onChange).not.toHaveBeenCalled();
    const response = await publish([connection({ id: 'con_2' })], { secret: null });
    expect(await response.json()).toEqual({ withoutKey: ['con_2'] });
    expect((await askToken(SECRET, 'con_2')).status).toBe(401);
    await publish([connection()]);
    expect(JSON.stringify(onChange.mock.lastCall)).not.toContain(SECRET);
    expect((await askToken()).status).toBe(200);
  });

  it('con la consulta de cambios entrega todo el dataset una vez y después solo lo nuevo', async () => {
    const { publish, tokenOf, get } = await start();
    const feed = connection({ consumption: 'projection', delivery: 'feed', datasets: [{ entity: 'customer', allFields: false, fields: ['code', 'status'] }] });
    await publish([feed]);
    const token = await tokenOf();
    const first = await get('changes?limit=200', token);
    expect(first.body.items[0]).toMatchObject({ type: 'mdm.customer.state', data: { code: 'ACME', status: 'Active' } });
    const seen = first.body.nextCursor ?? '';
    expect((await get(`changes?cursor=${seen}`, token)).body).toMatchObject({ items: [], nextCursor: null, hasMore: false });
    await publish([{ ...feed, datasets: [{ entity: 'customer', allFields: false, fields: ['code'] }] }], { secret: null });
    expect((await get(`changes?limit=200&cursor=${seen}`, token)).body.items).toHaveLength(first.body.items.length);
    // Cada forma de conexión tiene su recurso: con esta no se consultan listas.
    expect((await get('parties?roleTypeCode=CUSTOMER', token)).status).toBe(403);
  });

  it('por webhook firma cada cambio con la clave, en orden, y reintenta el que falla sin adelantar a los demás', async () => {
    const received: Array<{ id: string; type: string }> = [];
    let down = true;
    const key = `whsec_${btoa('una clave de prueba')}`;
    const receiver = createServer((request, response) => {
      void (async () => {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = Buffer.concat(chunks).toString();
        const header = (name: string) => String(request.headers[name]);
        const expected = createHmac('sha256', Buffer.from(key.slice(6), 'base64')).update(`${header('webhook-id')}.${header('webhook-timestamp')}.${body}`).digest('base64');
        expect(header('webhook-signature')).toBe(`v1,${expected}`);
        if (!down) received.push({ id: header('webhook-id'), type: (JSON.parse(body) as { type: string }).type });
        response.writeHead(down ? 503 : 204).end();
      })();
    });
    await new Promise<void>((resolve) => {
      receiver.listen(0, '127.0.0.1', resolve);
    });
    stops.push(() => receiver.close());
    const webhook = connection({ consumption: 'projection', delivery: 'webhook', url: `http://127.0.0.1:${String((receiver.address() as AddressInfo).port)}/webhook` });
    const { edge, publish } = await start();
    const callsOf = async () => ((await (await edge(new Request(`${EDGE}/demo/calls?tenant=ACME`, { headers: { origin: MDM } }))).json()) as { calls: Array<{ id: string; ok: boolean; delivery: { attempts: Array<{ status: number }> } }> }).calls;
    await publish([webhook], { secret: key });
    await vi.waitFor(async () => expect(await callsOf()).toMatchObject([{ ok: false, delivery: { attempts: [{ status: 503 }] } }]));
    down = false;
    await publish([webhook], { secret: null });
    await vi.waitFor(() => expect(received.length).toBeGreaterThan(100));
    await vi.waitFor(async () => expect((await callsOf()).at(-1)?.delivery.attempts.map(({ status }) => status)).toEqual([503, 204]));
    expect(new Set(received.map(({ id }) => id)).size).toBe(received.length);
  });

  it('al detenerse no sale la entrega que se estaba firmando (G-748)', async () => {
    const sent = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    const { publish } = await start();
    await publish([connection({ consumption: 'projection', delivery: 'webhook', url: 'http://127.0.0.1:9/webhook' })], { secret: `whsec_${btoa('x')}` });
    const before = sent.mock.calls.length;
    for (const stop of stops.splice(0)) stop();
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    expect(sent.mock.calls.length).toBe(before);
  });

  it('nunca entrega fuera de esta máquina', async () => {
    const outside = vi.spyOn(globalThis, 'fetch');
    const { edge, publish } = await start();
    await publish([connection({ consumption: 'projection', url: 'https://erp.example.com/mdm' })], { secret: `whsec_${btoa('x')}` });
    await vi.waitFor(async () => expect(await (await edge(new Request(`${EDGE}/demo/calls?tenant=ACME`, { headers: { origin: MDM } }))).json()).toMatchObject({ calls: [{ ok: false }] }));
    expect(outside).not.toHaveBeenCalled();
    outside.mockRestore();
  });

  it('en el Kafka del tenant deja cada cambio con la clave de su registro, en el topic elegido', async () => {
    const sendToKafka = vi.fn<(servers: string, messages: readonly BrokerMessage[]) => Promise<void>>().mockResolvedValue(undefined);
    const { publish } = await start({ sendToKafka });
    const broker = { ...EMPTY_DRAFT.broker, servers: '127.0.0.1:59192', user: 'mdm', destination: 'mdm.events' };
    await publish([connection({ consumption: 'projection', delivery: 'kafka', broker })], { secret: null });
    await vi.waitFor(() => expect(sendToKafka).toHaveBeenCalledOnce());
    const [servers, messages] = sendToKafka.mock.calls[0]!;
    expect(servers).toBe('127.0.0.1:59192');
    expect(messages[0]).toMatchObject({ topic: 'mdm.events', key: expect.stringMatching(/^customer:/) as string });
    expect(JSON.parse(messages[0]?.value ?? '')).toMatchObject({ type: 'mdm.customer.state', data: { version: expect.any(Number) as number } });
  });
});
