import { DEFAULT_BRAND_KIT, brandingKey, parseBrandingRecord, type BrandKit } from '@suite/studio';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MDM_SESSION_KEY, createMdmSession } from '../session/mdm-session.ts';
import { findTestUser } from '../session/mdm-test-users.ts';
import { TenantTheme, appliedTenantStyleSheet, tenantStyleSheet } from '../studio/TenantTheme.tsx';
import { App } from './App.tsx';

const ACME = { code: 'ACME', name: 'Acme Corporación' };

function signInAs(tenant = ACME) {
  const analyst = findTestUser('rosa.medina');
  if (analyst === undefined) throw new Error('falta la analista de prueba');
  globalThis.sessionStorage.setItem(MDM_SESSION_KEY, JSON.stringify(createMdmSession(analyst, tenant, Date.now())));
}

const record = (tenant: string) => parseBrandingRecord(JSON.parse(globalThis.localStorage.getItem(brandingKey(tenant)) ?? 'null'));
const tenantStyle = () => {
  const css = appliedTenantStyleSheet();
  return css === null ? null : { textContent: css };
};

/** White labeling por tenant (D-054): Studio administra la marca y MDM la aplica sin recompilar. */
describe('marca del tenant', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
    globalThis.history.replaceState(null, '', '/mdm/configuracion/marca');
  });
  afterEach(() => {
    globalThis.history.replaceState(null, '', '/');
  });

  it('guarda un borrador sin cambiar lo publicado, lo muestra en toda la aplicación solo en esta pestaña y lo publica', async () => {
    signInAs();
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Marca del tenant' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByText(/^Sin publicar/u)).toBeInTheDocument();
    // Sin nada publicado, el tenant ve la marca de la plataforma con su nombre y no hay hoja propia.
    expect(tenantStyle()).toBeNull();

    const product = screen.getByRole('textbox', { name: /Nombre comercial del producto/ });
    await user.clear(product);
    await user.type(product, 'Acme Datos');
    await user.click(screen.getByRole('tab', { name: 'Paleta de colores' }));
    await user.click(screen.getByRole('checkbox', { name: 'Usar un color propio para primario' }));
    const hex = screen.getByRole('textbox', { name: 'Primario (#rrggbb)' });
    await user.clear(hex);
    await user.type(hex, '#b3261e');
    // La vista previa en vivo ya pinta el borrador, sin guardar.
    expect(screen.getByRole('region', { name: 'Vista previa de la marca' }).style.getPropertyValue('--md-sys-color-primary')).not.toBe('');

    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByText('Borrador guardado. Los usuarios aún no lo ven.')).toBeInTheDocument();
    expect(record('ACME')).toMatchObject({ published: null, draft: { identity: { productName: 'Acme Datos' }, palette: { primary: '#b3261e' } } });
    expect(tenantStyle()).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Ver el borrador en toda la aplicación' }));
    expect(await screen.findByRole('complementary', { name: 'Vista previa de la marca' })).toBeInTheDocument();
    await waitFor(() => expect(tenantStyle()?.textContent).toContain('--md-sys-color-primary'));

    await user.click(screen.getByRole('button', { name: 'Publicar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Publicar la marca?' });
    await user.click(within(dialog).getByRole('button', { name: 'Publicar' }));

    expect(await screen.findByText('Marca publicada: los usuarios del tenant ya la ven.')).toBeInTheDocument();
    expect(record('ACME')).toMatchObject({ draft: null, revision: 1, published: { identity: { productName: 'Acme Datos' } } });
    expect(screen.queryByRole('complementary', { name: 'Vista previa de la marca' })).not.toBeInTheDocument();
    expect(tenantStyle()?.textContent).toContain('--md-sys-color-primary');
    await waitFor(() => expect(document.title).toBe('Marca del tenant · MDM · Acme Datos'));
    expect(screen.getByText(/^Publicada: revisión 1/u)).toBeInTheDocument();
    // Otro tenant no se entera (aislamiento).
    expect(globalThis.localStorage.getItem(brandingKey('DEMO'))).toBeNull();
  });

  it('no guarda un borrador inválido: marca el campo y la pestaña', async () => {
    signInAs();
    const user = userEvent.setup();
    render(<App />);
    const company = await screen.findByRole('textbox', { name: /Nombre de la empresa/ }, { timeout: 5000 });
    await user.clear(company);
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    expect(await screen.findByText('Revisa los campos marcados.')).toBeInTheDocument();
    expect(company).toHaveAccessibleDescription(/Escribe el nombre de la empresa/);
    expect(record('ACME')).toBeNull();
  });

  it('restaurar los valores predeterminados devuelve la paleta a la plataforma y conserva los nombres', async () => {
    const kit: BrandKit = {
      ...DEFAULT_BRAND_KIT,
      identity: { ...DEFAULT_BRAND_KIT.identity, companyName: 'Acme', productName: 'Acme Datos' },
      palette: { ...DEFAULT_BRAND_KIT.palette, primary: '#b3261e' },
    };
    globalThis.localStorage.setItem(brandingKey('ACME'), JSON.stringify({ schema: 1, draft: null, published: kit, revision: 1, publishedAt: new Date().toISOString(), draftSavedAt: null }));
    signInAs();
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Restaurar valores predeterminados' }, { timeout: 5000 }));
    await user.click(within(await screen.findByRole('dialog', { name: '¿Restaurar los valores predeterminados?' })).getByRole('button', { name: 'Restaurar valores predeterminados' }));
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));

    await waitFor(() => expect(record('ACME')?.draft?.palette.primary).toBeNull());
    expect(record('ACME')?.draft?.identity.productName).toBe('Acme Datos');
    // Lo publicado no cambia hasta publicar.
    expect(record('ACME')?.published?.palette.primary).toBe('#b3261e');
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
