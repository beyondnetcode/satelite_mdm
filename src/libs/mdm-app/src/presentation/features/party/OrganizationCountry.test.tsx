import { MdmMockStore, UNILOG_TENANT_ID } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chooseOption } from '../../../testing/choose-option.ts';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';
import { fixtureGateway, openPartySection, partyIdOf, storeWithoutLocation } from '../../../testing/party-fixtures.ts';

// D-1056: sin ubicación propia (D-1057), el país de la organización se deriva del identificador primario vigente (P-01,
// D-973). Estos casos quitan la ubicación de la semilla; los de la ubicación están en `OrganizationLocation.test.tsx`.

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

type User = Awaited<ReturnType<typeof openPartySection>>['user'];

/** Da a `code` un primario vigente chileno (CL-RUT) y le quita la ubicación: el país derivado pasa a ser Chile. */
function chileanStore(code: string): MdmMockStore {
  const store = storeWithoutLocation(code);
  const party = store.parties.get(partyIdOf(store, code));
  const primary = party?.identifiers.find((identifier) => identifier.isPrimary && identifier.validTo === null);
  if (primary === undefined) throw new Error(`${code} no tiene primario vigente en la semilla`);
  Object.assign(primary, { countryCode: 'CL', schemeCode: 'CL-RUT', value: '761234567' });
  return store;
}

/** Deja a `code` sin identificadores ni ubicación: no hay de dónde sacar el país. */
function storeWithoutIdentifiers(code: string): MdmMockStore {
  const store = storeWithoutLocation(code);
  const party = store.parties.get(partyIdOf(store, code));
  if (party === undefined) throw new Error(`No existe ${code} en la semilla`);
  party.identifiers.length = 0;
  return store;
}

function definition(term: string): HTMLElement {
  const dt = screen.getByText(term, { selector: 'dt' });
  const dd = dt.nextElementSibling;
  if (!(dd instanceof HTMLElement)) throw new Error(`«${term}» no tiene valor`);
  return dd;
}

async function openSiteForm(user: User) {
  await user.click(screen.getByRole('button', { name: 'Abrir establecimiento' }));
  const dialog = await screen.findByRole('dialog', { name: 'Abrir establecimiento' });
  await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveFocus());
  return dialog;
}

async function changeCountry(user: User, dialog: HTMLElement, country: string) {
  await user.click(within(dialog).getByRole('button', { name: 'Cambiar país' }));
  const select = await within(dialog).findByRole('combobox', { name: 'País (obligatorio)' });
  await waitFor(() => expect(select).toHaveFocus());
  await chooseOption(user, select, country);
  return select;
}

describe('Datos generales: país del socio de negocio y domicilio principal (D-1056)', () => {
  it('muestra el país derivado del primario vigente, con bandera, y el resumen de la sede principal con «Ver sede»', async () => {
    const { user } = await openPartySection('ORG', { section: 'datos', store: storeWithoutLocation('ORG') });
    const country = definition('País del socio de negocio');
    expect(await within(country).findByText('Perú (PE)')).toBeInTheDocument();
    expect(within(country).getByText('🇵🇪')).toHaveAttribute('aria-hidden', 'true');
    expect(within(country).getByText('Se toma del identificador primario vigente.')).toBeInTheDocument();
    const site = definition('Domicilio principal');
    // Resumen sin los niveles territoriales: nombre, líneas y país.
    expect(within(site).queryByText(/Departamento|Provincia|Distrito/)).not.toBeInTheDocument();
    await user.click(within(site).getByRole('link', { name: 'Ver sede' }));
    expect(await screen.findByRole('tab', { name: /Establecimientos/, selected: true })).toBeInTheDocument();
  });

  it('el país sigue al primario vigente: con un RUT chileno, Chile', async () => {
    await openPartySection('ORG', { section: 'datos', store: chileanStore('ORG') });
    expect(await within(definition('País del socio de negocio')).findByText('Chile (CL)')).toBeInTheDocument();
  });

  it('sin identificador primario vigente: «Sin país» y la pista de dónde sale', async () => {
    await openPartySection('ORG', { section: 'datos', store: storeWithoutIdentifiers('ORG') });
    const country = definition('País del socio de negocio');
    expect(within(country).getByText('Sin país')).toBeInTheDocument();
    expect(within(country).getByText(/este socio de negocio no tiene ninguno/)).toBeInTheDocument();
  });
});

describe('D-MDM-02 con el país del socio de negocio (D-1056)', () => {
  it('preselecciona el país del primario vigente, deja el foco en «Esquema» y el país sigue editable', async () => {
    const { user } = await openPartySection('ORG', { section: 'identificadores', store: chileanStore('ORG') });
    await user.click(screen.getByRole('button', { name: 'Agregar identificador' }));
    const dialog = screen.getByRole('dialog', { name: 'Agregar identificador' });
    const scheme = within(dialog).getByRole('combobox', { name: 'Esquema (obligatorio)' });
    await waitFor(() => expect(scheme).toHaveFocus());
    const country = within(dialog).getByRole('combobox', { name: 'País (obligatorio)' });
    expect(country).toHaveValue('CL');
    expect(scheme).toHaveValue('CL-RUT');
    await user.selectOptions(country, 'PE');
    expect(country).toHaveValue('PE');
    expect(scheme).toHaveValue('');
  });
});

