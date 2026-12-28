import { axeViolations, expect, test } from './fixtures.ts';

/**
 * White labeling por tenant en el navegador real (D-054, D-063): lo que la prueba de jsdom no puede medir —que la marca publicada
 * en el Studio de la suite cambia de verdad los colores y las formas que pintan los componentes de MDM, sin recompilar—.
 */
test.describe('Marca del tenant', () => {
  test.use({ session: { user: 'rosa.medina', tenant: 'ACME' } });

  test('la marca publicada en la suite cambia los colores y la forma de los botones de MDM', async ({ page }) => {
    const primary = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary').trim());
    const button = page.getByRole('button', { name: 'Probar conexión' });
    await page.goto('/mdm/configuracion/comunicacion');
    await expect(button).toBeVisible();
    const platformPrimary = await primary();

    // Lo que deja guardado el Studio de la suite; la lectura completa lo que falta. `@suite/studio` no se importa aquí: arrastra
    // el generador de color, que Playwright no resuelve fuera de Vite.
    const published = { schema: 1, palette: { primary: '#b3261e' }, elements: { buttonShape: 'square' } };
    const saved = JSON.stringify({ schema: 1, draft: null, published, revision: 1, publishedAt: new Date().toISOString(), draftSavedAt: null });
    await page.evaluate(([key, value]) => globalThis.localStorage.setItem(key!, value!), ['studio.v1.ACME.branding', saved]);
    await page.reload();
    await expect(button).toBeVisible();
    expect(await primary()).not.toBe(platformPrimary);
    expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(1);
    expect(await button.evaluate((element) => getComputedStyle(element).borderTopLeftRadius)).toBe('4px');
    expect(await axeViolations(page)).toEqual([]);
  });
});
