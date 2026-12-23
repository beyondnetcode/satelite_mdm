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

const section = () => screen.findByRole('region', { name: 'Configuración regional' });

describe('Configuración regional en la ficha del país (D-068)', () => {
  it('muestra moneda, zona, medidas y cómo se escriben', async () => {
    renderMdm({ path: '/mdm/geografia/paises/US', role: 'CONSULTOR' });
    const region = await section();
    expect(await within(region).findByText('Dólar estadounidense (USD)')).toBeInTheDocument();
    expect(within(region).getByText('Imperial (lb, mi, ft³)')).toBeInTheDocument();
    expect(within(region).getByText(/\$1,234,567\.89/)).toBeInTheDocument();
    expect(within(region).queryByRole('button')).not.toBeInTheDocument();
  });

  it('quien aprueba cambia la moneda principal y queda guardada con su versión', async () => {
    const store = new MdmMockStore();
    const { user } = renderMdm({ path: '/mdm/geografia/paises/EC', role: 'RESPONSABLE_MDM', store });
    await user.click(await within(await section()).findByRole('button', { name: 'Cambiar configuración regional' }));
    const sheet = await screen.findByRole('dialog', { name: 'Configuración regional de Ecuador' });
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /^Moneda principal/ }), 'EUR');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Configuración regional de «Ecuador» guardada.')).toBeInTheDocument();
    expect(store.geoCountries.get('EC')?.region).toMatchObject({ currencyCodes: ['EUR'], version: 2 });
  });

  it('si otra persona lo cambió antes, avisa y conserva lo escrito', async () => {
    const store = new MdmMockStore();
    const { user } = renderMdm({ path: '/mdm/geografia/paises/EC', role: 'RESPONSABLE_MDM', store });
    await user.click(await within(await section()).findByRole('button', { name: 'Cambiar configuración regional' }));
    const sheet = await screen.findByRole('dialog', { name: 'Configuración regional de Ecuador' });
    const format = within(sheet).getByRole('textbox', { name: /^Formato regional/ });
    await user.clear(format);
    await user.type(format, 'es-419');
    const country = store.geoCountries.get('EC');
    if (country !== undefined && country.region !== null) country.region = { ...country.region, version: 5 };
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await user.click(within(await within(sheet).findByRole('alert')).getByRole('button', { name: 'Recargar y revisar' }));
    expect(format).toHaveValue('es-419');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Configuración regional de «Ecuador» guardada.')).toBeInTheDocument();
    expect(store.geoCountries.get('EC')?.region).toMatchObject({ formatLocale: 'es-419', version: 6 });
  });
});
