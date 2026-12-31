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

function open() {
  const store = new MdmMockStore();
  const { user } = renderMdm({ path: '/mdm/currencies', role: 'RESPONSABLE_MDM', store });
  return { store, user };
}
type User = ReturnType<typeof open>['user'];

async function choose(user: User, currency: string, action: string): Promise<void> {
  await user.click(await screen.findByRole('button', { name: `Más acciones de la moneda ${currency}` }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('mantenimiento de monedas (RS-05 a RS-08, G-729)', () => {
  it('quien consulta la lista no la cambia, y se le dice por qué', async () => {
    renderMdm({ path: '/mdm/currencies', role: 'CONSULTOR' });
    expect(await screen.findByRole('cell', { name: 'Sol' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Más acciones/ })).not.toBeInTheDocument();
    const add = screen.getByRole('button', { name: 'Nueva moneda' });
    expect(add).toHaveAttribute('aria-disabled', 'true');
    expect(add).toHaveAccessibleDescription(/quien administra la configuración regional/);
  });

  it('da de alta una moneda: valida antes de enviar y la deja en la lista', async () => {
    const { store, user } = open();
    await user.click(await screen.findByRole('button', { name: 'Nueva moneda' }));
    const sheet = await screen.findByRole('dialog', { name: 'Nueva moneda' });
    await user.type(within(sheet).getByRole('textbox', { name: /^Código(?! num)/ }), 'pen');
    await user.type(within(sheet).getByRole('textbox', { name: /^Código numérico/ }), '826');
    await user.click(within(sheet).getByRole('button', { name: 'Crear' }));
    expect((await within(sheet).findAllByText(/Ya existe una moneda con este código/)).length).toBeGreaterThan(0);
    expect(within(sheet).getAllByText('Elige cuántos decimales tiene.').length).toBeGreaterThan(0);

    const code = within(sheet).getByRole('textbox', { name: /^Código(?! num)/ });
    await user.clear(code);
    await user.type(code, 'gbp');
    await user.type(within(sheet).getByRole('textbox', { name: /^Nombre/ }), 'Libra esterlina');
    await user.selectOptions(within(sheet).getByRole('combobox', { name: /^Decimales/ }), '2');
    await user.click(within(sheet).getByRole('button', { name: 'Crear' }));

    expect(await screen.findByText('Moneda GBP creada.')).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: 'Libra esterlina' })).toBeInTheDocument();
    expect(store.currencies.get('GBP')).toEqual({ code: 'GBP', numericCode: '826', name: 'Libra esterlina', minorUnits: 2, isActive: true, version: 1 });
  });

  it('edita el nombre sin poder cambiar el código', async () => {
    const { store, user } = open();
    await choose(user, 'Yen', 'Editar');
    const sheet = await screen.findByRole('dialog', { name: 'Editar la moneda Yen' });
    expect(within(sheet).getByText('Código: JPY. No se puede cambiar.')).toBeInTheDocument();
    const name = within(sheet).getByRole('textbox', { name: /^Nombre/ });
    await user.clear(name);
    await user.type(name, 'Yen japonés');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(store.currencies.get('JPY')).toMatchObject({ name: 'Yen japonés', minorUnits: 0, version: 2 });
  });

  it('si otra persona la cambió antes, avisa y conserva lo escrito', async () => {
    const { store, user } = open();
    await choose(user, 'Yen', 'Editar');
    const sheet = await screen.findByRole('dialog', { name: 'Editar la moneda Yen' });
    const name = within(sheet).getByRole('textbox', { name: /^Nombre/ });
    await user.type(name, ' japonés');
    const current = store.currencies.get('JPY');
    if (current !== undefined) store.currencies.set('JPY', { ...current, version: 5 });
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    await user.click(within(await within(sheet).findByRole('alert')).getByRole('button', { name: 'Recargar y revisar' }));
    expect(name).toHaveValue('Yen japonés');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(store.currencies.get('JPY')).toMatchObject({ name: 'Yen japonés', version: 6 });
  });

  it('desactiva y reactiva una que no usa ningún país', async () => {
    const { store, user } = open();
    await choose(user, 'Yen', 'Desactivar');
    await user.click(within(await screen.findByRole('dialog', { name: '¿Desactivar la moneda Yen?' })).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Moneda Yen desactivada.')).toBeInTheDocument();
    expect(store.currencies.get('JPY')?.isActive).toBe(false);

    await user.click(screen.getByRole('switch', { name: /^Mostrar inactivas/ }));
    await choose(user, 'Yen', 'Reactivar');
    await user.click(within(await screen.findByRole('dialog', { name: '¿Reactivar la moneda Yen?' })).getByRole('button', { name: 'Reactivar' }));
    expect(await screen.findByText('Moneda Yen reactivada.')).toBeInTheDocument();
    expect(store.currencies.get('JPY')).toMatchObject({ isActive: true, version: 3 });
  });

  it('no desactiva la que usa un país, y dice dónde quitarla', async () => {
    const { store, user } = open();
    await choose(user, 'Sol', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar la moneda Sol?' });
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await within(dialog).findByText(/Algún país tiene esta moneda/)).toBeInTheDocument();
    expect(store.currencies.get('PEN')).toMatchObject({ isActive: true, version: 1 });
  });
});
