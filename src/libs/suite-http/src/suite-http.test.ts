import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  GatewayInterruption,
  REQUEST_TIMEOUT_MS,
  createGatewayFetch,
  isGatewaySessionDown,
  newTraceparent,
  onGatewaySessionRestored,
  type GatewayFetchConfig,
  type GatewayProtocol,
} from './gateway-fetch.ts';
import { READ_RETRIES, retryDelay, shouldRetryRead } from './read-retry.ts';

/** El protocolo del gateway como lo fija `@suite/contracts`, con la cookie y el aviso de 401 inyectados. */
function protocol(cookie: string | null, onUnauthenticated = vi.fn()): GatewayProtocol {
  return { csrfCookie: 'gw-csrf', csrfHeader: 'X-CSRF-Token', correlationHeader: 'X-Correlation-Id', traceparentHeader: 'traceparent', readCookie: () => cookie, onUnauthenticated };
}

function recording(reply: () => Response | Promise<Response>, extra: Partial<GatewayFetchConfig> = {}) {
  const calls: Array<{ readonly url: string; readonly init: RequestInit }> = [];
  const fetchFn: typeof fetch = (input, init) => {
    calls.push({ url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, init: init ?? {} });
    return Promise.resolve(reply());
  };
  const http = createGatewayFetch({ baseUrl: '/api/x/', protocol: protocol('tok'), correlationPrefix: 'x-http', fetchFn, ...extra });
  return { http, calls };
}

/** Un `fetch` que nunca responde y solo atiende a su señal, como el del navegador. */
function hanging(): typeof fetch {
  return (_input, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(init.signal?.reason instanceof Error ? init.signal.reason : new DOMException('Abortada', 'AbortError'));
      });
    });
}

