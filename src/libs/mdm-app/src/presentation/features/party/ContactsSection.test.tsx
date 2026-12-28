import { MdmProblemError, type MdmGateway, type MdmRole } from '@mdm/contracts';
import { MdmMockStore, ORG_PARTY_ID } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { openPartySection, type OpenPartyOptions } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

/** La responsable de MDM (`carmen.rios` en las cuentas de prueba) ve y mantiene contactos. */
const OWNER: MdmRole = 'RESPONSABLE_MDM';

const openContacts = (code: string, options: Omit<OpenPartyOptions, 'section'> = {}) => openPartySection(code, { role: OWNER, ...options, section: 'contactos' });

type User = Awaited<ReturnType<typeof openContacts>>['user'];

function table(code = 'ORG'): Promise<HTMLElement> {
  return screen.findByRole('table', { name: new RegExp(`^Contactos de ${code}`) });
}

async function rowOf(name: string): Promise<HTMLElement> {
  const row = (await screen.findByRole('rowheader', { name })).closest('tr');
  if (row === null) throw new Error(`Sin fila para ${name}`);
  return row;
}

async function openAdd(user: User) {
  await user.click(screen.getByRole('button', { name: 'Agregar contacto' }));
  const dialog = await screen.findByRole('dialog', { name: 'Agregar contacto' });
  await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Tipo de contacto (obligatorio)' })).toHaveFocus());
  return dialog;
}

async function chooseRowAction(user: User, name: string, action: 'Editar' | 'Desactivar') {
  await user.click(await screen.findByRole('button', { name: `Más acciones del contacto ${name}` }));
  await user.click(screen.getByRole('menuitem', { name: action }));
}

