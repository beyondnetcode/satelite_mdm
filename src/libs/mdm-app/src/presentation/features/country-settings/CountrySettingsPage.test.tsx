import { MdmMockStore } from '@mdm/mock';
import { screen, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

const PATH = '/mdm/configuracion-regional';
const rowOf = async (country: string) => {
  const row = (await screen.findByRole('cell', { name: country })).closest('tr');
  if (row === null) throw new Error(`Sin fila de ${country}`);
  return within(row);
};

describe('Configuración regional por país (API-MDM-006, D-070)', () => {
  it('muestra moneda, zona, medidas y cómo se escriben; quien consulta no la cambia', async () => {
    renderMdm({ path: PATH, role: 'CONSULTOR' });
    const row = await rowOf('Estados Unidos');
    expect(row.getByText('USD')).toBeInTheDocument();
    expect(row.getByText('America/New_York y 6 más')).toBeInTheDocument();
    expect(row.getByText('Imperial (lb, mi, ft³)')).toBeInTheDocument();
    expect(row.getByText(/\$1,234,567\.89/)).toBeInTheDocument();
    expect(row.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agregar país' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('la ficha del país en Geografía ya no la lleva, y quien aprueba lugares no la cambia por eso', async () => {
    const geography = renderMdm({ path: '/mdm/geografia/paises/EC', role: 'RESPONSABLE_MDM' });
    await screen.findByRole('heading', { level: 1, name: /Ecuador/ });
    expect(screen.queryByText('Configuración regional', { selector: 'h2' })).not.toBeInTheDocument();
    geography.unmount();
    renderMdm({ path: PATH, role: 'RESPONSABLE_GEOGRAFIA' });
    expect((await rowOf('Ecuador')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('cambia la moneda principal y queda guardada con su versión', async () => {
    const store = new MdmMockStore();
    const { user } = renderMdm({ path: PATH, role: 'RESPONSABLE_MDM', store });
    await user.click((await rowOf('Ecuador')).getByRole('button', { name: /EC/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Configuración regional de Ecuador' });
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /^Moneda principal/ }), 'EUR');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Configuración regional de «Ecuador» guardada.')).toBeInTheDocument();
    expect(store.countrySettings.get('EC')).toMatchObject({ currencyCodes: ['EUR'], version: 2 });
  });

  it('agrega un país que Geografía no tiene cargado: solo hace falta su código ISO', async () => {
    const store = new MdmMockStore();
    expect(store.geoCountries.has('MX')).toBe(false);
    const { user } = renderMdm({ path: PATH, role: 'RESPONSABLE_MDM', store });
    await rowOf('Ecuador');
    await user.click(screen.getByRole('button', { name: 'Agregar país' }));
    const sheet = await screen.findByRole('dialog', { name: 'Agregar país' });
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect((await within(sheet).findAllByText('Elige el país.')).length).toBeGreaterThan(0);
    const country = within(sheet).getByRole('combobox', { name: /^País/ });
    expect(within(country).queryByRole('option', { name: 'Ecuador (EC)' })).not.toBeInTheDocument();
    await user.selectOptions(country, 'MX');
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /^Moneda principal/ }), 'MXN');
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /^Zona horaria principal/ }), 'America/Mexico_City');
    await user.type(within(sheet).getByRole('textbox', { name: /^Formato regional/ }), 'es-MX');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Configuración regional de «México» guardada.')).toBeInTheDocument();
    expect(store.countrySettings.get('MX')).toMatchObject({ currencyCodes: ['MXN'], version: 1 });
  });

  it('si otra persona la cambió antes, avisa y conserva lo escrito', async () => {
    const store = new MdmMockStore();
    const { user } = renderMdm({ path: PATH, role: 'RESPONSABLE_MDM', store });
    await user.click((await rowOf('Ecuador')).getByRole('button', { name: /EC/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Configuración regional de Ecuador' });
    const format = within(sheet).getByRole('textbox', { name: /^Formato regional/ });
    await user.clear(format);
    await user.type(format, 'es-419');
    const current = store.countrySettings.get('EC');
    if (current !== undefined) store.countrySettings.set('EC', { ...current, version: 5 });
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await user.click(within(await within(sheet).findByRole('alert')).getByRole('button', { name: 'Recargar y revisar' }));
    expect(format).toHaveValue('es-419');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Configuración regional de «Ecuador» guardada.')).toBeInTheDocument();
    expect(store.countrySettings.get('EC')).toMatchObject({ formatLocale: 'es-419', version: 6 });
  });
});
