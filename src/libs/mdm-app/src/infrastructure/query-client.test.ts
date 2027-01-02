import { MdmNetworkError, MdmProblemError, problemOf } from '@mdm/contracts';
import { SUITE_GATEWAY_PROTOCOL } from '@suite/contracts';
import { QueryObserver, focusManager } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { createHttpTransport } from './http/http-transport.ts';
import { READ_RETRIES, createMdmQueryClient, shouldRetryRead } from './query-client.ts';

/** La resiliencia de las lecturas de MDM por el gateway: la misma política que SIL (G-1371, G-1373). */
describe('caché de servidor de MDM: reintento de lecturas', () => {
  it('reintenta solo sin respuesta de la red (o 502, 503) y como mucho READ_RETRIES veces; un tiempo agotado no', () => {
    expect(shouldRetryRead(0, new MdmNetworkError('c'))).toBe(true);
    expect(shouldRetryRead(READ_RETRIES - 1, new MdmNetworkError('c'))).toBe(true);
    expect(shouldRetryRead(READ_RETRIES, new MdmNetworkError('c'))).toBe(false);
    expect(shouldRetryRead(0, new MdmNetworkError('c', { timedOut: true }))).toBe(false);
    const problem = problemOf(500, 'server.unexpected_error', { title: 'Error', detail: null, instance: null, errors: {} });
    if (problem === null) throw new Error('Problem Details inválido');
    expect(shouldRetryRead(0, new MdmProblemError(problem, 'c'))).toBe(false);
    // Un 503 con su código no se repite solo: el borrado puede durar minutos (D-127).
    const erasing = problemOf(503, 'tenant.data_erasure_in_progress', { title: 'Borrando', detail: null, instance: null, errors: {} });
    if (erasing === null) throw new Error('Problem Details inválido');
    expect(shouldRetryRead(0, new MdmProblemError(erasing, 'c'))).toBe(false);
    expect(shouldRetryRead(0, new TypeError('fallo de programación'))).toBe(false);
  });

  it('con la API reintenta las consultas; con el simulador, no; las escrituras nunca', () => {
    const http = createMdmQueryClient({ retryReads: true }).getDefaultOptions();
    expect(http.queries?.retry).toBe(shouldRetryRead);
    expect(http.mutations?.retry).toBe(false);
    const simulated = createMdmQueryClient().getDefaultOptions();
    expect(simulated.queries?.retry).toBe(false);
    expect(simulated.mutations?.retry).toBe(false);
  });
});

describe('sesión que vuelve tras «Tu sesión terminó»', () => {
  it('al aviso de sesión restaurada vuelve a pedir lo que falló; lo que cargó bien no', async () => {
    const client = createMdmQueryClient({ retryReads: false });
    const failed = vi.fn().mockRejectedValueOnce(new Error('401')).mockResolvedValue('ok');
    const loaded = vi.fn().mockResolvedValue('ok');
    await client.query({ queryKey: ['caido'], queryFn: failed }).catch(() => undefined);
    await client.query({ queryKey: ['bien'], queryFn: loaded });
    expect(client.getQueryState(['caido'])?.status).toBe('error');
    window.dispatchEvent(new Event(SUITE_GATEWAY_PROTOCOL.sessionRestoredEvent));
    await vi.waitFor(() => expect(client.getQueryState(['caido'])?.status).toBe('success'));
    expect(failed).toHaveBeenCalledTimes(2);
    expect(loaded).toHaveBeenCalledTimes(1);
    client.clear();
  });
});

describe('refrescos automáticos y la inactividad de la sesión (RS-21; F-37)', () => {
  it('la carga inicial cuenta como actividad; volver a la pestaña recarga con X-Suite-Background', async () => {
    const marks: Array<string | undefined> = [];
    const fetchFn: typeof fetch = (_input, init) => {
      marks.push((init?.headers as Record<string, string> | undefined)?.[SUITE_GATEWAY_PROTOCOL.backgroundHeader]);
      return Promise.resolve(Response.json({ ok: true }));
    };
    const transport = createHttpTransport({ baseUrl: '/api/mdm', fetchFn, readCookie: () => null, timeoutMs: 5_000 });
    const client = createMdmQueryClient({ retryReads: false });
    // En la web lo hace `QueryClientProvider`: sin montar, el cliente no escucha la visibilidad de la pestaña.
    client.mount();
    const observer = new QueryObserver(client, { queryKey: ['naves'], queryFn: ({ signal }) => transport.request('GET', '/vessels', { signal }), staleTime: 0 });
    const unsubscribe = observer.subscribe(() => undefined);
    await vi.waitFor(() => expect(observer.getCurrentResult().status).toBe('success'));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await vi.waitFor(() => expect(marks).toHaveLength(2));
    unsubscribe();
    client.unmount();
    focusManager.setFocused(undefined);
    expect(marks).toEqual([undefined, '1']);
  });
});
