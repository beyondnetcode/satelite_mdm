import { MdmProblemError, type MdmGateway, type MdmProblem } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chooseOption } from '../../../testing/choose-option.ts';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { openPartySection, partyIdOf, storeWithoutLocation } from '../../../testing/party-fixtures.ts';

// D-1057: la organización guarda su ubicación propia (país y lugar, sin líneas). Se ve y se edita en «Datos generales»,
// da el país de la organización y precarga el país y la cascada de una sede nueva.

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

type User = Awaited<ReturnType<typeof openPartySection>>['user'];

function placeIdOf(store: MdmMockStore, ubigeo: string): string {
  const place = [...store.geoPlaces.values()].find((item) => item.canonicalCode?.schemeCode === 'UBIGEO-INEI' && item.canonicalCode.value === ubigeo);
  if (place === undefined) throw new Error(`No existe el ubigeo ${ubigeo}`);
  return place.id;
}

/** ORG con su ubicación en Miraflores (Lima), sin pasar por el «servidor». */
function storeInMiraflores(): MdmMockStore {
  const store = new MdmMockStore();
  const party = store.parties.get(partyIdOf(store, 'ORG'));
  if (party === undefined) throw new Error('No existe ORG');
  party.location = { countryCode: 'PE', placeId: placeIdOf(store, '150122') };
  return store;
}

function locationSection(): HTMLElement {
  return screen.getByRole('region', { name: 'Ubicación del socio de negocio' });
}

function definition(term: string): HTMLElement {
  const dd = screen.getByText(term, { selector: 'dt' }).nextElementSibling;
  if (!(dd instanceof HTMLElement)) throw new Error(`«${term}» no tiene valor`);
  return dd;
}

async function openLocationDialog(user: User) {
  await user.click(within(locationSection()).getByRole('button', { name: 'Editar ubicación' }));
  const dialog = await screen.findByRole('dialog', { name: 'Editar ubicación' });
  const country = within(dialog).getByRole('combobox', { name: 'País' });
  await waitFor(() => expect(country).toHaveFocus());
  return { dialog, country };
}

/** Elige departamento, provincia y distrito en la cascada (cada lista espera a la anterior). */
async function choosePlace(user: User, scope: HTMLElement, [department, province, district]: readonly [string, string, string]) {
  await user.selectOptions(await within(scope).findByRole('combobox', { name: 'Departamento (obligatorio)' }), department);
  const provinceSelect = within(scope).getByRole('combobox', { name: 'Provincia (obligatorio)' });
  await waitFor(() => expect(provinceSelect).toBeEnabled());
  await user.selectOptions(provinceSelect, province);
  const districtSelect = within(scope).getByRole('combobox', { name: 'Distrito (obligatorio)' });
  await waitFor(() => expect(within(districtSelect).getByRole('option', { name: district })).toBeInTheDocument());
  await user.selectOptions(districtSelect, district);
}

function problem(code: 'address.geo_place.country_mismatch' | 'address.geo_place.required'): MdmProblemError {
  const value: MdmProblem = { title: 'Valor no admisible', detail: null, instance: 'prueba-0422', errors: {}, status: 422, code };
  return new MdmProblemError(value, 'prueba-0422');
}

