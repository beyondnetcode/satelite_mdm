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
  ['/mdm/socios-de-negocio', 'Socios de negocio', 'Buscar por código, razón social, nombre o identificador'],
  ['/mdm/servicios', 'Servicios', 'Buscar por código o nombre'],
  ['/mdm/geografia', 'Geografía', 'Buscar por ubigeo, UN/LOCODE, código ISO o nombre'],
  ['/mdm/puertos', 'Puertos', 'Buscar por UN/LOCODE o nombre'],
  ['/mdm/inquilinos', 'Inquilinos', 'Buscar por código o nombre'],
  ['/mdm/tipos-de-rol', 'Tipos de rol', LOCAL],
  ['/mdm/tipos-de-relacion', 'Tipos de relación', LOCAL],
  ['/mdm/tipos-de-documento', 'Tipos de documento', LOCAL],
  ['/mdm/tipos-de-contacto', 'Tipos de contacto', LOCAL],
  ['/mdm/unidades-de-negocio', 'Unidades de negocio', LOCAL],
  ['/mdm/sistemas-externos', 'Sistemas', LOCAL],
  ['/mdm/categorias-de-servicio', 'Categorías de servicio', LOCAL],
  ['/mdm/unidades-de-medida', 'Unidades de medida', LOCAL],
  ['/mdm/configuracion-regional', 'Configuración regional', LOCAL],
  ['/mdm/monedas', 'Monedas', LOCAL],
  ['/mdm/afectaciones-igv', 'Afectaciones IGV', LOCAL],
  ['/mdm/detracciones', 'Detracciones', LOCAL],
  ['/mdm/tipos-de-operacion', 'Tipos de operación', LOCAL],
  ['/mdm/tipos-de-operacion/regimenes', 'Tipos de operación', LOCAL],
  ['/mdm/contenedores', 'Contenedores', LOCAL],
  ['/mdm/geografia/esquemas-de-codigo', 'Esquemas de código', LOCAL],
  ['/mdm/geografia/fuentes', 'Fuentes y licencias', 'Buscar por código, autoridad o licencia'],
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
    ['/mdm/tipos-de-rol', 'Tipos de rol', /^Tipos de rol/],
    ['/mdm/puertos?pais=PE', 'Puertos', /^Puertos encontrados/],
    ['/mdm/unidades-de-negocio', 'Unidades de negocio', /^Unidades de negocio/],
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
