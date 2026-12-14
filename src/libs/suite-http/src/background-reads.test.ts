import { describe, expect, it } from 'vitest';
import { backgroundOnRefetch, isBackgroundSignal, isRefetch, markBackgroundSignal, markRefetchesAsBackground } from './background-reads.ts';
import { createGatewayFetch, type GatewayProtocol } from './gateway-fetch.ts';

/** El contexto de una consulta como lo arma React Query: el cliente, la clave y la señal (un getter que anota quién la lee). */
function context(state: { dataUpdateCount: number; errorUpdateCount: number } | undefined, onSignalRead: () => void = () => undefined) {
  const controller = new AbortController();
  const ctx = { client: { getQueryState: () => state }, queryKey: ['x'] as readonly unknown[] };
  Object.defineProperty(ctx, 'signal', {
    enumerable: true,
    get: () => {
      onSignalRead();
      return controller.signal;
    },
  });
  return { ctx: ctx as typeof ctx & { readonly signal: AbortSignal }, signal: controller.signal };
}

const PROTOCOL: GatewayProtocol = {
  csrfCookie: 'gw-csrf',
  csrfHeader: 'X-CSRF-Token',
  correlationHeader: 'X-Correlation-Id',
  traceparentHeader: 'traceparent',
  backgroundHeader: 'X-Suite-Background',
  readCookie: () => 'tok',
  onUnauthenticated: () => undefined,
};

function recordingFetch() {
  const headers: Array<Record<string, string>> = [];
  const fetchFn: typeof fetch = (_input, init) => {
    headers.push({ ...(init?.headers as Record<string, string>) });
    return Promise.resolve(Response.json({ ok: true }));
  };
  return { http: createGatewayFetch({ baseUrl: '/api/x', protocol: PROTOCOL, correlationPrefix: 'x', fetchFn }), headers };
}

describe('refrescos automáticos (SU-30, RS-21; F-37)', () => {
  it('isRefetch: la carga inicial no es refresco; con datos o con un error previo, sí', () => {
    expect(isRefetch(context(undefined).ctx)).toBe(false);
    expect(isRefetch(context({ dataUpdateCount: 0, errorUpdateCount: 0 }).ctx)).toBe(false);
    expect(isRefetch(context({ dataUpdateCount: 1, errorUpdateCount: 0 }).ctx)).toBe(true);
    expect(isRefetch(context({ dataUpdateCount: 0, errorUpdateCount: 2 }).ctx)).toBe(true);
  });

  it('backgroundOnRefetch marca la señal solo en un refresco y solo si la función la lee', () => {
    const queryFn = backgroundOnRefetch((c: { readonly signal: AbortSignal; readonly queryKey: readonly unknown[] }) => c.signal);
    expect(isBackgroundSignal(queryFn(context(undefined).ctx))).toBe(false);
    expect(isBackgroundSignal(queryFn(context({ dataUpdateCount: 1, errorUpdateCount: 0 }).ctx))).toBe(true);

    // Una función que no lee la señal no la consume: React Query sigue cancelando igual que antes.
    let read = false;
    const ignoring = backgroundOnRefetch(() => 'sin red');
    ignoring(context({ dataUpdateCount: 1, errorUpdateCount: 0 }, () => (read = true)).ctx);
    expect(read).toBe(false);
  });

  it('backgroundOnRefetch es idempotente: envolver dos veces devuelve la misma función', () => {
    const once = backgroundOnRefetch(() => 1);
    expect(backgroundOnRefetch(once)).toBe(once);
  });

  it('el transporte pone X-Suite-Background en un GET con señal de refresco, nunca en una escritura', async () => {
    const { http, headers } = recordingFetch();
    const fresh = new AbortController().signal;
    const refresh = new AbortController().signal;
    markBackgroundSignal(refresh);
    await http.send('GET', '/a', { signal: fresh });
    await http.send('GET', '/b', { signal: refresh });
    await http.send('POST', '/c', { signal: refresh, body: '{}' });
    expect(headers.map((h) => h['X-Suite-Background'])).toEqual([undefined, '1', undefined]);
  });

  it('markRefetchesAsBackground envuelve la función de cada consulta al aplicar las opciones por defecto, sin tocar skipToken', () => {
    const skip = Symbol('skipToken');
    const fn = () => 1;
    const client = markRefetchesAsBackground({ defaultQueryOptions: (options: never) => ({ ...(options as object) }) });
    const withFn = client.defaultQueryOptions({ queryFn: fn } as never) as { queryFn: unknown };
    const withSkip = client.defaultQueryOptions({ queryFn: skip } as never) as { queryFn: unknown };
    expect(withFn.queryFn).not.toBe(fn);
    expect(typeof withFn.queryFn).toBe('function');
    expect(withSkip.queryFn).toBe(skip);
  });
});
