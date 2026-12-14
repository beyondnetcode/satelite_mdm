import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

const ANALYST = 'ANALISTA_DATOS_MAESTROS';

async function open(path: string, count: RegExp, options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path, ...options });
  await screen.findByRole('heading', { level: 1, name: 'Tipos de carga' });
  await screen.findByText(count);
  return rendered;
}

function rowOf(code: string, name: RegExp): HTMLElement {
  const row = within(screen.getByRole('table', { name }))
    .getAllByRole('row')
    .find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

/** «Tipos de carga» (API-MDM-005 0.7.0 §3.10 y §3.11, propuesta; UX-MDM-005 US-CEX-032 a 035). */
describe('Tipos de carga: pestañas en la dirección', () => {
  it('/mdm/tipos-de-carga lleva a «Tipos de producto», con la carga inicial y la ayuda de las marcas', async () => {
    await open('/mdm/tipos-de-carga', /^3 tipos de producto$/);
    expect(screen.getByRole('tab', { name: 'Tipos de producto' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText(/se indica en la carga, no en el tipo/)).toBeInTheDocument();
    expect(within(rowOf('SECO', /^Tipos de producto,/)).getByText('Activo')).toBeInTheDocument();
  });

  it('«Tipos de embarque» muestra la modalidad de cada uno', async () => {
    await open('/mdm/tipos-de-carga/embarques', /^7 tipos de embarque$/);
    expect(within(screen.getByRole('table', { name: /^Tipos de embarque,/ })).getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Código',
      'Nombre',
      'Modalidad',
      'Estado',
      'Acciones',
    ]);
    expect(within(rowOf('CONS-AEREO', /^Tipos de embarque,/)).getAllByText('Consolidado aéreo').length).toBeGreaterThan(0);
  });
});

describe('Tipos de carga: altas', () => {
  it('el tipo de embarque exige la modalidad y nace «Sin activar»', async () => {
    const { user } = await open('/mdm/tipos-de-carga/embarques', /^7 tipos de embarque$/, { role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo de embarque' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de embarque' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'lcl-fcl');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'LCL/FCL');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    const modality = within(dialog).getByRole('combobox', { name: 'Modalidad (obligatorio)' });
    await waitFor(() => expect(modality).toHaveAccessibleDescription(/Elige la modalidad\./));
    await user.selectOptions(modality, 'LCL_FCL');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Tipo de embarque LCL-FCL creado/)).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('LCL-FCL', /^Tipos de embarque,/)).getByText('Sin activar')).toBeInTheDocument());
  });

  it('el tipo de producto se crea con código y nombre', async () => {
    const { user } = await open('/mdm/tipos-de-carga/productos', /^3 tipos de producto$/, { role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo de producto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de producto' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'granel');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Granel');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText(/Tipo de producto GRANEL creado/)).toBeInTheDocument();
  });
});

describe('D-1062: «Activo» y periodo en los tipos de carga', () => {
  it('alta de un tipo de producto con «Activo»: una sola llamada y el aviso dice que quedó activo', async () => {
    const { user } = await open('/mdm/tipos-de-carga', /^\d+ tipos? de producto$/, { role: ANALYST });
    await user.click(screen.getByRole('button', { name: 'Nuevo tipo de producto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo tipo de producto' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'granel');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Granel');
    expect(within(dialog).getByRole('switch', { name: 'Definir periodo de vigencia' })).toHaveAttribute('aria-checked', 'false');
    await user.click(within(dialog).getByRole('switch', { name: 'Activo' }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByText('GRANEL guardado y activado.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('GRANEL', /^Tipos de producto,/)).getByText('Activo')).toBeInTheDocument());
  });
});
