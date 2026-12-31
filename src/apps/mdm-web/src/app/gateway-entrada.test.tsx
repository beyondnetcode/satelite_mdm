import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
});