describe('Ficha: pestaña «Contactos» (API-MDM-002 0.20.0, ADR-0294)', () => {
  it.each<MdmRole>(['CONSULTOR', 'INTEGRADOR_ERP'])('%s no ve la pestaña y la dirección cae a «Datos generales»', async (role) => {
    await openPartySection('ORG', { role, section: 'contactos' });
    const tabs = within(screen.getByRole('tablist', { name: 'Secciones del socio de negocio' }));
    expect(tabs.queryByRole('tab', { name: 'Contactos' })).not.toBeInTheDocument();
    expect(tabs.getByRole('tab', { name: 'Datos generales' })).toHaveAttribute('aria-selected', 'true');
  });

  it.each<MdmRole>(['ANALISTA_DATOS_MAESTROS', 'RESPONSABLE_MDM'])('%s ve la pestaña tras «Establecimientos», con el aviso de dato personal y la tabla', async (role) => {
    await openContacts('ORG', { role });
    const tabs = within(screen.getByRole('tablist', { name: 'Secciones del socio de negocio' })).getAllByRole('tab');
    const labels = tabs.map((tab) => tab.textContent);
    expect(labels.indexOf('Contactos')).toBe(labels.indexOf('Establecimientos (2)') + 1);
    expect(screen.getByText(/Datos personales \(Ley 29733\)/)).toBeInTheDocument();
    const contacts = await table();
    expect(within(contacts).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Tipo',
      'Nombre',
      'Cargo',
      'Correo',
      'Teléfono',
      'Establecimiento',
      'Principal',
      'Estado',
      'Acciones',
    ]);
    const lucia = await rowOf('Lucía Ejemplo Ramos');
    expect(await within(lucia).findByText('Comercial')).toBeInTheDocument();
    expect(within(lucia).getByRole('link', { name: 'comercial@ejemplo.pe' })).toHaveAttribute('href', 'mailto:comercial@ejemplo.pe');
    expect(within(lucia).getByRole('link', { name: '+51900000001' })).toHaveAttribute('href', 'tel:+51900000001');
    expect(within(lucia).getByText('CALLAO · Sede Callao')).toBeInTheDocument();
    expect(within(lucia).getByText('Principal')).toBeInTheDocument();
    expect(within(lucia).getByText('Activo')).toBeInTheDocument();
    // El correo ausente se lee «Sin dato», no un hueco.
    expect(within(await rowOf('Jorge Prueba Salas')).getByText('Sin dato')).toBeInTheDocument();
  });

  it('filtro: los inactivos aparte y sin menú (no se reactivan)', async () => {
    const { user } = await openContacts('ORG');
    await table();
    expect(screen.queryByRole('rowheader', { name: 'Rosa Demostración Vera' })).not.toBeInTheDocument();
    await user.click(within(screen.getByRole('tablist', { name: 'Filtrar contactos' })).getByRole('tab', { name: 'Inactivos' }));
    const rosa = await rowOf('Rosa Demostración Vera');
    expect(within(rosa).getByText('Inactivo')).toBeInTheDocument();
    expect(within(rosa).queryByRole('button', { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it('sin contactos, el estado vacío lo dice', async () => {
    await openContacts('ANDINA-FOODS');
    expect(await screen.findByText('Este socio de negocio no tiene contactos activos.')).toBeInTheDocument();
  });

  it('en compact, tarjetas en lugar de tabla', async () => {
    await openContacts('ORG', { width: WIDTHS.compact });
    const list = await screen.findByRole('list', { name: 'Contactos de ORG' });
    expect(within(list).getByText('Lucía Ejemplo Ramos')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /^Contactos de ORG/ })).not.toBeInTheDocument();
  });

  it('socio de negocio suspendido: «Agregar contacto» deshabilitado con su motivo; editar sigue disponible', async () => {
    const store = new MdmMockStore();
    const party = store.parties.get(ORG_PARTY_ID);
    if (party === undefined) throw new Error('Sin ORG');
    party.status = 'Suspended';
    await openContacts('ORG', { store });
    await table();
    expect(screen.getByRole('button', { name: 'Agregar contacto' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByText('No disponible mientras el socio de negocio esté suspendido.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Más acciones del contacto Lucía Ejemplo Ramos' })).toBeInTheDocument();
  });
});

describe('Agregar, editar y desactivar un contacto', () => {
  it('valida antes de enviar: tipo, nombre y al menos un canal; el teléfono se normaliza a E.164', async () => {
    const { user, store } = await openContacts('ORG');
    await table();
    const dialog = await openAdd(user);
    await user.click(within(dialog).getByRole('button', { name: 'Agregar' }));
    // El resumen recibe el foco y cada enlace lleva a su campo (WCAG 3.3.1).
    expect(await within(dialog).findByRole('link', { name: 'Elige el tipo de contacto.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Escribe el nombre completo.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Escribe un correo o un teléfono: el contacto necesita al menos uno.' })).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de contacto (obligatorio)' }), 'Aduanas');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre completo (obligatorio)' }), 'Persona Nueva Ejemplo');
    await user.type(within(dialog).getByRole('textbox', { name: 'Correo electrónico' }), 'mal-correo');
    await user.tab();
    expect(within(dialog).getByRole('textbox', { name: 'Correo electrónico' })).toHaveAccessibleDescription('Escribe un correo con la forma nombre@empresa.pe.');
    await user.clear(within(dialog).getByRole('textbox', { name: 'Correo electrónico' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Teléfono' }), '+51 999 888 777');
    expect(within(dialog).getByText('Se guardará como +51999888777.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Agregar' }));

    expect(await screen.findByText('Contacto Persona Nueva Ejemplo agregado.')).toBeInTheDocument();
    const saved = [...store.contacts.values()].find((contact) => contact.fullName === 'Persona Nueva Ejemplo');
    expect(saved).toMatchObject({ contactTypeCode: 'CUSTOMS', phone: '+51999888777', email: null, partyId: ORG_PARTY_ID });
    expect(await rowOf('Persona Nueva Ejemplo')).toBeInTheDocument();
  });

  it('principal único por tipo: avisa del principal actual y lo reemplaza solo si se marca', async () => {
    const { user, store } = await openContacts('ORG');
    await table();
    const dialog = await openAdd(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de contacto (obligatorio)' }), 'Comercial');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre completo (obligatorio)' }), 'Nueva Jefa Ejemplo');
    await user.type(within(dialog).getByRole('textbox', { name: 'Correo electrónico' }), 'jefa@ejemplo.pe');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Contacto principal de este tipo' }));
    const replace = await within(dialog).findByRole('checkbox', { name: 'Reemplaza al principal actual' });
    expect(within(dialog).getByText(/El principal actual es Lucía Ejemplo Ramos/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Agregar' }));
    expect(await within(dialog).findAllByText(/Ya hay un contacto principal de este tipo: Lucía Ejemplo Ramos/)).not.toHaveLength(0);
    await user.click(replace);
    await user.click(within(dialog).getByRole('button', { name: 'Agregar' }));
    expect(await screen.findByText('Contacto Nueva Jefa Ejemplo agregado.')).toBeInTheDocument();
    const commercial = [...store.contacts.values()].filter((contact) => contact.contactTypeCode === 'COMMERCIAL' && contact.isPrimary);
    expect(commercial.map((contact) => contact.fullName)).toEqual(['Nueva Jefa Ejemplo']);
  });

  it('409 primary_exists del servidor (otra persona marcó uno) se pinta en «Principal»', async () => {
    const decorate = (base: MdmGateway) =>
      overrideGateway(base, {
        addContact: () =>
          Promise.reject(new MdmProblemError({ title: 'Conflicto', detail: null, instance: 'prueba', errors: {}, status: 409, code: 'party_contact.primary_exists' }, 'prueba')),
      });
    const { user } = await openContacts('ORG', { decorateGateway: decorate });
    await table();
    const dialog = await openAdd(user);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de contacto (obligatorio)' }), 'Aduanas');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre completo (obligatorio)' }), 'Otra Persona');
    await user.type(within(dialog).getByRole('textbox', { name: 'Correo electrónico' }), 'otra@ejemplo.pe');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Contacto principal de este tipo' }));
    await user.click(within(dialog).getByRole('button', { name: 'Agregar' }));
    const checkbox = within(dialog).getByRole('checkbox', { name: 'Contacto principal de este tipo' });
    await waitFor(() => expect(checkbox).toHaveAttribute('aria-invalid', 'true'));
    expect(within(dialog).getAllByText(/Ya hay un contacto principal de este tipo/).length).toBeGreaterThan(0);
  });

  it('editar: reemplaza el contacto con la versión con la que se abrió; 412 ofrece «Recargar y revisar»', async () => {
    const { user, store } = await openContacts('ORG');
    await table();
    await chooseRowAction(user, 'Jorge Prueba Salas', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el contacto Jorge Prueba Salas' });
    const jobTitle = within(dialog).getByRole('textbox', { name: 'Cargo' });
    await user.clear(jobTitle);
    await user.type(jobTitle, 'Jefe de operaciones');
    store.simulateConcurrentEdit(ORG_PARTY_ID);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('button', { name: 'Recargar y revisar' })).not.toBeInTheDocument());
    expect(jobTitle).toHaveValue('Jefe de operaciones');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(await within(await rowOf('Jorge Prueba Salas')).findByText('Jefe de operaciones')).toBeInTheDocument();
  });

  it('desactivar: confirma con el foco en «Cancelar» y el contacto deja los activos', async () => {
    const { user, store } = await openContacts('ORG');
    await table();
    await chooseRowAction(user, 'Lucía Ejemplo Ramos', 'Desactivar');
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar el contacto Lucía Ejemplo Ramos?' });
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus());
    expect(within(dialog).getByText(/No se puede reactivar/)).toBeInTheDocument();
    expect(within(dialog).getByText('Es el contacto principal de su tipo: no se elige otro automáticamente.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Contacto Lucía Ejemplo Ramos desactivado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('rowheader', { name: 'Lucía Ejemplo Ramos' })).not.toBeInTheDocument());
    expect([...store.contacts.values()].find((contact) => contact.fullName === 'Lucía Ejemplo Ramos')?.status).toBe('Inactive');
  });
});

