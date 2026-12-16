import { axeViolations, expect, test } from './fixtures.ts';

/**
 * White labeling por tenant en el navegador real (D-054): lo que la prueba de jsdom no puede medir —que la hoja del tenant
 * cambia de verdad los colores, las formas y la tipografía que pintan los componentes, en toda la aplicación, sin recompilar—.
 */
test.describe('Marca del tenant', () => {
  test.use({ session: { user: 'rosa.medina', tenant: 'ACME' } });

  test('publicar la marca cambia los colores y la forma de los botones en toda la aplicación', async ({ page }) => {
    const primary = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary').trim());
    await page.goto('/mdm/configuracion/marca');
    await expect(page.getByRole('region', { name: 'Vista previa de la marca' })).toBeVisible();
    const platformPrimary = await primary();

    await page.getByRole('tab', { name: 'Paleta de colores' }).click();
    await page.getByRole('checkbox', { name: 'Usar un color propio para primario' }).check();
    await page.getByRole('textbox', { name: 'Primario (#rrggbb)' }).fill('#b3261e');
    await page.getByRole('tab', { name: 'Elementos' }).click();
    await page.getByRole('radio', { name: 'Recta', exact: true }).check();
    await page.getByRole('button', { name: 'Publicar' }).click();
    await page.getByRole('dialog', { name: '¿Publicar la marca?' }).getByRole('button', { name: 'Publicar' }).click();
    await expect(page.getByText('Marca publicada: los usuarios del tenant ya la ven.')).toBeVisible();

    // En otra pantalla de MDM, recargada: el primario ya no es el de la plataforma y los botones son rectos.
    await page.goto('/mdm/configuracion');
    const search = page.getByRole('button', { name: 'Probar conexión' });
    await expect(search).toBeVisible();
    expect(await primary()).not.toBe(platformPrimary);
    expect(await page.evaluate(() => document.adoptedStyleSheets.length)).toBe(1);
    const radius = await search.evaluate((element) => getComputedStyle(element).borderTopLeftRadius);
    expect(radius).toBe('4px');
    expect(await axeViolations(page)).toEqual([]);
  });

  test('la pantalla de marca con la vista previa en oscuro no tiene violaciones WCAG 2.2 AA', async ({ page }) => {
    await page.goto('/mdm/configuracion/marca');
    await page.getByRole('radio', { name: 'Oscuro' }).check();
    await page.getByRole('tab', { name: 'Paleta de colores' }).click();
    await expect(page.getByRole('region', { name: 'Vista previa de la marca' })).toHaveAttribute('data-brand-preview', 'dark');
    expect(await axeViolations(page)).toEqual([]);
  });
});