describe('D-MDM-05: ubicación con el país del socio de negocio (D-1056)', () => {
  it('el país va primero, viene del socio de negocio y es de solo lectura', async () => {
    const { user } = await openPartySection('ORG', { section: 'establecimientos', store: chileanStore('ORG') });
    const dialog = await openSiteForm(user);
    const location = within(dialog).getByRole('group', { name: 'Ubicación' });
    const country = within(location).getByRole('group', { name: 'País' });
    expect(await within(country).findByText('Chile (CL) · del socio de negocio')).toBeInTheDocument();
    expect(within(country).getByRole('button', { name: 'Cambiar país' })).toHaveAccessibleDescription('Chile (CL) · del socio de negocio');
    // El país precede a las líneas de la dirección.
    const line1 = within(location).getByRole('textbox', { name: 'Dirección (obligatorio)' });
    expect(country.compareDocumentPosition(line1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(dialog).queryByText(/Esta sede está fuera de/)).not.toBeInTheDocument();
  });

  it('«Cambiar país» abre la lista; otro país vacía la cascada y avisa, sin bloquear, que la sede queda fuera', async () => {
    const { user } = await openPartySection('ORG', { section: 'establecimientos', store: storeWithoutLocation('ORG') });
    const dialog = await openSiteForm(user);
    expect(await within(dialog).findByText('Perú (PE) · del socio de negocio')).toBeInTheDocument();
    await user.selectOptions(await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' }), 'Lima');
    const select = await changeCountry(user, dialog, 'Chile');
    const notice = await within(dialog).findByText('Esta sede está fuera de Perú. Revisa el país antes de guardar.');
    expect(notice.closest('[aria-live="polite"]')).not.toBeNull();
    expect(within(dialog).queryByRole('combobox', { name: /Departamento/ })).not.toBeInTheDocument();
    await chooseOption(user, select, 'Perú');
    expect(await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' })).toHaveValue('');
    expect(within(dialog).queryByText(/Esta sede está fuera de/)).not.toBeInTheDocument();
  });

  it('el aviso no bloquea: la sede fuera del país del socio de negocio se abre', async () => {
    const { user, store } = await openPartySection('ORG', { section: 'establecimientos', store: storeWithoutLocation('ORG') });
    const dialog = await openSiteForm(user);
    await changeCountry(user, dialog, 'Chile');
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'santiago');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo (obligatorio)' }), 'Planta');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Oficina Santiago');
    await user.type(within(dialog).getByRole('textbox', { name: 'Dirección (obligatorio)' }), 'Av. Ejemplo 1');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    expect(await screen.findByText('Establecimiento abierto.')).toBeInTheDocument();
    const party = store.parties.get(partyIdOf(store, 'ORG'));
    expect(party?.establishments.find((item) => item.code === 'SANTIAGO')?.address.countryCode).toBe('CL');
  });

  it('sin primario vigente, la sede nace en Perú «por omisión» y no hay aviso de otro país', async () => {
    const { user } = await openPartySection('ORG', { section: 'establecimientos', store: storeWithoutIdentifiers('ORG') });
    const dialog = await openSiteForm(user);
    expect(await within(dialog).findByText('Perú (PE) · por omisión')).toBeInTheDocument();
    await changeCountry(user, dialog, 'Chile');
    expect(within(dialog).queryByText(/Esta sede está fuera de/)).not.toBeInTheDocument();
  });

  it('el Tenant sin país sigue en PE: su sede nace en Perú «por omisión», sin aviso de otro país', async () => {
    const store = new MdmMockStore();
    const api = fixtureGateway(store);
    await api.unlinkTenantOrganization(UNILOG_TENANT_ID, (await api.getTenant(UNILOG_TENANT_ID)).version);
    const { user } = renderMdm({ role: 'RESPONSABLE_MDM', store, path: `/mdm/inquilinos/${UNILOG_TENANT_ID}/sedes` });
    await screen.findByRole('heading', { level: 1, name: 'UNILOG' });
    await user.click(await screen.findByRole('button', { name: 'Abrir sede' }));
    const dialog = await screen.findByRole('dialog', { name: 'Abrir sede' });
    expect(await within(dialog).findByText('Perú (PE) · por omisión')).toBeInTheDocument();
    await changeCountry(user, dialog, 'Chile');
    expect(within(dialog).queryByText(/Esta sede está fuera de/)).not.toBeInTheDocument();
  });
});