describe('Datos generales: «Ubicación del socio de negocio» (D-1057)', () => {
  it('con ubicación: bandera, país y ruta; el país del socio de negocio sale de ella', async () => {
    await openPartySection('ORG', { section: 'details', store: storeInMiraflores() });
    const section = locationSection();
    expect(within(section).getByText('Perú · Lima › Lima › Miraflores')).toBeInTheDocument();
    expect(within(section).getByText('🇵🇪')).toHaveAttribute('aria-hidden', 'true');
    const country = definition('País del socio de negocio');
    expect(await within(country).findByText('Perú (PE)')).toBeInTheDocument();
    expect(within(country).getByText('Se toma de la ubicación del socio de negocio.')).toBeInTheDocument();
    // El resumen del domicilio principal se mantiene.
    expect(within(definition('Domicilio principal')).getByRole('link', { name: 'Ver sede' })).toBeInTheDocument();
  });

  it('sin ubicación: «Sin ubicación» con su pista, y el país se deriva del primario vigente', async () => {
    await openPartySection('ORG', { section: 'details', store: storeWithoutLocation('ORG') });
    const section = locationSection();
    expect(within(section).getByText('Sin ubicación')).toBeInTheDocument();
    expect(within(section).getByText(/las sedes nuevas nacerán en ella/)).toBeInTheDocument();
    expect(within(definition('País del socio de negocio')).getByText('Se toma del identificador primario vigente.')).toBeInTheDocument();
  });

  it('la ubicación manda sobre el primario: con Chile, el país del socio de negocio y el del identificador nuevo son Chile', async () => {
    const store = new MdmMockStore();
    const party = store.parties.get(partyIdOf(store, 'ORG'));
    if (party === undefined) throw new Error('No existe ORG');
    party.location = { countryCode: 'CL', placeId: null };
    const { user } = await openPartySection('ORG', { section: 'details', store });
    expect(within(locationSection()).getByText('Chile')).toBeInTheDocument();
    expect(within(locationSection()).getByText(/basta el país/)).toBeInTheDocument();
    expect(await within(definition('País del socio de negocio')).findByText('Chile (CL)')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Identificadores/ }));
    await user.click(await screen.findByRole('button', { name: 'Agregar identificador' }));
    const dialog = screen.getByRole('dialog', { name: 'Agregar identificador' });
    expect(within(dialog).getByRole('combobox', { name: 'País (obligatorio)' })).toHaveValue('CL');
  });

  it('«Editar ubicación» abre con la cascada precargada, guarda otro distrito y el foco vuelve al botón', async () => {
    const { user, store } = await openPartySection('ORG', { section: 'details' });
    const { dialog, country } = await openLocationDialog(user);
    expect(country).toHaveValue('Perú');
    expect(await within(dialog).findByRole('combobox', { name: 'Distrito (obligatorio)' })).toHaveDisplayValue('Callao');
    await choosePlace(user, dialog, ['Lima', 'Lima', 'Miraflores']);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Ubicación actualizada.')).toBeInTheDocument();
    expect(await within(locationSection()).findByText('Perú · Lima › Lima › Miraflores')).toBeInTheDocument();
    await waitFor(() => expect(within(locationSection()).getByRole('button', { name: 'Editar ubicación' })).toHaveFocus());
    expect(store.parties.get(partyIdOf(store, 'ORG'))?.location?.placeId).toBe(placeIdOf(store, '150122'));
  });

  it('sin distrito en Perú no envía: el error va en la cascada y el resumen lo enlaza', async () => {
    const { user } = await openPartySection('ORG', { section: 'details', store: storeWithoutLocation('ORG') });
    const { dialog, country } = await openLocationDialog(user);
    await chooseOption(user, country, 'Perú');
    await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    const link = await within(dialog).findByRole('link', { name: 'Elige el departamento, la provincia y el distrito.' });
    expect(link).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: 'Departamento (obligatorio)' })).toHaveAccessibleDescription(/Elige el departamento/);
  });

  it('un 422 del servidor se pinta en su campo con un texto amable y sin el código técnico', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { renameParty: () => Promise.reject(problem('address.geo_place.country_mismatch')) });
    const { user } = await openPartySection('ORG', { section: 'details', decorateGateway });
    const { dialog, country } = await openLocationDialog(user);
    await within(dialog).findByRole('combobox', { name: 'Distrito (obligatorio)' });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    const text = 'El lugar elegido no es de ese país. Vuelve a elegir el país o el lugar.';
    expect(await within(dialog).findByRole('link', { name: text })).toBeInTheDocument();
    expect(country).toHaveAccessibleDescription(new RegExp(text.slice(0, 30)));
    expect(within(dialog).queryByText(/country_mismatch/)).not.toBeInTheDocument();
  });

  it('el 422 geo_place.required va en la cascada', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { renameParty: () => Promise.reject(problem('address.geo_place.required')) });
    const { user } = await openPartySection('ORG', { section: 'details', decorateGateway });
    const { dialog } = await openLocationDialog(user);
    await within(dialog).findByRole('combobox', { name: 'Distrito (obligatorio)' });
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByRole('link', { name: /la ubicación llega hasta el último nivel/ })).toBeInTheDocument();
  });

  it('«Quitar ubicación» la deja sin ubicación y el país vuelve a derivarse del primario', async () => {
    const { user, store } = await openPartySection('ORG', { section: 'details' });
    const { dialog, country } = await openLocationDialog(user);
    await user.click(within(dialog).getByRole('button', { name: 'Quitar ubicación' }));
    expect(country).toHaveValue('');
    await waitFor(() => expect(country).toHaveFocus());
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Ubicación quitada.')).toBeInTheDocument();
    expect(await within(locationSection()).findByText('Sin ubicación')).toBeInTheDocument();
    expect(store.parties.get(partyIdOf(store, 'ORG'))?.location).toBeNull();
  });
});

