import type { Locator, Page } from '@playwright/test';
import { axeViolations, chooseTestUser, expect, test } from './fixtures.ts';

/** Elige una opción de un combobox con lista propia (la lista que nombra `aria-controls`). */
async function chooseFromList(combobox: Locator, name: string): Promise<void> {
  await expect(combobox).toBeEnabled();
  await combobox.click();
  const list = combobox.page().locator(`[id="${(await combobox.getAttribute('aria-controls')) ?? ''}"]`);
  await list.getByRole('option', { name, exact: true }).click();
}

/**
 * MDM en el navegador (D-044, D-046; UX-MDM-001 y UI-MDM-001): el flujo principal de la analista de datos maestros
 * contra el mock, el mantenimiento de tipos de rol y axe en P-MDM-01, P-MDM-02 (sus siete secciones), P-MDM-03,
 * P-MDM-04 y P-MDM-06, en los tres tamaños de ventana del
 * `playwright.config.ts`, en claro y en oscuro. La herramienta automática no acredita conformidad (ADR-0110 §2.8):
 * detecta una parte de los defectos; el resto se prueba con teclado y lector de pantalla (G-140, G-569).
 */
const ORG_ID = 'b0000000-0000-4000-8000-000000000001';

/** P-MDM-01 abre vacía y sin consultar (ADR-0283 D1): invita a buscar. */
const ORGANIZATIONS_IDLE = 'Busca un socio de negocio para ver resultados.';
/** P-GEO-01 abre vacía y sin consultar (ADR-0283 D1): invita a buscar. */
const PLACES_IDLE = 'Busca un lugar para ver resultados.';
const ORGANIZATION_SEARCH = 'Buscar por código, razón social, nombre o identificador';

/**
 * Busca en P-MDM-01 con la search bar: Intro aplica el texto (ADR-0283 D1). En `compact` la barra es un botón que abre la search
 * view a pantalla completa, con el mismo campo dentro.
 */
async function searchOrganizations(page: Page, text: string): Promise<void> {
  const field = page.getByRole('combobox', { name: ORGANIZATION_SEARCH });
  const opener = page.getByRole('main').getByRole('button', { name: new RegExp(`^${ORGANIZATION_SEARCH}`) });
  await expect(field.or(opener)).toBeVisible();
  if (await opener.isVisible()) await opener.click();
  await field.fill(text);
  await field.press('Enter');
}

