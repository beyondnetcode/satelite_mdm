import { render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SUITE_REGION, fetchSuiteRegion } from './suite-region.ts';

/* La región que el tenant eligió en el Studio de la suite (D-062 de SSM, D-070). */

const CHILE = { countryCode: 'CL', timeZone: 'America/Santiago', formatLocale: 'es-CL', currencyCode: 'CLP' };
const reply = (body: unknown, status = 200) => () => Promise.resolve(new Response(JSON.stringify(body), { status }));

// La primera carga compila el módulo y todo lo que importa. Con la máquina cargada tarda más que el plazo de una prueba: se hace antes, con el suyo.
beforeAll(async () => {
  await import('./useTenantRegion.ts');
}, 120_000);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('fetchSuiteRegion', () => {
  it('lee el país y la zona horaria del tenant en el origen de la suite, sin decir qué tenant es', async () => {
    const fetcher = vi.fn<typeof fetch>(reply({ region: CHILE }));
    expect(await fetchSuiteRegion(fetcher)).toEqual({ countryCode: 'CL', timeZone: 'America/Santiago' });
    expect(await fetchSuiteRegion(reply({ region: { countryCode: 'CL', timeZone: 7 } }))).toEqual({ countryCode: 'CL' });
    expect(fetcher).toHaveBeenCalledWith(SUITE_REGION, expect.objectContaining({ credentials: 'same-origin' }));
  });

  it('sin región elegida, sin permiso, sin red o con otra cosa, no hay región y nada falla', async () => {
    expect(await fetchSuiteRegion(reply({ region: null }))).toBeNull();
    expect(await fetchSuiteRegion(reply({ region: { countryCode: 'chile' } }))).toBeNull();
    expect(await fetchSuiteRegion(reply('hola'))).toBeNull();
    expect(await fetchSuiteRegion(reply({}, 401))).toBeNull();
    expect(await fetchSuiteRegion(() => Promise.reject(new TypeError('sin red')))).toBeNull();
  });
});

describe('useTenantRegion', () => {
  it('detrás del gateway entrega la región del tenant de la sesión', async () => {
    vi.stubEnv('VITE_MDM_SESSION', 'gateway');
    vi.stubGlobal('fetch', reply({ region: CHILE }));
    vi.resetModules();
    const { useTenantRegion } = await import('./useTenantRegion.ts');
    function Probe() {
      return <p>País: {useTenantRegion('ACME')?.countryCode ?? 'ninguno'}</p>;
    }
    render(<Probe />);
    expect(screen.getByText('País: ninguno')).toBeInTheDocument();
    expect(await screen.findByText('País: CL')).toBeInTheDocument();
  });
});
