import type { MdmRole } from '@mdm/contracts';
import { TABLE_STYLES } from '@suite/ui';
import { WIDTHS } from '@suite/ui/testing';
import { screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../testing/dialog-polyfill.ts';
import { renderMdm } from '../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

const OWNER: MdmRole = 'RESPONSABLE_MDM';
const LOCAL = 'Buscar por código o nombre';

/** Cada listado de MDM con su título y el nombre de su barra (pedido del propietario del 2026-11-05). */
const LISTS: ReadonlyArray<readonly [path: string, title: string, label: string]> = [
  ['/mdm/business-partners', 'Socios de negocio', 'Buscar por código, razón social, nombre o identificador'],
  ['/mdm/services', 'Servicios', 'Buscar por código o nombre'],
  ['/mdm/geography', 'Geografía', 'Buscar por ubigeo, UN/LOCODE, código ISO o nombre'],
  ['/mdm/ports', 'Puertos', 'Buscar por UN/LOCODE o nombre'],
  ['/mdm/role-types', 'Tipos de rol', LOCAL],
  ['/mdm/relationship-types', 'Tipos de relación', LOCAL],
  ['/mdm/document-types', 'Tipos de documento', LOCAL],
  ['/mdm/contact-types', 'Tipos de contacto', LOCAL],
  ['/mdm/business-units', 'Unidades de negocio', LOCAL],
  ['/mdm/external-systems', 'Sistemas', LOCAL],
  ['/mdm/service-categories', 'Categorías de servicio', LOCAL],
  ['/mdm/units-of-measure', 'Unidades de medida', LOCAL],
  ['/mdm/regional-settings', 'Configuración regional', LOCAL],
  ['/mdm/currencies', 'Monedas', LOCAL],
  ['/mdm/tax-affectation-types', 'Afectaciones tributarias', LOCAL],
  ['/mdm/detraction-codes', 'Detracciones', LOCAL],
  ['/mdm/operation-types', 'Tipos de operación', LOCAL],
  ['/mdm/operation-types/regimes', 'Tipos de operación', LOCAL],
  ['/mdm/containers', 'Contenedores', LOCAL],
  ['/mdm/geography/code-schemes', 'Esquemas de código', LOCAL],
  ['/mdm/geography/sources', 'Fuentes y licencias', 'Buscar por código, autoridad o licencia'],
];

describe('Controles estándar de la suite en los listados de MDM', () => {
  it.each(LISTS)('%s: la búsqueda es la SearchBar de la suite, con search view y búsquedas recientes', async (path, title, label) => {
    const { user } = renderMdm({ path, role: OWNER });
    await screen.findByRole('heading', { level: 1, name: title });
    const bar = screen.getByRole('combobox', { name: label });
    // El combobox vive en el `role="search"` de la barra; no queda ningún campo de búsqueda propio ni botón «Buscar».
    expect(bar.closest('[role="search"]')).not.toBeNull();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buscar' })).not.toBeInTheDocument();
    await user.click(bar);
    expect(screen.getByRole('heading', { name: 'Búsquedas recientes' })).toBeVisible();
  });

  it.each(LISTS.filter(([, , label]) => label === LOCAL).slice(0, 3))('%s en compact: la barra abre la search view a pantalla completa', async (path, title, label) => {
    const { user } = renderMdm({ path, role: OWNER, width: WIDTHS.compact });
    await screen.findByRole('heading', { level: 1, name: title });
    await user.click(screen.getByRole('button', { name: new RegExp(`^${label}\\.`) }));
    const dialog = await screen.findByRole('dialog', { name: label });
    expect(within(dialog).getByRole('combobox', { name: label })).toHaveFocus();
  });
});

/** Las clases de una constante de `TABLE_STYLES`, para comprobar que el elemento las lleva todas. */
function classesOf(style: string): readonly string[] {
  return style.split(' ');
}

describe('Tablas de MDM con el estilo plano estándar (decisión del propietario del 2026-11-05)', () => {
  it.each([
    ['/mdm/role-types', 'Tipos de rol', /^Tipos de rol/],
    ['/mdm/ports?country=PE', 'Puertos', /^Puertos encontrados/],
    ['/mdm/business-units', 'Unidades de negocio', /^Unidades de negocio/],
  ])('%s: tabla de TABLE_STYLES, sin marco ni cabecera con fondo', async (path, title, caption) => {
    renderMdm({ path, role: OWNER });
    await screen.findByRole('heading', { level: 1, name: title });
    const table = await screen.findByRole('table', { name: caption });
    const wrapper = table.parentElement;
    expect(wrapper).not.toBeNull();
    expect(wrapper).toHaveClass(...classesOf(TABLE_STYLES.wrapper));
    expect(wrapper).not.toHaveClass('border', 'rounded-md');
    const [header, firstRow] = within(table).getAllByRole('row');
    expect(header).toHaveClass(...classesOf(TABLE_STYLES.headerRow));
    for (const cell of within(header ?? table).getAllByRole('columnheader')) {
      expect(cell).toHaveClass(...classesOf(TABLE_STYLES.headerCell));
      expect(cell).not.toHaveClass('bg-surface-container-low');
    }
    expect(firstRow).toHaveClass(...classesOf(TABLE_STYLES.row));
  });
});
