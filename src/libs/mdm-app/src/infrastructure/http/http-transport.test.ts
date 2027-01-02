import { MdmNetworkError, MdmProblemError } from '@mdm/contracts';
import { SESSION_EXPIRED_EVENT, gatewayBaseOf } from '@suite/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GatewayThrottledError } from '../../application/gateway-errors.ts';
import { MDM_BFF_BASE } from '../../presentation/mdm-roots.ts';
import { problemText } from '../../presentation/common/problem-text.ts';
import { createHttpTransport, newTraceparent, parseRetryAfter } from './http-transport.ts';

function transport(response: Response, extra: { cookie?: string | null; onUnauthenticated?: () => void } = {}) {
  const calls: RequestInit[] = [];
  const fetchFn: typeof fetch = (_input, init) => {
    calls.push(init ?? {});
    return Promise.resolve(response);
  };
  const http = createHttpTransport({ baseUrl: '/api/mdm', fetchFn, readCookie: () => extra.cookie ?? null, ...(extra.onUnauthenticated === undefined ? {} : { onUnauthenticated: extra.onUnauthenticated }) });
  return { http, calls };
}

describe('transporte hacia el gateway único', () => {
  it('la base de MDM es la del gateway (/api/mdm) y coincide con el contrato compartido', () => {
    expect(MDM_BFF_BASE).toBe(gatewayBaseOf('mdm'));
  });

  it('envía traceparent W3C y X-Correlation-Id, y antiforgery solo en métodos no seguros', async () => {
    const get = transport(new Response('{}', { status: 200 }), { cookie: 'tok' });
    await get.http.request('GET', '/parties');
    const getHeaders = new Headers(get.calls[0]?.headers);
    expect(getHeaders.get('traceparent')).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(getHeaders.get('X-Correlation-Id')).toMatch(/^mdm-http-/);
    expect(getHeaders.get('X-CSRF-Token')).toBeNull();
    expect(get.calls[0]?.credentials).toBe('same-origin');
    const post = transport(new Response('{}', { status: 200 }), { cookie: 'tok' });
    await post.http.request('POST', '/parties', { body: {} });
    expect(new Headers(post.calls[0]?.headers).get('X-CSRF-Token')).toBe('tok');
    // Modo gateway: la sesión viaja en la cookie del mismo origen; el navegador nunca lleva portador.
    expect(new Headers(post.calls[0]?.headers).get('Authorization')).toBeNull();
    expect(new Headers(get.calls[0]?.headers).get('Authorization')).toBeNull();
    expect(post.calls[0]?.credentials).toBe('same-origin');
    expect(newTraceparent()).not.toBe(newTraceparent());
  });

  describe('unión con el gateway: cookie real de document.cookie', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('una mutación devuelve en X-CSRF-Token la cookie gw-csrf que fijó el gateway, y un GET no la envía', async () => {
      vi.stubGlobal('document', { cookie: 'sesion=x; gw-csrf=token-del-gateway' });
      const calls: RequestInit[] = [];
      const fetchFn: typeof fetch = (_input, init) => {
        calls.push(init ?? {});
        return Promise.resolve(new Response('{}', { status: 200 }));
      };
      const http = createHttpTransport({ baseUrl: '/api/mdm', fetchFn });
      await http.request('PUT', '/parties/1', { body: {}, ifMatch: 3 });
      await http.request('GET', '/parties');
      expect(new Headers(calls[0]?.headers).get('X-CSRF-Token')).toBe('token-del-gateway');
      expect(new Headers(calls[1]?.headers).get('X-CSRF-Token')).toBeNull();
    });
  });

  it('un 401 reinicia la sesión sin recargar y conserva el error', async () => {
    const onUnauthenticated = vi.fn();
    const { http } = transport(new Response(null, { status: 401 }), { onUnauthenticated });
    await expect(http.request('GET', '/parties')).rejects.toBeInstanceOf(MdmProblemError);
    expect(onUnauthenticated).toHaveBeenCalledTimes(1);
  });

  it('por defecto un 401 emite el evento de sesión terminada en la ventana', async () => {
    const listener = vi.fn();
    globalThis.addEventListener(SESSION_EXPIRED_EVENT, listener);
    const { http } = transport(new Response(null, { status: 401 }));
    await expect(http.request('GET', '/parties')).rejects.toBeInstanceOf(MdmProblemError);
    globalThis.removeEventListener(SESSION_EXPIRED_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('un 403 conserva su Problem Details y no reinicia la sesión', async () => {
    const onUnauthenticated = vi.fn();
    const body = { type: 'about:blank', title: 'Sin permiso', status: 403, code: 'auth.forbidden' };
    const { http } = transport(new Response(JSON.stringify(body), { status: 403, headers: { 'Content-Type': 'application/problem+json' } }), { onUnauthenticated });
    await expect(http.request('GET', '/parties')).rejects.toMatchObject({ problem: { status: 403, code: 'auth.forbidden' } });
    expect(onUnauthenticated).not.toHaveBeenCalled();
  });

  it('la referencia que ve la persona es el transactionId de la API, no un contador local', async () => {
    const body = { type: 'about:blank', title: 'Error inesperado', status: 500, code: 'server.unexpected_error', instance: '/parties' };
    const headers = { 'Content-Type': 'application/problem+json', 'X-Transaction-Id': 'TX-2026-DHDEZ61W', 'x-correlation-id': 'gw-1' };
    const { http } = transport(new Response(JSON.stringify(body), { status: 500, headers }));
    await expect(http.request('GET', '/parties')).rejects.toMatchObject({ correlation: 'TX-2026-DHDEZ61W' });
  });

  it('un 429 es un error del gateway con Retry-After y un texto que no pierde nada', async () => {
    const { http } = transport(new Response(null, { status: 429, headers: { 'Retry-After': '12' } }));
    const error: unknown = await http.request('GET', '/parties').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GatewayThrottledError);
    expect((error as GatewayThrottledError).retryAfterSeconds).toBe(12);
    expect(problemText(error)).toMatchObject({ hint: 'Espera 12 s y reintenta.', reload: false });
    expect(parseRetryAfter('Wed, 21 Oct 2026 07:28:00 GMT')).toBeNull();
    expect(problemText(new GatewayThrottledError('c', null)).hint).toBe('Espera unos segundos y reintentar.'.replace('reintentar', 'reintenta'));
  });

  it('gana el tiempo límite del transporte común (G-1371): sin respuesta a tiempo es un MdmNetworkError marcado, que no se reintenta', async () => {
    const fetchFn: typeof fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason instanceof Error ? init.signal.reason : new Error('abortada')));
      });
    const http = createHttpTransport({ baseUrl: '/api/mdm', fetchFn, readCookie: () => null, timeoutMs: 20 });
    const error: unknown = await http.request('GET', '/parties').catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(MdmNetworkError);
    expect(error).toMatchObject({ timedOut: true, correlation: expect.stringMatching(/^mdm-http-/) as unknown });
    const gateway = transport(new Response(null, { status: 504 }));
    await expect(gateway.http.request('GET', '/parties')).rejects.toMatchObject({ name: 'MdmNetworkError', timedOut: true });
    const down = transport(new Response(null, { status: 503 }));
    await expect(down.http.request('GET', '/parties')).rejects.toMatchObject({ name: 'MdmNetworkError', timedOut: false });
  });
});