describe('El nombre del contacto abre su hoja (patrón de la suite)', () => {
  it('quien puede editarlo abre la hoja de edición; sin poder editarlo (inactivo), la de detalles sin campos editables', async () => {
    const { user } = await openContacts('ORG');
    await table();
    const name = within(await rowOf('Jorge Prueba Salas')).getByRole('button', { name: 'Jorge Prueba Salas' });
    expect(name).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(name);
    const dialog = await screen.findByRole('dialog', { name: 'Editar el contacto Jorge Prueba Salas' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(async () => expect(within(await rowOf('Jorge Prueba Salas')).getByRole('button', { name: 'Jorge Prueba Salas' })).toHaveFocus());

    await user.click(within(screen.getByRole('tablist', { name: 'Filtrar contactos' })).getByRole('tab', { name: 'Inactivos' }));
    await user.click(within(await rowOf('Rosa Demostración Vera')).getByRole('button', { name: 'Rosa Demostración Vera' }));
    const details = await screen.findByRole('dialog', { name: 'Contacto Rosa Demostración Vera' });
    expect(within(details).getByText('Nombre')).toBeInTheDocument();
    expect(within(details).getByText('Inactivo')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    await user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(async () => expect(within(await rowOf('Rosa Demostración Vera')).getByRole('button', { name: 'Rosa Demostración Vera' })).toHaveFocus());
  });

  it('socio de negocio archivado (solo lectura): el nombre abre la hoja de detalles con los datos de la fila', async () => {
    const store = new MdmMockStore();
    const party = store.parties.get(ORG_PARTY_ID);
    if (party === undefined) throw new Error('Sin ORG');
    party.status = 'Archived';
    const { user } = await openContacts('ORG', { store });
    await user.click(within(await rowOf('Lucía Ejemplo Ramos')).getByRole('button', { name: 'Lucía Ejemplo Ramos' }));
    const details = await screen.findByRole('dialog', { name: 'Contacto Lucía Ejemplo Ramos' });
    expect(within(details).getByRole('link', { name: 'comercial@ejemplo.pe' })).toHaveAttribute('href', 'mailto:comercial@ejemplo.pe');
    expect(within(details).getByText('CALLAO · Sede Callao')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('compact: el nombre de la tarjeta abre la hoja de edición a quien puede editar', async () => {
    const { user } = await openContacts('ORG', { width: WIDTHS.compact });
    const list = await screen.findByRole('list', { name: 'Contactos de ORG' });
    await user.click(within(list).getByRole('button', { name: 'Jorge Prueba Salas' }));
    expect(await screen.findByRole('dialog', { name: 'Editar el contacto Jorge Prueba Salas' })).toBeInTheDocument();
  });
});
