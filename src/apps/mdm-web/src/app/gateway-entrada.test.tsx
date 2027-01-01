import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * MDM detrás del gateway de la suite (PI-SSM-SSO-001 H4, PT 1.9b): con `VITE_MDM_SESSION=gateway` no hay acceso de prueba; sin
 * sesión de MDM se entra por `/auth/mdm/login` (SSO), y el motivo de un acceso fallido se muestra en `/mdm/access`. El modo se
 * fija al cargar el módulo, así que cada prueba lo carga de nuevo con el entorno ya puesto.
 */
async function montar(ruta: string, fetcher: typeof fetch) {
  vi.stubEnv('VITE_MDM_SESSION', 'gateway');
  vi.stubGlobal('fetch', fetcher);
  vi.resetModules();
  globalThis.history.replaceState(null, '', ruta);
  const { navegacion } = await import('../session/salida-al-lanzador.ts');
  const ir = vi.spyOn(navegacion, 'ir').mockImplementation(() => undefined);
  const { App } = await import('./App.tsx');
  render(<App />);
  return ir;
}

const OPEN_SESSION = {
  person: { username: 'ana.torres', name: 'Ana Torres' },
  tenant: { code: 'DOUKAST', name: 'Doukast' },
  profile: { id: 'p-1', system: 'MDM', role: 'ANALISTA_DATOS_MAESTROS' },
  branch: { code: 'CALLAO' },
  scopes: [],
  startedAt: new Date(Date.now() - 60_000).toISOString(),
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
};

// La primera carga compila el módulo y todo lo que importa. Con la máquina cargada tarda más que el plazo de una prueba: se hace antes, con el suyo.
beforeAll(async () => {
  await import('./App.tsx');
}, 120_000);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('MDM entra por el gateway de la suite (H4)', () => {
  it('sin sesión de MDM (401) va a /auth/mdm/login con la ruta pedida y la pista del lanzador, sin formulario de prueba', async () => {
    const ir = await montar('/mdm/business-partners?tenant=DOUKAST', () => Promise.resolve(new Response(null, { status: 401 })));
    await waitFor(() => expect(ir).toHaveBeenCalledWith('/auth/mdm/login?returnTo=%2Fmdm%2Fbusiness-partners&ui_locales=es&tenant_hint=DOUKAST'));
    expect(screen.queryByText(/usuarios de prueba/iu)).toBeNull();
  });

  it('reenvía la pista del lanzador (tenant_hint) al entrar', async () => {
    const ir = await montar('/mdm/business-partners?tenant_hint=DOUKAST', () => Promise.resolve(new Response(null, { status: 401 })));
    await waitFor(() => expect(ir).toHaveBeenCalledWith(expect.stringMatching(/&tenant_hint=DOUKAST$/u)));
  });

  it('si el gateway no responde, avisa y no entra en bucle', async () => {
    const ir = await montar('/mdm/business-partners', () => Promise.resolve(new Response(null, { status: 502 })));
    expect(await screen.findByRole('heading', { name: 'MDM no está disponible' })).toBeTruthy();
    expect(ir).not.toHaveBeenCalled();
  });

  it.each(['/mdm/access', '/mdm/acceso'])('%s muestra el motivo que dio el gateway, sin volver a entrar', async (path) => {
    const ir = await montar(`${path}?reason=no-access`, () => Promise.resolve(new Response(null, { status: 401 })));
    expect(await screen.findByText(/no tiene un perfil de MDM/iu)).toBeTruthy();
    expect(ir).not.toHaveBeenCalled();
  });

  describe('uso de las direcciones en español (D-105)', () => {
    /** Con la sesión abierta; el contador falla, como un gateway que aún no conoce el nombre o una red caída. */
    const gatewayWithSession = () =>
      vi.fn<typeof fetch>((input) => {
        const url = input instanceof Request ? input.url : input.toString();
        if (url.startsWith('/auth/legacy-addresses/')) return Promise.reject(new TypeError('sin red'));
        return Promise.resolve(url === '/auth/mdm/session' ? Response.json(OPEN_SESSION) : new Response(null, { status: 404 }));
      });
    const notices = (fetcher: ReturnType<typeof gatewayWithSession>) =>
      fetcher.mock.calls.filter(([url]) => typeof url === 'string' && url.startsWith('/auth/legacy-addresses/'));

    it('avisa una vez al gateway, sin cookies ni consulta, y abre la pantalla aunque el aviso falle', async () => {
      const fetcher = gatewayWithSession();
      await montar('/mdm/tipos-de-contacto?q=privado', fetcher);
      await waitFor(() => expect(globalThis.location.pathname).toBe('/mdm/contact-types'));
      expect(notices(fetcher)).toEqual([['/auth/legacy-addresses/mdm-tipos-de-contacto', { method: 'POST', credentials: 'omit', keepalive: true }]]);
    });

    it.each([
      ['/mdm/acceso', ['/auth/legacy-addresses/mdm-acceso']],
      ['/mdm/access', []],
    ])('%s avisa de %j', async (path, expected) => {
      const fetcher = gatewayWithSession();
      await montar(`${path}?reason=no-access`, fetcher);
      await screen.findByText(/no tiene un perfil de MDM/iu);
      expect(notices(fetcher).map(([url]) => url)).toEqual(expected);
    });
  });
});