test.describe('flujo de la analista de datos maestros', () => {
  test.use({ session: null });

  test('entra, busca, abre ORG, asigna un rol y abre un establecimiento', async ({ page }) => {
    await page.goto('/mdm/business-partners');
    await expect(page.getByRole('heading', { level: 1, name: 'Inicia sesión' })).toBeVisible();
    await chooseTestUser(page, 'Rosa Medina');
    await page.getByRole('button', { name: 'Iniciar sesión' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeVisible();
    // Abre vacía y sin consultar (ADR-0283 D1): ni tabla ni tarjetas hasta buscar.
    await expect(page.getByText(ORGANIZATIONS_IDLE)).toBeVisible();
    await expect(page.getByRole('link', { name: 'ORG', exact: true })).toHaveCount(0);

    await searchOrganizations(page, 'organizacion');
    const organizacion = page.getByRole('link', { name: 'ORG', exact: true });
    await expect(organizacion).toBeVisible();
    await expect(page.getByText(ORGANIZATIONS_IDLE)).toHaveCount(0);

    // Las celdas quedan bajo su encabezado: una capa de estado mal aplicada a la fila desplazaba las columnas.
    // En `compact` la lista es de tarjetas, sin tabla.
    const table = page.getByRole('table');
    if (await table.isVisible()) {
      const codeHeader = await table.getByRole('columnheader', { name: /^Código/ }).boundingBox();
      const firstCode = await table.getByRole('row').nth(1).getByRole('cell').first().boundingBox();
      expect(Math.round(firstCode?.x ?? -1)).toBe(Math.round(codeHeader?.x ?? -2));
    }

    await organizacion.click();
    await expect(page.getByRole('heading', { level: 1, name: 'ORG' })).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/mdm/business-partners/${ORG_ID}`));

    // La semilla le da a ORG dos roles: empresa del grupo y agente marítimo (G-790).
    await page.getByRole('tab', { name: 'Roles (2)' }).click();
    await page.getByRole('button', { name: 'Asignar rol' }).click();
    const dialog = page.getByRole('dialog', { name: 'Asignar rol' });
    await expect(dialog.getByRole('combobox', { name: 'Tipo de rol (obligatorio)' })).toBeFocused();
    await dialog.getByRole('combobox', { name: 'Tipo de rol (obligatorio)' }).selectOption({ label: 'Cliente' });
    await dialog.getByRole('button', { name: 'Asignar' }).click();
    await expect(page.getByText('Rol asignado.')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('tab', { name: 'Roles (3)' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Asignar rol' })).toBeFocused();

    await page.getByRole('tab', { name: 'Establecimientos (2)' }).click();
    await expect(page.getByText('PIURA · Sede Piura').first()).toBeVisible();
    const list = page.getByRole('list', { name: 'Establecimientos de ORG' });
    if (await list.isVisible()) {
      // `expanded` o más: lista-detalle; el detalle es una región con nombre.
      await list.getByRole('button', { name: /PIURA · Sede Piura/ }).click();
      const detail = page.getByRole('region', { name: 'Establecimiento PIURA' });
      // El detalle separa dirección, país y lugar (un campo cada uno); las tarjetas los unen en una línea.
      await expect(detail.getByText('Av. Sánchez Cerro 0000', { exact: true })).toBeVisible();
      await expect(detail.getByText('Piura › Piura › Piura', { exact: true })).toBeVisible();
      await expect(detail.getByText('Perú', { exact: true })).toBeVisible();
      await expect(detail.getByText('ERP / PRD-100 / BRANCH / 1000-02')).toBeVisible();
    } else {
      // `compact` y `medium`: tarjetas con el detalle dentro.
      const card = page.getByRole('listitem').filter({ hasText: 'PIURA · Sede Piura' });
      await expect(card.getByText('Av. Sánchez Cerro 0000, Piura › Piura › Piura, Perú')).toBeVisible();
      await expect(card.getByText('ERP / PRD-100 / BRANCH / 1000-02')).toBeVisible();
    }
    await expect(page.getByText('Pendiente de sincronizar').first()).toBeVisible();
  });
});

/** Abre un destino del riel de MDM; en `compact` el riel es un cajón que se abre desde el menú. */
async function openDestination(page: Page, compact: boolean, name: string): Promise<void> {
  if (compact) await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
  await page.getByRole('navigation', { name: 'Navegación de MDM' }).getByRole('link', { name }).click();
}

test.describe('tipos de rol (US-MDM-014, D-046)', () => {
  test.use({ session: { user: 'rosa.medina' } });

  test('Rosa Medina abre «Tipos de rol», da de alta uno y lo ve en «Asignar rol»', async ({ page }, info) => {
    const compact = info.project.name === 'compact';
    await page.goto('/mdm/business-partners');
    await expect(page.getByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeVisible();
    await openDestination(page, compact, 'Tipos de rol');
    await expect(page.getByRole('heading', { level: 1, name: 'Tipos de rol' })).toBeVisible();
    await expect(page.getByText('CONSIGNEE', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Nuevo tipo de rol' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo tipo de rol' });
    const code = dialog.getByRole('textbox', { name: 'Código (obligatorio)' });
    await expect(code).toBeFocused();
    await code.fill('operador portuario');
    await dialog.getByRole('textbox', { name: 'Nombre (obligatorio)' }).fill('Operador portuario');
    await expect(code).toHaveValue('OPERADOR_PORTUARIO');
    await dialog.getByRole('textbox', { name: 'Código UN/EDIFACT 3035 (opcional)' }).fill('pw');
    await dialog.getByRole('button', { name: 'Crear' }).click();
    await expect(page.getByText('Tipo de rol OPERADOR_PORTUARIO creado.')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('OPERADOR_PORTUARIO', { exact: true })).toBeVisible();

    // Navegación dentro de la aplicación: el almacén del mock vive en la pestaña y una recarga lo reinicia.
    await openDestination(page, compact, 'Socios de negocio');
    await searchOrganizations(page, 'organizacion');
    await page.getByRole('link', { name: 'ORG', exact: true }).click();
    await page.getByRole('tab', { name: 'Roles (2)' }).click();
    await page.getByRole('button', { name: 'Asignar rol' }).click();
    const assign = page.getByRole('dialog', { name: 'Asignar rol' });
    const type = assign.getByRole('combobox', { name: 'Tipo de rol (obligatorio)' });
    await expect(type.getByRole('option', { name: 'Operador portuario' })).toBeAttached();
    await type.selectOption({ label: 'Operador portuario' });
    await assign.getByRole('button', { name: 'Asignar' }).click();
    await expect(page.getByText('Rol asignado.')).toBeVisible();
    await expect(page.getByText('Operador portuario').first()).toBeVisible();
  });
});

test.describe('Escape dentro de un diálogo (G-774)', () => {
  for (const filled of [false, true]) {
    test(`cierra solo el calendario, con la hoja ${filled ? 'rellena' : 'vacía'}`, async ({ page }) => {
      await page.goto(`/mdm/business-partners/${ORG_ID}`);
      await page.getByRole('tab', { name: 'Roles (2)' }).click();
      await page.getByRole('button', { name: 'Asignar rol' }).click();
      const sheet = page.getByRole('dialog', { name: 'Asignar rol' });
      const type = sheet.getByRole('combobox', { name: 'Tipo de rol (obligatorio)' });
      if (filled) await type.selectOption({ label: 'Cliente' });
      const opener = sheet.getByRole('button', { name: /^Elegir fecha de/ }).first();
      await opener.click();
      const previousMonth = page.getByRole('button', { name: 'Mes anterior' });
      await expect(previousMonth).toBeVisible();

      await page.keyboard.press('Escape');
      await expect(previousMonth).toBeHidden();
      await expect(opener).toBeFocused();
      await expect(sheet).toBeVisible();
      await expect(sheet.getByText('¿Descartar los cambios sin guardar?')).toHaveCount(0);
      if (filled) await expect(type.locator('option:checked')).toHaveText('Cliente');
    });
  }
});

test.describe('sistemas externos (G-564)', () => {
  test.use({ session: { user: 'rosa.medina' } });

  test('Rosa Medina ve el catálogo de sistemas y las claves de la semilla en el detalle del establecimiento', async ({ page }, info) => {
    const compact = info.project.name === 'compact';
    await page.goto('/mdm/business-partners');
    await expect(page.getByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeVisible();
    await openDestination(page, compact, 'Sistemas');
    await expect(page.getByRole('heading', { level: 1, name: 'Sistemas' })).toBeVisible();
    await expect(page.getByText('ERP', { exact: true })).toBeVisible();
    // Propuesta G-972: el catálogo trae también los sistemas internos de la suite.
    await expect(page.getByText('UMS', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nuevo sistema' })).toBeVisible();

    // G-1799: la ficha ya no tiene la pestaña «Referencias externas» (el mapeo con terceros pasa a XMS); las claves de la
    // semilla se ven en el detalle de cada establecimiento y casan con el catálogo.
    await openDestination(page, compact, 'Socios de negocio');
    await searchOrganizations(page, 'organizacion');
    await page.getByRole('link', { name: 'ORG', exact: true }).click();
    await page.getByRole('tab', { name: /^Establecimientos/ }).click();
    // En expanded es lista-detalle; por debajo, cada tarjeta muestra ya sus claves.
    const expanded = info.project.name === 'expanded';
    if (expanded) await page.getByRole('list', { name: 'Establecimientos de ORG' }).getByRole('button', { name: /PIURA/ }).click();
    const piura = expanded
      ? page.getByRole('region', { name: 'Establecimiento PIURA' })
      : page.getByRole('listitem').filter({ hasText: 'PIURA · Sede Piura' });
    await expect(piura.getByText('ERP / PRD-100 / BRANCH / 1000-02')).toBeVisible();
    await expect(piura.getByText('Pendiente de sincronizar')).toBeVisible();
  });
});

test.describe('tipos de documento (esquemas de identificador, 0.7.0)', () => {
  test.use({ session: { user: 'rosa.medina' } });

  test('Rosa Medina crea el CUIT de Argentina y registra con él un socio de negocio del exterior', async ({ page }, info) => {
    const compact = info.project.name === 'compact';
    await page.goto('/mdm/business-partners');
    await expect(page.getByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeVisible();
    await openDestination(page, compact, 'Tipos de documento');
    await expect(page.getByRole('heading', { level: 1, name: 'Tipos de documento' })).toBeVisible();
    await expect(page.getByText('PE-RUC', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Nuevo tipo de documento' }).click();
    const dialog = page.getByRole('dialog', { name: 'Nuevo tipo de documento' });
    await chooseFromList(dialog.getByRole('combobox', { name: 'País (obligatorio)' }), 'Argentina');
    await dialog.getByRole('textbox', { name: 'Código (obligatorio)' }).fill('ar-cuit');
    await dialog.getByRole('textbox', { name: 'Nombre del documento (obligatorio)' }).fill('CUIT');
    await dialog.getByRole('textbox', { name: 'Longitud mínima (obligatorio)' }).fill('11');
    await dialog.getByRole('textbox', { name: 'Longitud máxima (obligatorio)' }).fill('11');
    await dialog.getByRole('textbox', { name: 'Patrón de validación (opcional)' }).fill('^[0-9]{11}$');
    await dialog.getByRole('textbox', { name: 'Pista de formato (opcional)' }).fill('11 dígitos, sin guiones');
    await dialog.getByRole('button', { name: 'Crear' }).click();
    await expect(page.getByText('Tipo de documento AR-CUIT creado.')).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('AR-CUIT', { exact: true })).toBeVisible();

    // Navegación dentro de la aplicación: el almacén del mock vive en la pestaña y una recarga lo reinicia.
    await openDestination(page, compact, 'Socios de negocio');
    // La acción principal: botón de la cabecera desde `medium` y FAB fuera de `main` en `compact` (UI-SUITE-001 §4.1, PS-04).
    await page.getByRole('link', { name: 'Nuevo socio de negocio', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Nuevo socio de negocio' })).toBeVisible();
    const country = page.getByRole('combobox', { name: 'País (obligatorio)' });
    await expect(country.getByRole('option', { name: 'Argentina' })).toBeAttached();
    await country.selectOption({ label: 'Argentina' });
    await page.getByRole('combobox', { name: 'Esquema (obligatorio)' }).selectOption({ label: 'CUIT' });
    await expect(page.getByText('Formato: 11 dígitos, sin guiones.')).toBeVisible();
    await page.getByRole('textbox', { name: 'Código (obligatorio)' }).fill('acme-ar');
    await page.getByRole('textbox', { name: 'Razón social (obligatorio)' }).fill('ACME ARGENTINA S.A.');
    await page.getByRole('textbox', { name: 'Valor (obligatorio)' }).fill('30123456789');
    await page.getByRole('button', { name: 'Registrar' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'ACME-AR' })).toBeVisible();
    await expect(page.getByText('AR-CUIT 30123456789')).toBeVisible();
  });
});

test.describe('marco común: MDM tiene el mismo riel que SIL (ADR-0245 D4.1, G-584)', () => {
  test.describe('analista de datos maestros', () => {
    test.use({ session: { user: 'rosa.medina' } });

    test('riel con «Socios de negocio» activo y la acción «Nuevo socio de negocio» en el encabezado de la pantalla', async ({ page }, info) => {
      await page.goto('/mdm/business-partners');
      await expect(page.getByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeVisible();
      // La acción «Nuevo socio de negocio» va en el encabezado de P-MDM-01 (OrganizationsPage): el riel de MDM lleva solo
      // destinos. La prueba pedía un FAB en el riel, que el rediseño retiró (`ee102e5`); el defecto era de la prueba.
      // Desde `medium` es el botón de la cabecera; en `compact`, el FAB extendido abajo a la derecha (UI-SUITE-001 §4.1, PS-04).
      const action = page.getByRole('link', { name: 'Nuevo socio de negocio', exact: true });
      await expect(action).toBeVisible();
      if (info.project.name === 'compact') await expect(action).toHaveAttribute('data-page-fab', '');
      if (info.project.name === 'compact') await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
      const rail = page.getByRole('navigation', { name: 'Navegación de MDM' });
      await expect(rail.getByRole('link', { name: 'Socios de negocio' })).toHaveAttribute('aria-current', 'page');
      await expect(rail.getByRole('link', { name: 'Nuevo socio de negocio' })).toHaveCount(0);
      if (info.project.name === 'compact') await page.keyboard.press('Escape');
      await action.click();
      await expect(page.getByRole('heading', { level: 1, name: 'Nuevo socio de negocio' })).toBeVisible();
    });
  });

  test.describe('consultor', () => {
    test.use({ session: { user: 'carlos.vega' } });

    test('ve el riel con «Socios de negocio» pero no la acción «Nuevo socio de negocio»', async ({ page }, info) => {
      await page.goto('/mdm/business-partners');
      await expect(page.getByText(ORGANIZATIONS_IDLE)).toBeVisible();
      await searchOrganizations(page, 'acme');
      await expect(page.getByText('ACME PERÚ S.A.C.').first()).toBeVisible();
      if (info.project.name === 'compact') await page.getByRole('button', { name: 'Abrir menú de navegación' }).click();
      const rail = page.getByRole('navigation', { name: 'Navegación de MDM' });
      await expect(rail.getByRole('link', { name: 'Socios de negocio' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'Nuevo socio de negocio' })).toHaveCount(0);
    });
  });
});

interface View {
  readonly name: string;
  readonly path: string;
  readonly ready: (page: Page) => Locator;
}

/** Provincia de Lima de los datos de ejemplo de Geografía. */
const LIMA_PROVINCE_ID = '90000000-0000-4000-8000-000000000003';
/** Miraflores (ubigeo 150122): sin lugares que dependan de él ni punto de referencia; admite mover y fijar punto. */
const MIRAFLORES_ID = '90000000-0000-4000-8000-000000000004';

const recordPath = (section: string): string => `/mdm/business-partners/${ORG_ID}?section=${section}`;

const VIEWS: readonly View[] = [
  { name: 'P-MDM-01 Socios de negocio recién abierta (vacía, ADR-0283)', path: '/mdm/business-partners', ready: (p) => p.getByText(ORGANIZATIONS_IDLE) },
  { name: 'P-MDM-01 Socios de negocio con resultados', path: '/mdm/business-partners?q=acme', ready: (p) => p.getByText('ACME PERÚ S.A.C.').first() },
  { name: 'P-MDM-02 Datos generales', path: recordPath('details'), ready: (p) => p.getByText('Razón social') },
  { name: 'P-MDM-02 Roles', path: recordPath('roles'), ready: (p) => p.getByText('Empresa del grupo').first() },
  { name: 'P-MDM-02 Establecimientos', path: recordPath('establishments'), ready: (p) => p.getByText('CALLAO · Sede Callao').first() },
  { name: 'P-MDM-02 Relaciones', path: recordPath('relationships'), ready: (p) => p.getByRole('link', { name: 'NAVIERA-PACIFICO · NAVIERA DEL PACÍFICO S.A.C.' }) },
  { name: 'P-MDM-02 Historial', path: recordPath('history'), ready: (p) => p.getByRole('list', { name: 'Historial de ORG' }) },
  { name: 'P-MDM-03 Nuevo socio de negocio', path: '/mdm/business-partners/new', ready: (p) => p.getByRole('heading', { level: 1, name: 'Nuevo socio de negocio' }) },
  { name: 'P-MDM-04 Tipos de rol', path: '/mdm/role-types', ready: (p) => p.getByText('CONSIGNEE', { exact: true }) },
  { name: 'P-MDM-05 Sistemas', path: '/mdm/external-systems', ready: (p) => p.getByText('ERP', { exact: true }) },
  { name: 'P-MDM-06 Tipos de documento', path: '/mdm/document-types', ready: (p) => p.getByText('PE-RUC', { exact: true }) },
  { name: 'P-GEO-01 Geografía recién abierta (vacía, ADR-0283)', path: '/mdm/geography', ready: (p) => p.getByText(PLACES_IDLE) },
  { name: 'P-GEO-01 Geografía (lista por cursor)', path: '/mdm/geography?country=PE', ready: (p) => p.getByText(/^\d+ lugares/) },
  { name: 'P-GEO-02 Ficha de país', path: '/mdm/geography/countries/PE', ready: (p) => p.getByText('Se usa código postal: 5 dígitos.') },
  { name: 'P-GEO-03 Ficha de lugar con sus sedes', path: `/mdm/geography/places/${LIMA_PROVINCE_ID}`, ready: (p) => p.getByRole('region', { name: 'Sedes que usan este lugar' }).getByRole('listitem').first() },
  { name: 'P-GEO-14 Esquemas de código', path: '/mdm/geography/code-schemes', ready: (p) => p.getByRole('link', { name: 'UBIGEO-INEI' }) },
  { name: 'P-GEO-14 Ficha de esquema', path: '/mdm/geography/code-schemes/UBIGEO-INEI', ready: (p) => p.getByRole('region', { name: 'Datos del esquema' }) },
  { name: 'P-GEO-15 Fuentes y licencias', path: '/mdm/geography/sources', ready: (p) => p.getByRole('link', { name: 'UNECE' }) },
  { name: 'Comunicación y red, fuera del menú (D-053, D-062)', path: '/mdm/settings/communication', ready: (p) => p.getByRole('button', { name: 'Probar conexión' }) },
  { name: 'P-GEO-15 Ficha de fuente', path: '/mdm/geography/sources/ORG', ready: (p) => p.getByRole('region', { name: 'Licencia' }) },
];

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`MDM: axe, esquema ${scheme}`, () => {
    test.use({ colorScheme: scheme, session: { user: 'rosa.medina' } });

    for (const view of VIEWS) {
      test(`${view.name} sin violaciones WCAG 2.2 AA`, async ({ page }) => {
        await page.goto(view.path);
        await expect(view.ready(page)).toBeVisible();
        await page.waitForLoadState('networkidle');
        expect(await axeViolations(page)).toEqual([]);
      });
    }

    test('P-MDM-04 con «Nuevo tipo de rol» abierto y un error de campo sin violaciones', async ({ page }) => {
      await page.goto('/mdm/role-types');
      await expect(page.getByText('CONSIGNEE', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Nuevo tipo de rol' }).click();
      const dialog = page.getByRole('dialog', { name: 'Nuevo tipo de rol' });
      await dialog.getByRole('button', { name: 'Crear' }).click();
      await expect(dialog.getByRole('link', { name: 'Escribe un código.' })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });

    test('P-MDM-03 con la empresa de un rol elegida con el teclado y un solape sin violaciones (G-736)', async ({ page }) => {
      await page.goto('/mdm/business-partners/new');
      await page.getByRole('button', { name: 'Agregar un rol' }).click();
      await page.getByRole('group', { name: 'Rol 1' }).getByRole('combobox', { name: 'Tipo de rol (obligatorio)' }).selectOption({ label: 'Cliente' });
      await page.getByRole('button', { name: 'Agregar otro rol' }).click();
      const second = page.getByRole('group', { name: 'Rol 2' });
      const type = second.getByRole('combobox', { name: 'Tipo de rol (obligatorio)' });
      await expect(type).toBeFocused();
      await type.selectOption({ label: 'Cliente' });
      const company = second.getByRole('combobox', { name: 'Para qué empresa del grupo' });
      await expect(company).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(company).toBeFocused();
      await company.selectOption({ index: 1 });
      await page.getByRole('button', { name: 'Registrar' }).click();
      await expect(page.getByRole('link', { name: /Se cruza con el rol Cliente/ })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });

    test('«Editar» un sitio con el punto de otra dirección: se conserva como manual con el teclado, sin violaciones (G-793)', async ({ page }) => {
      await page.goto('/mdm/sites?q=ALM-LURIN');
      await page.getByRole('button', { name: 'Más acciones de ALM-LURIN' }).click();
      await page.getByRole('menuitem', { name: 'Editar' }).click();
      const sheet = page.getByRole('dialog', { name: 'Editar ALM-LURIN' });
      await sheet.getByRole('button', { name: 'Proponer punto desde la dirección' }).click();
      await sheet.getByRole('button', { name: /^Usar / }).first().click();
      await sheet.getByRole('textbox', { name: 'Dirección', exact: true }).fill('Antigua Panamericana Sur km 41');
      const keep = sheet.getByRole('button', { name: 'Conservar como manual' });
      await expect(keep).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
      await keep.press('Enter');
      await expect(sheet.getByRole('textbox', { name: 'Latitud' })).toBeFocused();
      await expect(sheet.getByText(/El punto se guardará como manual/)).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });

    test('P-MDM-06 con «Nuevo tipo de documento» abierto y errores de campo sin violaciones', async ({ page }) => {
      await page.goto('/mdm/document-types');
      await expect(page.getByText('PE-RUC', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Nuevo tipo de documento' }).click();
      const dialog = page.getByRole('dialog', { name: 'Nuevo tipo de documento' });
      await dialog.getByRole('button', { name: 'Crear' }).click();
      await expect(dialog.getByRole('link', { name: 'Escribe un código.' })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });

    test('D-MDM-05 en un país sin escalera: ciudad y región «sin catálogo», con el país ordenado y sin violaciones', async ({ page }) => {
      await page.goto(recordPath('establishments'));
      await expect(page.getByText('CALLAO · Sede Callao').first()).toBeVisible();
      await page.getByRole('button', { name: 'Abrir establecimiento' }).click();
      const dialog = page.getByRole('dialog', { name: 'Abrir establecimiento' });
      // D-1056: el país es de solo lectura; «Cambiar país» abre la lista de Geografía.
      await dialog.getByRole('button', { name: 'Cambiar país' }).click();
      const country = dialog.getByRole('combobox', { name: 'País (obligatorio)' });
      await expect(country).toBeFocused();
      // G-780: Perú primero y el resto por nombre en español.
      await country.click();
      const list = page.locator(`[id="${(await country.getAttribute('aria-controls')) ?? ''}"]`);
      await expect(list.getByRole('option', { name: 'Perú' })).toBeVisible();
      const countries = await list.getByRole('option').allTextContents();
      expect(countries[0]).toBe('Perú');
      expect(countries.slice(1)).toEqual([...countries.slice(1)].sort((a, b) => a.localeCompare(b, 'es')));
      await list.getByRole('option', { name: 'Chile' }).click();
      // O8: sin escalera declarada, no se exige lugar y se escribe ciudad y región en texto libre.
      await expect(dialog.getByText(/aún no tiene niveles territoriales cargados/)).toBeVisible();
      await dialog.getByRole('textbox', { name: 'Región (sin catálogo)' }).fill('Región Metropolitana');
      await dialog.getByRole('textbox', { name: 'Ciudad (sin catálogo)' }).fill('Santiago');
      await dialog.getByRole('button', { name: 'Abrir' }).click();
      await expect(dialog.getByRole('link', { name: 'Escribe el nombre del establecimiento.' })).toBeVisible();
      await expect(dialog.getByRole('link', { name: 'Elige el departamento, la provincia y el distrito.' })).toBeHidden();
      expect(await axeViolations(page)).toEqual([]);
    });

    test('P-GEO-03 con «Corregir nombre» abierto y un error de campo sin violaciones (G-779)', async ({ page }) => {
      await page.goto(`/mdm/geography/places/${LIMA_PROVINCE_ID}`);
      await page.getByRole('button', { name: 'Corregir nombre' }).click();
      const dialog = page.getByRole('dialog', { name: /Corregir el nombre de/ });
      await dialog.getByRole('button', { name: 'Guardar' }).click();
      await expect(dialog.getByRole('link', { name: 'El nombre es el mismo que ya tiene el lugar. Cámbialo o cancela.' })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });

    test('P-GEO-03 con «Fijar punto de referencia» abierto y errores de campo sin violaciones (G-779)', async ({ page }) => {
      await page.goto(`/mdm/geography/places/${MIRAFLORES_ID}`);
      await page.getByRole('button', { name: 'Fijar punto de referencia' }).click();
      const dialog = page.getByRole('dialog', { name: 'Punto de referencia de Miraflores' });
      await dialog.getByRole('textbox', { name: /Latitud/ }).fill('95');
      await dialog.getByRole('button', { name: 'Guardar punto' }).click();
      await expect(dialog.getByRole('link', { name: /Escribe la latitud en grados decimales/ })).toBeVisible();
      await expect(dialog.getByRole('link', { name: 'Elige qué tan exacto es el punto.' })).toBeVisible();
      expect(await axeViolations(page)).toEqual([]);
    });

    test.describe('lo que exige aprobar en Geografía (D-116)', () => {
      test.use({ session: { user: 'jorge.paredes' } });

      test('P-GEO-15 con «Cambiar licencia» abierto y errores de campo sin violaciones (AC-GEO-32)', async ({ page }) => {
        await page.goto('/mdm/geography/sources/SERPOST');
        await page.getByRole('button', { name: 'Cambiar licencia' }).click();
        const dialog = page.getByRole('dialog', { name: 'Cambiar la licencia de SERPOST' });
        await dialog.getByRole('combobox', { name: /Redistribución/ }).selectOption({ label: 'Redistribuible' });
        await dialog.getByRole('button', { name: 'Guardar' }).click();
        await expect(dialog.getByRole('link', { name: 'Para una fuente redistribuible, indica dónde consta la confirmación.' })).toBeVisible();
        expect(await axeViolations(page)).toEqual([]);
      });

      test('P-GEO-14 con «Nuevo esquema» abierto y errores de campo sin violaciones (AC-GEO-32)', async ({ page }) => {
        await page.goto('/mdm/geography/code-schemes');
        await expect(page.getByRole('link', { name: 'UBIGEO-INEI' })).toBeVisible();
        await page.getByRole('button', { name: 'Nuevo esquema' }).click();
        const dialog = page.getByRole('dialog', { name: 'Nuevo esquema de código' });
        await dialog.getByRole('button', { name: 'Crear' }).click();
        await expect(dialog.getByRole('link', { name: 'Escribe un código.' })).toBeVisible();
        expect(await axeViolations(page)).toEqual([]);
      });

      test('P-GEO-03 con «Mover de lugar superior» abierto y un error de campo sin violaciones (G-779)', async ({ page }) => {
        await page.goto(`/mdm/geography/places/${MIRAFLORES_ID}`);
        await page.getByRole('button', { name: 'Mover de lugar superior' }).click();
        const dialog = page.getByRole('dialog', { name: 'Mover Miraflores a otro lugar superior' });
        await dialog.getByRole('button', { name: 'Mover' }).click();
        await expect(dialog.getByRole('link', { name: 'Elige el nuevo lugar superior de la lista.' })).toBeVisible();
        expect(await axeViolations(page)).toEqual([]);
      });

      test('P-GEO-02 con «Cambiar escalera territorial» abierto y un error de campo sin violaciones (G-779)', async ({ page }) => {
        await page.goto('/mdm/geography/countries/PE');
        await page.getByRole('button', { name: 'Cambiar escalera territorial' }).click();
        const dialog = page.getByRole('dialog', { name: 'Cambiar la escalera territorial de Perú' });
        await dialog.getByRole('group', { name: 'Nivel ADM1' }).getByRole('textbox', { name: /Nombre local/ }).fill('');
        await dialog.getByRole('button', { name: 'Guardar cambios' }).click();
        await expect(dialog.getByRole('link', { name: 'Escribe el nombre local del nivel.' })).toBeVisible();
        expect(await axeViolations(page)).toEqual([]);
      });
    });

    test('P-MDM-01 con VARIOS roles elegidos y el menú del chip abierto sin violaciones (O25)', async ({ page }) => {
      await page.goto('/mdm/business-partners?role=CARRIER&role=CUSTOMER');
      const chip = page.getByRole('button', { name: 'Rol: Transportista y Cliente' });
      await expect(chip).toBeVisible();
      await chip.click();
      const group = page.getByRole('group', { name: 'Rol' });
      await expect(group.getByRole('checkbox', { name: 'Transportista' })).toBeChecked();
      await expect(group.getByRole('checkbox', { name: 'Cliente' })).toBeChecked();
      await page.waitForLoadState('networkidle');
      expect(await axeViolations(page)).toEqual([]);
      // Con el teclado: Escape cierra el menú y devuelve el foco al chip.
      await page.keyboard.press('Escape');
      await expect(chip).toBeFocused();
    });

    test('P-MDM-01 «Opciones de búsqueda» con el selector de varios roles abierto sin violaciones (O25)', async ({ page }) => {
      await page.goto('/mdm/business-partners');
      await page.getByRole('button', { name: 'Opciones de búsqueda' }).click();
      const dialog = page.getByRole('dialog', { name: 'Opciones de búsqueda' });
      await dialog.getByRole('button', { name: /Roles vigentes/ }).click();
      await dialog.getByRole('checkbox', { name: 'Transportista' }).check();
      await dialog.getByRole('checkbox', { name: 'Cliente' }).check();
      expect(await axeViolations(page)).toEqual([]);
    });

    test('D-MDM-06 con el buscador abierto sin violaciones', async ({ page }) => {
      await page.goto(recordPath('relationships'));
      await page.getByRole('button', { name: 'Nueva relación' }).click();
      const dialog = page.getByRole('dialog', { name: 'Nueva relación' });
      await dialog.getByRole('combobox', { name: 'Tipo de relación (obligatorio)' }).selectOption({ label: 'Matriz de' });
      const field = dialog.getByRole('combobox', { name: 'Otro socio de negocio (obligatorio)' });
      // G-790: «Matriz de» exige INTERNAL_COMPANY en el otro socio de negocio; el buscador solo ofrece los que lo tienen.
      // Solo ORG, ORG TRANSPORTES y UNILOG lo tienen (D-962, enmienda del 2026-11-06).
      await field.fill('unilog');
      await expect(dialog.getByRole('option', { name: 'UNILOG · UNILOG S.A.C.' })).toBeVisible();
      await field.press('ArrowDown');
      expect(await axeViolations(page)).toEqual([]);
      // Escape cierra la lista, no el diálogo.
      await field.press('Escape');
      await expect(field).toHaveAttribute('aria-expanded', 'false');
      await expect(dialog).toBeVisible();
    });
  });
}