/** Decisión del propietario (2026-12-18, deja sin efecto D-058): no hay filtro por sede. El tenant nunca lo envía el cliente. */
describe('alcance de la sesión en las peticiones', () => {
  function captured() {
    const calls: RequestInit[] = [];
    const fetchFn: typeof fetch = (_input, init) => {
      calls.push(init ?? {});
      return Promise.resolve(new Response('{}', { status: 200 }));
    };
    return { http: createHttpTransport({ baseUrl: '/api/mdm', fetchFn, readCookie: () => 'tok' }), calls };
  }

  it('nunca envía X-Branch-Id, ni en lecturas ni en escrituras', async () => {
    const { http, calls } = captured();
    await http.request('GET', '/parties');
    await http.request('PUT', '/parties/1', { body: {}, ifMatch: 2 });
    await http.request('DELETE', '/parties/1/roles/2', { ifMatch: 1 });
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      const names = [...new Headers(call.headers).keys()];
      expect(names).not.toContain('x-branch-id');
      expect(names.filter((name) => name.includes('branch'))).toEqual([]);
    }
  });

  it('nunca envía el tenant: lo pone el BFF a partir del JWT', async () => {
    const { http, calls } = captured();
    await http.request('POST', '/parties', { body: {} });
    const names = [...new Headers(calls[0]?.headers).keys()];
    expect(names.filter((name) => name.includes('tenant'))).toEqual([]);
  });
});