describe('D-MDM-05: la sede nueva nace en la ubicación del socio de negocio (D-1057)', () => {
  it('país y cascada vienen precargados; se completan o cambian y «Cambiar país» se mantiene', async () => {
    const { user } = await openPartySection('ORG', { section: 'establishments', store: storeInMiraflores() });
    await user.click(screen.getByRole('button', { name: 'Abrir establecimiento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Abrir establecimiento' });
    expect(await within(dialog).findByText('Perú (PE) · del socio de negocio')).toBeInTheDocument();
    expect(await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' })).toHaveDisplayValue('Lima');
    expect(await within(dialog).findByRole('combobox', { name: 'Provincia (obligatorio)' })).toHaveDisplayValue('Lima');
    const district = await within(dialog).findByRole('combobox', { name: 'Distrito (obligatorio)' });
    await waitFor(() => expect(district).toHaveDisplayValue('Miraflores'));
    await user.selectOptions(district, 'San Isidro');
    expect(district).toHaveDisplayValue('San Isidro');
    expect(within(dialog).getByRole('button', { name: 'Cambiar país' })).toBeInTheDocument();
  });

  it('F-21: la lista de Provincia del Callao ofrece solo provincias, no el lugar de comercio «Puerto del Callao» (PECLL)', async () => {
    const { user } = await openPartySection('ORG', { section: 'establishments', store: storeInMiraflores() });
    await user.click(screen.getByRole('button', { name: 'Abrir establecimiento' }));
    const dialog = await screen.findByRole('dialog', { name: 'Abrir establecimiento' });
    await user.selectOptions(await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' }), 'Callao');
    const province = within(dialog).getByRole('combobox', { name: 'Provincia (obligatorio)' });
    await waitFor(() => expect(within(province).getByRole('option', { name: 'Callao' })).toBeInTheDocument());
    expect(within(province).queryByRole('option', { name: 'Puerto del Callao' })).not.toBeInTheDocument();
  });

  it('al editar una sede existente no se toca nada: conserva su propio lugar', async () => {
    const { user } = await openPartySection('ORG', { section: 'establishments', store: storeInMiraflores() });
    // La sede CALLAO está en el Callao; la organización, en Miraflores: editarla no la mueve.
    await user.click(await screen.findByRole('button', { name: 'Más acciones del establecimiento CALLAO' }));
    await user.click(screen.getByRole('menuitem', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: /CALLAO/ });
    const district = await within(dialog).findByRole('combobox', { name: 'Distrito (obligatorio)' });
    await waitFor(() => expect(district).toHaveDisplayValue('Callao'));
    expect(within(dialog).getByRole('combobox', { name: 'Departamento (obligatorio)' })).toHaveDisplayValue('Callao');
  });
});