describe('transporte común hacia el gateway (G-1371)', () => {
  it('correlación numerada, traceparent W3C y sesión en la cookie del mismo origen; antiforgery solo en métodos no seguros', async () => {
    const { http, calls } = recording(() => new Response('{"a":1}', { status: 200 }));
    const read = await http.send('GET', '/cosas', { headers: { Accept: 'application/json' } });
    await http.send('POST', '/cosas', { body: '{}', headers: { 'Content-Type': 'application/json' } });
    expect(read).toMatchObject({ status: 200, ok: true, body: { a: 1 }, correlation: 'x-http-0001', reference: 'x-http-0001' });
    const [get, post] = calls.map((call) => new Headers(call.init.headers));
    expect(calls[0]?.url).toBe('/api/x/cosas');
    expect(get?.get('X-Correlation-Id')).toBe('x-http-0001');
    expect(get?.get('traceparent')).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(get?.get('X-CSRF-Token')).toBeNull();
    expect(get?.get('Accept')).toBe('application/json');
    expect(post?.get('X-CSRF-Token')).toBe('tok');
    expect(post?.get('X-Correlation-Id')).toBe('x-http-0002');
    expect(calls.every((call) => call.init.credentials === 'same-origin')).toBe(true);
    expect(get?.get('Authorization')).toBeNull();
    expect(newTraceparent()).not.toBe(newTraceparent());
  });

  it('manda Accept-Language con el idioma del momento; sin él, deja el del navegador', async () => {
    let language = 'es';
    const chosen = recording(() => new Response('{}', { status: 200 }), { language: () => language });
    await chosen.http.send('GET', '/cosas');
    language = 'en';
    await chosen.http.send('GET', '/cosas');
    expect(chosen.calls.map((call) => new Headers(call.init.headers).get('Accept-Language'))).toEqual(['es', 'en']);

    const unset = recording(() => new Response('{}', { status: 200 }));
    await unset.http.send('GET', '/cosas');
    expect(new Headers(unset.calls[0]?.init.headers).get('Accept-Language')).toBeNull();
  });

  it('el sondeo automático lleva X-Suite-Background: 1; la carga inicial no, ni sin la cabecera en el protocolo (SU-30)', async () => {
    const withHeader = recording(() => new Response('{}', { status: 200 }), { protocol: { ...protocol(null), backgroundHeader: 'X-Suite-Background' } });
    await withHeader.http.send('GET', '/novedades');
    await withHeader.http.send('GET', '/novedades', { background: true });
    const [initial, poll] = withHeader.calls.map((call) => new Headers(call.init.headers));
    expect(initial?.get('X-Suite-Background')).toBeNull();
    expect(poll?.get('X-Suite-Background')).toBe('1');
    // Un anfitrión cuyo protocolo aún no trae la cabecera: el remote no la inventa.
    const older = recording(() => new Response('{}', { status: 200 }));
    await older.http.send('GET', '/novedades', { background: true });
    expect([...new Headers(older.calls[0]?.init.headers).keys()].some((name) => name.toLowerCase() === 'x-suite-background')).toBe(false);
  });

  it('la referencia para soporte es el X-Transaction-Id de la API; un 401 avisa al anfitrión y devuelve la respuesta', async () => {
    const onUnauthenticated = vi.fn();
    const { http } = recording(() => new Response('', { status: 401, headers: { 'X-Transaction-Id': 'tx-9' } }), { protocol: protocol(null, onUnauthenticated) });
    expect(await http.send('GET', '/cosas')).toMatchObject({ status: 401, ok: false, body: null, reference: 'tx-9' });
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  describe('sesión caída (un 401) y sesión restaurada', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('un 401 la deja caída; la próxima respuesta buena la levanta', async () => {
      const statuses = [401, 200];
      const { http } = recording(() => new Response('{}', { status: statuses.shift() ?? 200 }));
      await http.send('GET', '/cosas');
      expect(isGatewaySessionDown()).toBe(true);
      await http.send('GET', '/cosas');
      expect(isGatewaySessionDown()).toBe(false);
    });

    it('el aviso de sesión restaurada del anfitrión la levanta y avisa al sistema; sin el evento en el protocolo, no escucha', async () => {
      vi.stubGlobal('window', new EventTarget());
      const { http } = recording(() => new Response('', { status: 401 }));
      await http.send('GET', '/cosas');
      expect(isGatewaySessionDown()).toBe(true);
      const restored = vi.fn();
      const stop = onGatewaySessionRestored({ ...protocol(null), sessionRestoredEvent: 'suite:session-restored' }, restored);
      window.dispatchEvent(new Event('suite:session-restored'));
      expect(restored).toHaveBeenCalledTimes(1);
      expect(isGatewaySessionDown()).toBe(false);
      stop();
      window.dispatchEvent(new Event('suite:session-restored'));
      expect(restored).toHaveBeenCalledTimes(1);
      const older = vi.fn();
      onGatewaySessionRestored(protocol(null), older)();
      expect(older).not.toHaveBeenCalled();
    });
  });

  it('un archivo de éxito llega como Blob; un error, como JSON', async () => {
    const file = recording(() => new Response('a;b', { status: 200, headers: { 'Content-Type': 'text/csv' } }));
    expect((await file.http.send('GET', '/plantilla', { responseType: 'blob' })).body).toBeInstanceOf(Blob);
    const problem = recording(() => new Response('{"code":"x.y"}', { status: 422 }));
    expect((await problem.http.send('GET', '/plantilla', { responseType: 'blob' })).body).toEqual({ code: 'x.y' });
  });

  it('sin respuesta a tiempo es `timeout`; un fallo de red, `network`; los dos con la correlación enviada', async () => {
    const slow = createGatewayFetch({ baseUrl: '/api/x', protocol: protocol(null), correlationPrefix: 'x-http', fetchFn: hanging(), timeoutMs: 20 });
    await expect(slow.send('GET', '/cosas')).rejects.toMatchObject({ name: 'GatewayInterruption', kind: 'timeout', correlation: 'x-http-0001' });
    const down = createGatewayFetch({ baseUrl: '/api/x', protocol: protocol(null), correlationPrefix: 'x-http', fetchFn: () => Promise.reject(new TypeError('Failed to fetch')) });
    const error: unknown = await down.send('GET', '/cosas').catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(GatewayInterruption);
    expect(error).toMatchObject({ kind: 'network', correlation: 'x-http-0001' });
  });

  it('la cancelación de quien llama llega tal cual, no como un fallo del gateway', async () => {
    const http = createGatewayFetch({ baseUrl: '/api/x', protocol: protocol(null), correlationPrefix: 'x-http', fetchFn: hanging() });
    const controller = new AbortController();
    const sent = http.send('GET', '/cosas', { signal: controller.signal });
    controller.abort();
    const error: unknown = await sent.catch((reason: unknown) => reason);
    expect(error).not.toBeInstanceOf(GatewayInterruption);
    expect(error).toMatchObject({ name: 'AbortError' });
  });

  it('el corte por omisión es mayor que el del gateway (30 s), para que se vea su 504 antes (G-1373)', () => {
    expect(REQUEST_TIMEOUT_MS).toBeGreaterThan(30_000);
  });
});

describe('reintento de lecturas (G-1373)', () => {
  it('solo lo transitorio (red, 502, 503) y como mucho READ_RETRIES veces; un tiempo agotado no se repite', () => {
    expect(shouldRetryRead(0, 'transient')).toBe(true);
    expect(shouldRetryRead(READ_RETRIES - 1, 'transient')).toBe(true);
    expect(shouldRetryRead(READ_RETRIES, 'transient')).toBe(false);
    expect(shouldRetryRead(0, 'timeout')).toBe(false);
    expect(shouldRetryRead(0, 'final')).toBe(false);
  });

  it('la espera crece al doble con tope y lleva jitter: entre la mitad y el total de cada escalón', () => {
    expect([0, 1, 2].map((attempt) => retryDelay(attempt, () => 0))).toEqual([250, 500, 1_000]);
    expect([0, 1, 2].map((attempt) => retryDelay(attempt, () => 1))).toEqual([500, 1_000, 2_000]);
    expect(retryDelay(10, () => 1)).toBe(8_000);
  });
});
