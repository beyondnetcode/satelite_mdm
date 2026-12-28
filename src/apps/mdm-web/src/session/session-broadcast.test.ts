import { afterEach, describe, expect, it, vi } from 'vitest';
import { announceSignOut, onSignOutElsewhere, reloadPagesRestoredFromCache, resetSignOutForTesting } from './session-broadcast.ts';

describe('cierre global sin restos (D-038 de satelite_ssm)', () => {
  afterEach(() => {
    globalThis.sessionStorage.clear();
    resetSignOutForTesting();
  });

  it('el cierre en una pestaña avisa a las demás del mismo origen', async () => {
    const handler = vi.fn();
    const stop = onSignOutElsewhere(handler);
    // Otra pestaña: su propio canal, sin haber cerrado ella.
    const other = new BroadcastChannel('suite.sesion');
    other.postMessage({ type: 'cerrada' });
    other.close();
    await vi.waitFor(() => expect(handler).toHaveBeenCalledTimes(1));
    stop();
  });

  it('la pestaña que cierra no reacciona a su propio aviso: debe seguir hasta el cierre de UMS', async () => {
    const handler = vi.fn();
    const stop = onSignOutElsewhere(handler);
    announceSignOut();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(handler).not.toHaveBeenCalled();
    stop();
  });

  it('borra el estado de sesión del navegador', () => {
    globalThis.sessionStorage.setItem('suite.uso.ingreso.gw:DOUKAST:ana', '1');
    announceSignOut();
    expect(globalThis.sessionStorage.length).toBe(0);
  });

  it('una página restaurada desde la caché de «Atrás» se recarga; una carga normal, no', () => {
    const reload = vi.fn();
    const stop = reloadPagesRestoredFromCache(reload);
    globalThis.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: false }));
    globalThis.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    expect(reload).toHaveBeenCalledTimes(1);
    stop();
  });
});