describe('un tenant cuyos datos se están borrando (D-127)', () => {
  it('el 503 llega con su código, no como un fallo de la red que se repite', async () => {
    const body = JSON.stringify({ status: 503, title: 'Se están borrando los datos', code: 'tenant.data_erasure_in_progress' });
    const fetchFn: typeof fetch = () => Promise.resolve(new Response(body, { status: 503, headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '30' } }));
    const transport = createHttpTransport({ baseUrl: '/api/mdm', fetchFn, readCookie: () => null, timeoutMs: 5_000 });
    await expect(transport.request('GET', '/parties')).rejects.toMatchObject({ problem: { status: 503, code: 'tenant.data_erasure_in_progress' } });
  });
});

describe('un turno que no llegó a tiempo (D-130)', () => {
  it('el 503 de una escritura llega con su código, no como un fallo de la red', async () => {
    const body = JSON.stringify({ status: 503, title: 'Hay otra operación en curso', code: 'server.busy' });
    const fetchFn: typeof fetch = () => Promise.resolve(new Response(body, { status: 503, headers: { 'Content-Type': 'application/problem+json', 'Retry-After': '5' } }));
    const transport = createHttpTransport({ baseUrl: '/api/mdm', fetchFn, readCookie: () => null, timeoutMs: 5_000 });
    await expect(transport.request('POST', '/services', { body: {} })).rejects.toMatchObject({ problem: { status: 503, code: 'server.busy' } });
  });
});

describe('una escritura sin respuesta (D-138): no se sabe si se guardó', () => {
  const offline: typeof fetch = () => Promise.reject(new TypeError('Failed to fetch'));
  const answering = (status: number): typeof fetch => () => Promise.resolve(new Response(null, { status }));

  async function errorOf(fetchFn: typeof fetch, method: 'GET' | 'POST' | 'PUT' | 'DELETE', savesNothing?: boolean) {
    const onUnansweredWrite = vi.fn();
    const http = createHttpTransport({ baseUrl: '/api/mdm', fetchFn, readCookie: () => null, onUnansweredWrite });
    const error: unknown = await http.request(method, '/parties', savesNothing === undefined ? {} : { savesNothing }).catch((caught: unknown) => caught);
    return { error, calls: onUnansweredWrite.mock.calls.length };
  }

  it.each(['POST', 'PUT', 'DELETE'] as const)('%s: ni la red caída ni un 502, 503, 504 o 408 dicen que no se guardó, y se avisa para refrescar', async (method) => {
    for (const fetchFn of [offline, answering(502), answering(503), answering(504), answering(408)]) {
      const { error, calls } = await errorOf(fetchFn, method);
      expect(error).toMatchObject({ name: 'MdmNetworkError', mayHaveSaved: true });
      expect(problemText(error).message).toBe('No recibimos respuesta del servidor y no sabemos si se guardó.');
      expect(calls).toBe(1);
    }
  });

  it('una lectura, o lo que no guarda nada aunque sea POST, conserva su texto y no refresca', async () => {
    for (const { error, calls } of [await errorOf(offline, 'GET'), await errorOf(answering(504), 'GET'), await errorOf(offline, 'POST', true)]) {
      expect(error).toMatchObject({ name: 'MdmNetworkError', mayHaveSaved: false });
      expect(problemText(error)).toEqual({ message: 'No hay conexión con el servidor. No se guardó nada.', hint: 'Reintenta.', reload: false });
      expect(calls).toBe(0);
    }
  });

  it('un rechazo con respuesta no es una escritura sin respuesta', async () => {
    const { error, calls } = await errorOf(answering(403), 'POST');
    expect(error).toBeInstanceOf(MdmProblemError);
    expect(calls).toBe(0);
  });
});
