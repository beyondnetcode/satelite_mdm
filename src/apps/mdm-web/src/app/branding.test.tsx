import { DEFAULT_BRAND_KIT, brandingKey, type BrandKit } from '@suite/studio';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MDM_SESSION_KEY, createMdmSession } from '../session/mdm-session.ts';
import { findTestUser } from '../session/mdm-test-users.ts';
import { TenantTheme, appliedTenantStyleSheet, tenantStyleSheet } from '../studio/TenantTheme.tsx';
import { App } from './App.tsx';
import '../testing/preload-mdm.ts';

const ACME = { code: 'ACME', name: 'Acme Corporación' };

function signInAs(tenant = ACME) {
  const analyst = findTestUser('rosa.medina');
  if (analyst === undefined) throw new Error('falta la analista de prueba');
  globalThis.sessionStorage.setItem(MDM_SESSION_KEY, JSON.stringify(createMdmSession(analyst, tenant, Date.now())));
}

const tenantStyle = () => {
  const css = appliedTenantStyleSheet();
  return css === null ? null : { textContent: css };
};

const acmeKit = (productName: string, primary: string): BrandKit => ({
  ...DEFAULT_BRAND_KIT,
  identity: { ...DEFAULT_BRAND_KIT.identity, companyName: 'Acme', productName },
  palette: { ...DEFAULT_BRAND_KIT.palette, primary },
});
/** Lo que deja guardado el Studio de la suite, bajo la clave común del tenant. */
const saveInSuite = (tenant: string, kits: { readonly draft: BrandKit | null; readonly published: BrandKit | null }) => {
  const now = new Date().toISOString();
  globalThis.localStorage.setItem(brandingKey(tenant), JSON.stringify({ schema: 1, ...kits, revision: 1, publishedAt: now, draftSavedAt: now }));
};

/** White labeling por tenant (D-054, D-063): el Studio de la suite administra la marca y MDM la aplica sin recompilar. */
describe('marca del tenant', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
    globalThis.history.replaceState(null, '', '/mdm/servicios');
  });
  afterEach(() => {
    globalThis.history.replaceState(null, '', '/');
  });

  it('aplica la marca publicada en la suite y, si otra pestaña publica, la actualiza sin recargar', async () => {
    saveInSuite('ACME', { draft: null, published: acmeKit('Acme Datos', '#b3261e') });
    signInAs();
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Servicios' }, { timeout: 5000 })).toBeInTheDocument();
    expect(document.title).toBe('Servicios · MDM · Acme Datos');
    const before = tenantStyle()?.textContent;
    expect(before).toContain('--md-sys-color-primary');

    saveInSuite('ACME', { draft: null, published: acmeKit('Acme Central', '#1b6e3c') });
    act(() => {
      globalThis.dispatchEvent(new StorageEvent('storage', { key: brandingKey('ACME') }));
    });
    await waitFor(() => expect(document.title).toBe('Servicios · MDM · Acme Central'));
    expect(tenantStyle()?.textContent).not.toBe(before);
  });

  it('no aplica un borrador ni la marca de otro tenant', async () => {
    saveInSuite('ACME', { draft: acmeKit('Borrador', '#b3261e'), published: null });
    saveInSuite('DEMO', { draft: null, published: acmeKit('Otra empresa', '#1b6e3c') });
    signInAs();
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Servicios' }, { timeout: 5000 })).toBeInTheDocument();
    expect(tenantStyle()).toBeNull();
    expect(document.title).not.toMatch(/Borrador|Otra empresa/u);
  });
});

describe('TenantTheme', () => {
  it('pone el favicon y la fuente propia del tenant, y al desmontarse deja los de la plataforma', () => {
    const link = Object.assign(document.createElement('link'), { rel: 'icon', href: '/favicon.svg' });
    document.head.append(link);
    const kit: BrandKit = {
      ...DEFAULT_BRAND_KIT,
      assets: { ...DEFAULT_BRAND_KIT.assets, favicon: 'data:image/png;base64,AAAA' },
      typography: { typeface: 'custom', customFont: { family: 'Corporativa', dataUrl: 'data:font/woff2;base64,d09GMg==' } },
    };
    const { unmount } = render(
      <TenantTheme kit={kit}>
        <p>contenido</p>
      </TenantTheme>,
    );
    expect(link.getAttribute('href')).toBe('data:image/png;base64,AAAA');
    expect(tenantStyle()?.textContent).toContain("font-family: 'Corporativa'");
    expect(tenantStyle()?.textContent).toContain("--md-sys-typeface-plain: 'Corporativa'");
    unmount();
    expect(link.getAttribute('href')).toBe('/favicon.svg');
    expect(tenantStyle()).toBeNull();
    link.remove();
  });

  it('aplica el tema por CSSOM, sin <style> en línea que la CSP bloquearía (G-674)', () => {
    const kit = { ...DEFAULT_BRAND_KIT, palette: { ...DEFAULT_BRAND_KIT.palette, primary: '#b3261e' } };
    const { unmount } = render(<TenantTheme kit={kit}>contenido</TenantTheme>);
    expect(document.querySelectorAll('style')).toHaveLength(0);
    expect(document.adoptedStyleSheets).toHaveLength(1);
    expect(appliedTenantStyleSheet()).toContain('--md-sys-color-primary');
    unmount();
    expect(document.adoptedStyleSheets).toHaveLength(0);
  });

  it('con la marca de la plataforma no añade ninguna hoja', () => {
    expect(tenantStyleSheet(DEFAULT_BRAND_KIT)).toBe('');
  });
});
