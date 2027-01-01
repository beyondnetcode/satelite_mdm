import { DEFAULT_BRAND_KIT, EMPTY_BRANDING_RECORD, brandingKey, type BrandKit } from '@suite/studio';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUITE_BRAND, brandCacheKey, fetchSuiteBrand, readCachedBrand } from './suite-brand.ts';

/* La marca del tenant desde el servidor de la suite (D-065; D-059 de SSM), detrás del gateway. */

const ACME = { code: 'ACME', name: 'Acme' };
const kit = (productName: string): BrandKit => ({ ...DEFAULT_BRAND_KIT, identity: { ...DEFAULT_BRAND_KIT.identity, productName } });
const reply = (productName: string, revision: number) =>
  new Response(JSON.stringify({ revision, publishedAt: '2026-12-22T15:00:00Z', kit: kit(productName) }), { status: 200, headers: { ETag: `"r${String(revision)}"` } });

// La primera carga compila el módulo y todo lo que importa. Con la máquina cargada tarda más que el plazo de una prueba: se hace antes, con el suyo.
beforeAll(async () => {
  await import('./useTenantBranding.ts');
}, 120_000);

beforeEach(() => globalThis.localStorage.clear());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('fetchSuiteBrand', () => {
  it('lee lo publicado, guarda la copia y con la misma versión no lo vuelve a bajar', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(reply('Acme Datos', 3)).mockResolvedValueOnce(new Response(null, { status: 304 }));
    const first = await fetchSuiteBrand('ACME', null, fetcher);
    expect(first?.record).toMatchObject({ revision: 3, published: { identity: { productName: 'Acme Datos' } } });
    expect(readCachedBrand('ACME')).toEqual(first?.record);
    expect(await fetchSuiteBrand('ACME', first, fetcher)).toBe(first);
    expect(fetcher).toHaveBeenLastCalledWith(SUITE_BRAND, expect.objectContaining({ credentials: 'same-origin', headers: { Accept: 'application/json', 'If-None-Match': '"r3"' } }));
  });

  it.each([401, 403, 500, 503])('un %i no lanza y conserva la copia', async (status) => {
    globalThis.localStorage.setItem(brandCacheKey('ACME'), JSON.stringify({ ...EMPTY_BRANDING_RECORD, published: kit('Copia'), revision: 1 }));
    expect(await fetchSuiteBrand('ACME', null, () => Promise.resolve(new Response(null, { status })))).toBeNull();
    expect(readCachedBrand('ACME').published?.identity.productName).toBe('Copia');
  });

  it('sin red o con una respuesta que no es la marca, nada cambia', async () => {
    expect(await fetchSuiteBrand('ACME', null, () => Promise.reject(new TypeError('sin red')))).toBeNull();
    expect(await fetchSuiteBrand('ACME', null, () => Promise.resolve(new Response('"hola"')))).toBeNull();
    globalThis.localStorage.setItem(brandCacheKey('ACME'), '{');
    expect(readCachedBrand('ACME')).toEqual(EMPTY_BRANDING_RECORD);
  });
});

describe('useTenantBranding detrás del gateway', () => {
  async function mount(fetcher: typeof fetch) {
    vi.stubEnv('VITE_MDM_SESSION', 'gateway');
    vi.stubGlobal('fetch', fetcher);
    vi.resetModules();
    const { useTenantBranding } = await import('./useTenantBranding.ts');
    function Probe() {
      return <p>Producto: {useTenantBranding(ACME).identity.productName}</p>;
    }
    return render(<Probe />);
  }

  it('pinta la copia, luego lo del servidor, y se actualiza al volver a la pestaña', async () => {
    globalThis.localStorage.setItem(brandCacheKey('ACME'), JSON.stringify({ ...EMPTY_BRANDING_RECORD, published: kit('Copia'), revision: 1 }));
    // La del navegador, de antes del servidor, ya no cuenta.
    globalThis.localStorage.setItem(brandingKey('ACME'), JSON.stringify({ ...EMPTY_BRANDING_RECORD, published: kit('Antigua'), revision: 9 }));
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(reply('Dos', 2)).mockResolvedValueOnce(reply('Tres', 3));
    await mount(fetcher);
    expect(screen.getByText('Producto: Copia')).toBeInTheDocument();
    expect(await screen.findByText('Producto: Dos')).toBeInTheDocument();
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(await screen.findByText('Producto: Tres')).toBeInTheDocument();
  });
});
