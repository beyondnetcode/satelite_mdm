import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/*
 * Sucesiones, zonas postales y nombres (API-MDM-003 0.20.0, D-079) contra el simulador del contrato. La semilla trae una fusión propuesta
 * por otra persona: La Victoria se une a San Borja.
 */

const OWNER = 'RESPONSABLE_MDM';
const SUCCESSION = '/mdm/geografia/sucesiones/5a6b7c8d-9e0f-4a1b-8c2d-3e4f5a6b7c8d';
const MIRAFLORES = '/mdm/geografia/lugares/90000000-0000-4000-8000-000000000004';

type User = ReturnType<typeof renderMdm>['user'];

const addresses = (store: MdmMockStore): string =>
  JSON.stringify([[...store.parties.values()].map((party) => party.establishments.map((site) => site.address)), [...store.siteLocations.values()].map((site) => site.geoPlaceId)]);

async function pick(user: User, field: RegExp, search: string, option: RegExp): Promise<void> {
  await user.type(await screen.findByRole('combobox', { name: field }), search);
  await user.click(await screen.findByRole('option', { name: option }));
}

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

describe('sucesiones', () => {
  it('se llega desde Geografía y abre con las que esperan decisión', async () => {
    const { user } = renderMdm({ path: '/mdm/geografia', role: OWNER });
    await user.click(await screen.findByRole('link', { name: 'Sucesiones' }));
    expect(await screen.findByRole('link', { name: 'Fusión' })).toHaveAttribute('href', SUCCESSION);
  });

  it('aprobar una fusión lista las direcciones afectadas, no cambia ninguna y deja decidir sobre ellas', async () => {
    const store = new MdmMockStore();
    const before = addresses(store);
    const { user } = renderMdm({ path: SUCCESSION, role: OWNER, store });
    await screen.findByRole('table', { name: 'Direcciones afectadas' });
    expect(screen.queryByRole('button', { name: /^Decidir/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Aprobar' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/2 direcciones tuyas usan.*ninguna cambiará sola/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar' }));
    expect((await screen.findAllByText('Aprobada')).length).toBeGreaterThan(0);
    const [decide] = await screen.findAllByRole('button', { name: /^Decidir/ });
    if (decide === undefined) throw new Error('Debe haber direcciones por decidir');
    await user.click(decide);
    const decision = await screen.findByRole('dialog');
    expect(within(decision).getByRole('radio', { name: 'Pasarla a San Borja' })).toBeChecked();
    await user.click(within(decision).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByRole('cell', { name: /Pasa a otro lugar/ })).toBeInTheDocument();
    expect(addresses(store)).toBe(before);
  });

  it('rechazar pide el motivo, y quien la propuso no la decide', async () => {
    const { user, unmount } = renderMdm({ path: SUCCESSION, role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }));
    expect(await within(dialog).findByText('Escribe el motivo del rechazo.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: /Motivo/ }), 'La norma no salió');
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }));
    expect((await screen.findAllByText('Rechazada')).length).toBeGreaterThan(0);
    unmount();

    renderMdm({ path: SUCCESSION, role: OWNER, user: { id: 'rosa.medina', fullName: 'Rosa Medina' } });
    expect(await screen.findByText('La propusiste tú: debe decidirla otra persona.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprobar' })).not.toBeInTheDocument();
  });

  it('proponer una fusión pide cuál queda y abre su ficha', async () => {
    const { user } = renderMdm({ path: '/mdm/geografia/sucesiones', role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Proponer sucesión' }));
    const submit = await screen.findByRole('button', { name: 'Proponer' });
    await user.click(submit);
    expect((await screen.findAllByText('Escribe la norma que aprueba el cambio.')).length).toBeGreaterThan(0);
    await pick(user, /Lugares que se unen/, 'Surquillo', /^Surquillo/);
    await pick(user, /Lugares que se unen/, 'Miraflores', /^Miraflores › Lima › Lima/);
    await user.click(await screen.findByRole('radio', { name: /^Miraflores/ }));
    await user.type(screen.getByRole('textbox', { name: /Norma que lo aprueba/ }), 'Ley de prueba');
    await user.type(screen.getByRole('textbox', { name: /Rige desde/ }), '01/02/2027');
    await user.click(submit);
    expect(await screen.findByRole('heading', { level: 1, name: 'Fusión · Ley de prueba' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Surquillo' })).toBeInTheDocument();
    expect(screen.getByText('La propusiste tú: debe decidirla otra persona.')).toBeInTheDocument();
  });

  it('quien solo consulta no propone ni decide', async () => {
    renderMdm({ path: SUCCESSION, role: 'CONSULTOR' });
    expect(await screen.findByRole('heading', { level: 2, name: 'Direcciones afectadas' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Aprobar|Rechazar|Decidir/ })).not.toBeInTheDocument();
  });
});

describe('nombres de un lugar', () => {
  it('se agrega uno y se vence; el oficial no ofrece vencerlo', async () => {
    const { user } = renderMdm({ path: MIRAFLORES, role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Agregar nombre' }));
    await user.type(await screen.findByRole('textbox', { name: /^Nombre/ }), 'Miraflores de Lima');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    const expire = await screen.findByRole('button', { name: 'Vencer Miraflores de Lima' });
    expect(screen.queryByRole('button', { name: 'Vencer Miraflores' })).not.toBeInTheDocument();
    await user.click(expire);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Vencer' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Vencer Miraflores de Lima' })).not.toBeInTheDocument());
    expect(screen.getByText('Miraflores de Lima')).toBeInTheDocument();
  });
});

describe('zonas postales', () => {
  it('se elige el país, se registra una y se le cambian los lugares', async () => {
    const { user } = renderMdm({ path: '/mdm/geografia/zonas-postales', role: OWNER });
    expect(await screen.findByText('Elige un país para ver sus zonas postales')).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Perú' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'País' }), 'PE');
    expect(await screen.findByText('15074')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Registrar zona postal' }));
    const sheet = await screen.findByRole('dialog');
    await user.type(within(sheet).getByRole('textbox', { name: /Código postal/ }), '15047');
    await pick(user, /Lugares que cubre/, 'Surquillo', /^Surquillo/);
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    const edit = await screen.findByRole('button', { name: 'Cambiar los lugares de 15047' });
    await user.click(edit);
    await user.click(await screen.findByRole('button', { name: 'Quitar Surquillo' }));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Sin lugares')).toBeInTheDocument();
  });

  it('un código con otra forma dice por qué no se guarda', async () => {
    const { user } = renderMdm({ path: '/mdm/geografia/zonas-postales?pais=PE', role: OWNER });
    await user.click(await screen.findByRole('button', { name: 'Registrar zona postal' }));
    await user.type(await screen.findByRole('textbox', { name: /Código postal/ }), 'ABC');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('El código postal no tiene la forma que usa el país.')).toBeInTheDocument();
  });
});
