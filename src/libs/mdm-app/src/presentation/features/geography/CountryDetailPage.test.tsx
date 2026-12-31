import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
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

/** Sube la versión del lugar país en el simulador, como si otra persona lo hubiera cambiado. */
function bumpCountry(store: MdmMockStore, alpha2: string): void {
  const placeId = store.geoCountries.get(alpha2)?.placeId;
  const place = placeId === undefined ? undefined : store.geoPlaces.get(placeId);
  if (place !== undefined) place.version += 1;
}

describe('Ficha del país: nombre y estado (US-GEO-024, UX-MDM-002 §5.15)', () => {
  it('muestra el estado en texto; quien aprueba cambia el nombre oficial y el inglés con la versión del país', async () => {
    const { user, store } = renderMdm({ path: '/mdm/geography/countries/CL', role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Chile' })).toBeInTheDocument();
    expect(screen.getByText('Vigente')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cambiar nombre' }));
    const sheet = await screen.findByRole('dialog', { name: 'Cambiar el nombre de Chile' });
    const official = within(sheet).getByRole('textbox', { name: 'Nombre oficial (obligatorio)' });
    await waitFor(() => expect(official).toHaveFocus());
    await user.clear(official);
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await within(sheet).findByRole('link', { name: 'Escribe el nombre oficial del país.' })).toBeInTheDocument();
    await user.type(official, 'República de Chile');
    const english = within(sheet).getByRole('textbox', { name: 'Nombre en inglés (opcional)' });
    await user.clear(english);
    await user.type(english, 'Republic of Chile');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Nombre del país actualizado.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'República de Chile' })).toBeInTheDocument();
    expect(store.geoCountries.get('CL')?.englishName).toBe('Republic of Chile');
    expect(screen.getByText('Republic of Chile')).toHaveAttribute('lang', 'en');
  });

  it('412 al cambiar el nombre: conserva el borrador y guarda tras «Recargar y revisar»', async () => {
    const store = new MdmMockStore();
    const { user } = renderMdm({ path: '/mdm/geography/countries/CL', role: 'RESPONSABLE_MDM', store });
    await screen.findByRole('heading', { level: 1, name: 'Chile' });
    await user.click(screen.getByRole('button', { name: 'Cambiar nombre' }));
    const sheet = await screen.findByRole('dialog', { name: 'Cambiar el nombre de Chile' });
    const official = within(sheet).getByRole('textbox', { name: 'Nombre oficial (obligatorio)' });
    await user.clear(official);
    await user.type(official, 'República de Chile');
    bumpCountry(store, 'CL');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    const alert = await within(sheet).findByRole('alert');
    expect(alert).toHaveTextContent('Otra persona cambió este país mientras editabas. Tus cambios siguen aquí.');
    await user.click(within(alert).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument());
    expect(official).toHaveValue('República de Chile');
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Nombre del país actualizado.')).toBeInTheDocument();
  });

  it('desactivar un país con lugares activos explica el 409; uno sin ellos se desactiva y se reactiva', async () => {
    const { user } = renderMdm({ path: '/mdm/geography/countries/PE', role: 'RESPONSABLE_MDM' });
    await screen.findByRole('heading', { level: 1, name: 'Perú' });
    await user.click(screen.getByRole('button', { name: 'Desactivar país' }));
    const confirm = await screen.findByRole('dialog', { name: '¿Desactivar Perú?' });
    await waitFor(() => expect(within(confirm).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    await user.click(within(confirm).getByRole('button', { name: 'Desactivar país' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('no se puede desactivar');
    await user.click(within(confirm).getByRole('button', { name: 'Cancelar' }));

    // Bolivia: sin salida al mar, no tiene puertos de ejemplo ni otros lugares.
    const bolivia = renderMdm({ path: '/mdm/geography/countries/BO', role: 'RESPONSABLE_MDM' });
    const page = within(bolivia.container);
    await page.findByRole('heading', { level: 1, name: 'Bolivia' });
    await bolivia.user.click(page.getByRole('button', { name: 'Desactivar país' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Bolivia?' });
    await bolivia.user.click(within(dialog).getByRole('button', { name: 'Desactivar país' }));
    expect(await page.findByText('Desactivado')).toBeInTheDocument();
    await bolivia.user.click(page.getByRole('button', { name: 'Reactivar país' }));
    const reactivate = await screen.findByRole('dialog', { name: '¿Reactivar Bolivia?' });
    await bolivia.user.click(within(reactivate).getByRole('button', { name: 'Reactivar país' }));
    expect(await page.findByText('Vigente')).toBeInTheDocument();
  });

  it('quien solo consulta ve el estado pero ninguna acción del país', async () => {
    renderMdm({ path: '/mdm/geography/countries/PE', role: 'CONSULTOR' });
    await screen.findByRole('heading', { level: 1, name: 'Perú' });
    expect(screen.getByText('Vigente')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cambiar nombre' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Desactivar país' })).not.toBeInTheDocument();
  });
});

describe('Ficha del país: códigos disponibles y formato de dirección', () => {
  it('lista los códigos del país y los comunes, con el principal primero, su autoridad y cuántos hay cargados', async () => {
    renderMdm({ path: '/mdm/geography/countries/PE', role: 'CONSULTOR' });
    const list = await screen.findByRole('list', { name: 'Códigos disponibles' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('INEI');
    expect(rows[0]).toHaveTextContent('Código principal');
    expect(list).toHaveTextContent('RENIEC');
    expect(list).toHaveTextContent('Todos los países');
    expect(rows[0]).toHaveTextContent(/códigos? cargados?/);
    // Los de otro país no son suyos.
    expect(list).not.toHaveTextContent('Chile');
  });

  it('dice cómo se escribe una dirección y qué es obligatorio', async () => {
    renderMdm({ path: '/mdm/geography/countries/PE', role: 'CONSULTOR' });
    const section = await screen.findByRole('region', { name: 'Formato de dirección' });
    expect(await within(section).findByText(/^Obligatorio: /)).toBeInTheDocument();
  });
});
