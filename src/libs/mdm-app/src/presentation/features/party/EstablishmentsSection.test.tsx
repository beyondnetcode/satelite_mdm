/* eslint-disable max-lines -- G-1867: 564 líneas al activar el tope de 400 en mdm-app (G-1340); pendiente de partir. */
import { MdmProblemError, type MdmGateway } from '@mdm/contracts';
import { MdmMockStore, ORG_PARTY_ID } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { chooseOption, optionTexts } from '../../../testing/choose-option.ts';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { clearPartyTabs, forbiddenError, openPartySection, partyIdOf, storeWithoutLocation, PARTY_PAGE_PRELOAD_TIMEOUT, preloadPartyPage, type OpenPartyOptions } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});
beforeAll(preloadPartyPage, PARTY_PAGE_PRELOAD_TIMEOUT);

/**
 * Sin almacén propio, la organización se abre sin ubicación (D-1057): la sede nueva nace con la cascada vacía, que es lo
 * que prueban estos casos. La precarga desde la ubicación se prueba en `OrganizationLocation.test.tsx`.
 */
const openEstablishments = (code: string, options: Omit<OpenPartyOptions, 'section'> = {}) =>
  openPartySection(code, { ...options, store: options.store ?? storeWithoutLocation(code), section: 'establecimientos' });

type User = Awaited<ReturnType<typeof openEstablishments>>['user'];

const ADDRESS = { line1: 'Av. Prueba 1', line2: null, geoPlaceId: null, ubigeo: null, department: null, province: null, district: null, postalCode: null, countryCode: 'PE', reference: null };

/** Establecimiento de prueba en el almacén, sin pasar por el «servidor» (no cambia la versión). */
function addEstablishment(store: MdmMockStore, code: string, fields: { readonly id: string; readonly isActive?: boolean; readonly isPrincipal?: boolean }) {
  store.parties.get(partyIdOf(store, code))?.establishments.push({
    id: fields.id,
    code: 'ANEXO',
    kindCode: 'BRANCH',
    name: 'Anexo de prueba',
    taxEstablishmentCode: null,
    isPrincipal: fields.isPrincipal ?? false,
    isActive: fields.isActive ?? true,
    isClosed: false,
    closedAt: null,
    closedBy: null,
    address: ADDRESS,
  });
}

async function openForm(user: User) {
  await user.click(screen.getByRole('button', { name: 'Abrir establecimiento' }));
  const dialog = await screen.findByRole('dialog', { name: 'Abrir establecimiento' });
  await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveFocus());
  return dialog;
}

/** Cascada de D-074: cada lista se habilita al elegir la anterior. */
async function choosePlace(user: User, dialog: HTMLElement, [department, province, district]: readonly [string, string, string] = ['Lima', 'Lima', 'Lurin']) {
  await user.selectOptions(await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' }), department);
  const provinceSelect = within(dialog).getByRole('combobox', { name: 'Provincia (obligatorio)' });
  await waitFor(() => expect(provinceSelect).toBeEnabled());
  await user.selectOptions(provinceSelect, province);
  const districtSelect = within(dialog).getByRole('combobox', { name: 'Distrito (obligatorio)' });
  await waitFor(() => expect(districtSelect).toBeEnabled());
  await user.selectOptions(districtSelect, district);
}

function geoPlaceProblem(code: 'address.geo_place.text_mismatch' | 'address.geo_place.not_active' | 'address.geo_place.country_mismatch'): MdmProblemError {
  return new MdmProblemError({ title: 'Valor no admisible', detail: null, instance: 'prueba-0422', errors: {}, status: 422, code }, 'prueba-0422');
}

async function fillRequired(user: User, dialog: HTMLElement, code: string) {
  await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), code);
  await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo (obligatorio)' }), 'Planta');
  await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Planta Lurín');
  await user.type(within(dialog).getByRole('textbox', { name: 'Dirección (obligatorio)' }), 'Av. Industrial 100');
  await choosePlace(user, dialog);
}

/** D-1056: el país es de solo lectura; «Cambiar país» abre la lista de Geografía, que recibe el foco. */
async function openCountryList(user: User, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('button', { name: 'Cambiar país' }));
  const country = await within(dialog).findByRole('combobox', { name: 'País (obligatorio)' });
  await waitFor(() => expect(country).toHaveFocus());
  return country;
}

async function chooseAction(user: User, code: string, action: string) {
  await user.click(await screen.findByRole('button', { name: `Más acciones del establecimiento ${code}` }));
  await user.click(screen.getByRole('menuitem', { name: action }));
}

describe('Establecimientos: lista-detalle y filtro (US-MDM-009, US-MDM-010)', () => {
  it('en expanded, lista con el elegido marcado y su detalle como región con nombre', async () => {
    const { user } = await openEstablishments('ORG', { role: 'CONSULTOR' });
    const list = await screen.findByRole('list', { name: 'Establecimientos de ORG' });
    const [callao, piura] = within(list).getAllByRole('button');
    expect(callao).toHaveAttribute('aria-current', 'true');
    expect(callao).toHaveTextContent('CALLAO · Sede Callao');
    expect(callao).toHaveTextContent('Sede · 0001');
    let detail = screen.getByRole('region', { name: 'Establecimiento CALLAO' });
    expect(within(detail).getByText('Activo')).toBeInTheDocument();
    expect(within(detail).getByText('Principal')).toBeInTheDocument();
    expect(within(detail).getByText('Av. Néstor Gambetta 0000')).toBeInTheDocument();
    expect(await within(detail).findByText('Perú')).toBeInTheDocument();
    // El consultor solo lee.
    expect(screen.queryByRole('button', { name: 'Abrir establecimiento' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones del establecimiento/ })).not.toBeInTheDocument();

    if (piura === undefined) throw new Error('Sin PIURA');
    await user.click(piura);
    expect(piura).toHaveAttribute('aria-current', 'true');
    detail = screen.getByRole('region', { name: 'Establecimiento PIURA' });
    expect(within(detail).getByText('0002')).toBeInTheDocument();
  });

  it('pestañas secundarias: activos por defecto, inactivos vacíos y todos; las flechas cambian el filtro', async () => {
    const { user } = await openEstablishments('ORG');
    const filters = screen.getByRole('tablist', { name: 'Filtrar establecimientos por estado' });
    expect(within(filters).getByRole('tab', { name: 'Activos' })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(filters).getByRole('tab', { name: 'Inactivos' }));
    expect(await screen.findByText('No hay establecimientos inactivos.')).toBeInTheDocument();
    await user.keyboard('{ArrowRight}');
    expect(within(filters).getByRole('tab', { name: 'Cerrados' })).toHaveFocus();
    expect(await screen.findByText('No hay establecimientos cerrados.')).toBeInTheDocument();
    await user.keyboard('{End}');
    expect(await screen.findByRole('list', { name: 'Establecimientos de ORG' })).toBeInTheDocument();
  });

  it('G-758: «Todos» muestra las sedes activas, inactivas y cerradas; los demás filtros, solo las suyas', async () => {
    const { user } = await openEstablishments('CORPORACION-PACIFICO-SUR');
    const filters = screen.getByRole('tablist', { name: 'Filtrar establecimientos por estado' });
    const codesOf = async () => {
      const list = await screen.findByRole('list', { name: 'Establecimientos de CORPORACION-PACIFICO-SUR' });
      return within(list).getAllByRole('button').map((button) => /^[A-Z-]+/.exec(button.textContent)?.[0]);
    };
    expect(await codesOf()).toEqual(['SAN-ISIDRO', 'AREQUIPA', 'SANTIAGO']);
    await user.click(within(filters).getByRole('tab', { name: 'Todos' }));
    await waitFor(async () => expect(await codesOf()).toHaveLength(5));
    expect(await codesOf()).toEqual(expect.arrayContaining(['TRUJILLO', 'PLANTA-CALLAO']));
    expect(screen.getAllByText('Inactivo').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Cerrado el /).length).toBeGreaterThan(0);
    await user.click(within(filters).getByRole('tab', { name: 'Cerrados' }));
    await waitFor(async () => expect(await codesOf()).toEqual(['PLANTA-CALLAO']));
  });

  it('en compact, tarjetas con la dirección y sin lista-detalle', async () => {
    await openEstablishments('ORG', { width: WIDTHS.compact });
    // El código de la tarjeta es el enlace a su hoja: el título se compone del botón y el nombre.
    expect((await screen.findByRole('button', { name: 'CALLAO' })).closest('span.text-title-medium')).toHaveTextContent('CALLAO · Sede Callao');
    expect(screen.queryByRole('region', { name: /Establecimiento/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Más acciones del establecimiento PIURA' })).toBeInTheDocument();
  });
});

describe('D-MDM-05 Abrir y editar establecimiento (US-MDM-009)', () => {
  it('abre con la versión cargada: sin almacén en el tipo, snackbar y aparece en la lista', async () => {
    const open = vi.fn<(version: number) => void>();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        openEstablishment: (partyId, request, ifMatch) => {
          open(ifMatch);
          return base.openEstablishment(partyId, request, ifMatch);
        },
      });
    const { user, store } = await openEstablishments('ORG', { decorateGateway });
    const version = store.parties.get(ORG_PARTY_ID)?.version;
    const dialog = await openForm(user);
    const kind = within(dialog).getByRole('combobox', { name: 'Tipo (obligatorio)' });
    expect(within(kind).queryByRole('option', { name: 'Almacén' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: 'Ubicación' })).toBeInTheDocument();
    // D-1056: la sede nace en el país de la organización, de solo lectura.
    expect(await within(dialog).findByText('Perú (PE) · del socio de negocio')).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: 'País (obligatorio)' })).not.toBeInTheDocument();
    await fillRequired(user, dialog, 'lurin');
    await user.type(within(dialog).getByRole('textbox', { name: 'Anexo SUNAT (opcional)' }), '0003');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));

    expect(await screen.findByText('Establecimiento abierto.')).toBeInTheDocument();
    expect(open).toHaveBeenCalledWith(version);
    expect(await screen.findByRole('button', { name: /LURIN · Planta Lurín/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Abrir establecimiento' })).toHaveFocus());
    // D-074: viaja el lugar del distrito y los textos los deriva el «servidor».
    const lurin = store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'LURIN');
    expect(lurin?.address).toMatchObject({ countryCode: 'PE', ubigeo: '150119', department: 'Lima', province: 'Lima', district: 'Lurin' });
    expect(lurin?.address.geoPlaceId).not.toBeNull();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('D-074: sin lugar en Perú no envía; muestra el error en la primera lista sin elegir y enlaza desde el resumen', async () => {
    const { user } = await openEstablishments('ORG');
    const dialog = await openForm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    const link = await within(dialog).findByRole('link', { name: 'Elige el departamento, la provincia y el distrito.' });
    const department = within(dialog).getByRole('combobox', { name: 'Departamento (obligatorio)' });
    expect(department).toHaveAccessibleDescription('Elige el departamento, la provincia y el distrito.');
    await user.click(link);
    expect(department).toHaveFocus();
  });

  it('D-074: la cascada depende de cada nivel, se cierra de abajo arriba al cambiar uno de arriba y se maneja con teclado', async () => {
    const { user } = await openEstablishments('ORG');
    const dialog = await openForm(user);
    const department = await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' });
    const province = within(dialog).getByRole('combobox', { name: 'Provincia (obligatorio)' });
    const district = within(dialog).getByRole('combobox', { name: 'Distrito (obligatorio)' });
    expect(province).toBeDisabled();
    expect(province).toHaveAccessibleDescription('Elige antes departamento.');
    expect(district).toBeDisabled();
    await waitFor(() => expect(within(department).getAllByRole('option').length).toBeGreaterThan(20));
    expect(within(department).getByRole('option', { name: 'Callao' })).toBeInTheDocument();
    await choosePlace(user, dialog, ['Piura', 'Paita', 'Paita']);
    expect(within(district).getByRole('option', { name: 'Paita' })).toBeInTheDocument();
    expect(within(district).queryByRole('option', { name: 'Lurin' })).not.toBeInTheDocument();
    // Cambiar el departamento vacía provincia y distrito.
    await user.selectOptions(department, 'Callao');
    await waitFor(() => expect(province).toHaveValue(''));
    expect(district).toHaveValue('');
    expect(district).toBeDisabled();
    // Teclado: foco al departamento y una letra elige la opción.
    department.focus();
    await user.keyboard('{Tab}');
    expect(province).toHaveFocus();
  });

  it('D-074: un país sin escalera declarada es dirección libre y no pide lugar; cambiar de país descarta lo elegido', async () => {
    const { user, store } = await openEstablishments('ORG');
    const dialog = await openForm(user);
    await choosePlace(user, dialog);
    const country = await openCountryList(user, dialog);
    await chooseOption(user, country, 'Chile');
    expect(await within(dialog).findByText(/aún no tiene niveles territoriales cargados/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: /Departamento/ })).not.toBeInTheDocument();
    await chooseOption(user, country, 'Perú');
    expect(await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' })).toHaveValue('');
    await chooseOption(user, country, 'Chile');
    // O8: sin escalera, la ciudad y la región son texto libre rotulado «sin catálogo».
    await user.type(await within(dialog).findByRole('textbox', { name: 'Región (sin catálogo)' }), 'Región Metropolitana');
    await user.type(within(dialog).getByRole('textbox', { name: 'Ciudad (sin catálogo)' }), 'Santiago');
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'santiago');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo (obligatorio)' }), 'Planta');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Oficina Santiago');
    await user.type(within(dialog).getByRole('textbox', { name: 'Dirección (obligatorio)' }), 'Av. Ejemplo 1');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    expect(await screen.findByText('Establecimiento abierto.')).toBeInTheDocument();
    expect(store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'SANTIAGO')?.address).toMatchObject({ countryCode: 'CL', geoPlaceId: null, department: 'Región Metropolitana', district: 'Santiago' });
  });

  it('D-074: si una lista no carga, lo dice con «Reintentar» y recupera', async () => {
    let fail = true;
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, { searchPlaces: (query, options) => (fail ? Promise.reject(new Error('sin red')) : base.searchPlaces(query, options)) });
    const { user } = await openEstablishments('ORG', { decorateGateway });
    const dialog = await openForm(user);
    expect(await within(dialog).findByText(/No pudimos cargar departamento/)).toBeInTheDocument();
    fail = false;
    await user.click(within(dialog).getByRole('button', { name: 'Reintentar' }));
    expect(await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' })).toBeEnabled();
  });

  it.each([
    ['address.geo_place.text_mismatch', 'Los textos de la dirección no coinciden con el lugar elegido.', 'Distrito (obligatorio)'],
    ['address.geo_place.not_active', 'El lugar elegido ya no está vigente.', 'Distrito (obligatorio)'],
  ] as const)('D-074: el 422 %s se pinta en la cascada y conserva lo elegido', async (code, message, field) => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { openEstablishment: () => Promise.reject(geoPlaceProblem(code)) });
    const { user } = await openEstablishments('ORG', { decorateGateway });
    const dialog = await openForm(user);
    await fillRequired(user, dialog, 'lurin');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: field })).toHaveAccessibleDescription(expect.stringContaining(message)));
    expect(within(dialog).getByRole('combobox', { name: field })).toHaveDisplayValue('Lurin');
    expect(within(dialog).getByRole('combobox', { name: 'Departamento (obligatorio)' })).toHaveDisplayValue('Lima');
  });

  it('D-074: country_mismatch se pinta en el país', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { openEstablishment: () => Promise.reject(geoPlaceProblem('address.geo_place.country_mismatch')) });
    const { user } = await openEstablishments('ORG', { decorateGateway });
    const dialog = await openForm(user);
    await fillRequired(user, dialog, 'lurin');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('combobox', { name: 'País (obligatorio)' })).toHaveAccessibleDescription(expect.stringContaining('El lugar elegido no es del país de la dirección.')),
    );
  });

  it('G-759: el país es una lista de Geografía con nombres en español y, con muchos, una búsqueda', async () => {
    const countries = Array.from({ length: 20 }, (_, index) => ({
      placeId: `90000000-0000-4000-8000-0000000099${String(index).padStart(2, '0')}`,
      alpha2: index === 0 ? 'PE' : `X${String.fromCharCode(65 + index)}`,
      alpha3: `XX${String.fromCharCode(65 + index)}`,
      numeric: String(900 + index),
      officialName: index === 0 ? 'Perú' : `País de prueba ${String.fromCharCode(65 + index)}`,
      englishName: null,
      status: 'Active' as const,
      levelCount: index === 0 ? 3 : 0,
      version: 1,
    }));
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { listCountries: () => Promise.resolve({ items: countries }) });
    const { user } = await openEstablishments('ORG', { decorateGateway });
    const dialog = await openForm(user);
    const country = await openCountryList(user, dialog);
    // Un solo campo: al hacer clic se despliega la lista entera; al escribir en el mismo campo, se filtra por el nombre.
    expect(within(dialog).queryByRole('textbox', { name: 'Buscar país' })).not.toBeInTheDocument();
    await user.click(country);
    await waitFor(() => expect(optionTexts(country)).toHaveLength(20));
    await user.clear(country);
    await user.type(country, 'prueba t');
    await waitFor(() => expect(optionTexts(country)).toEqual(['País de prueba T']));
  });

  it('G-782: fuera de Perú no se pide ni se envía el anexo SUNAT, y la ficha no dice «Sin anexo»', async () => {
    const { user, store } = await openEstablishments('ORG');
    const dialog = await openForm(user);
    // Mal escrito a propósito: al pasar a Chile no bloquea ni viaja; al volver a Perú sigue ahí.
    await user.type(within(dialog).getByRole('textbox', { name: 'Anexo SUNAT (opcional)' }), '12');
    const country = await openCountryList(user, dialog);
    await chooseOption(user, country, 'Chile');
    await waitFor(() => expect(within(dialog).queryByRole('textbox', { name: 'Anexo SUNAT (opcional)' })).not.toBeInTheDocument());
    await chooseOption(user, country, 'Perú');
    expect(await within(dialog).findByRole('textbox', { name: 'Anexo SUNAT (opcional)' })).toHaveValue('12');
    await chooseOption(user, country, 'Chile');
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'santiago');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo (obligatorio)' }), 'Planta');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Oficina Santiago');
    await user.type(within(dialog).getByRole('textbox', { name: 'Dirección (obligatorio)' }), 'Av. Ejemplo 1');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    expect(await screen.findByText('Establecimiento abierto.')).toBeInTheDocument();
    expect(store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'SANTIAGO')?.taxEstablishmentCode).toBeNull();
    const row = await screen.findByRole('button', { name: /SANTIAGO · Oficina Santiago/ });
    expect(row).not.toHaveTextContent('Sin anexo');
    await user.click(row);
    expect(within(await screen.findByRole('region', { name: 'Establecimiento SANTIAGO' })).queryByText('Anexo SUNAT')).not.toBeInTheDocument();
  });

  it('G-782: un anexo ya guardado en una sede de otro país se ve y se conserva al editar', async () => {
    const store = storeWithoutLocation('ORG');
    addEstablishment(store, 'ORG', { id: 'e0000000-0000-4000-8000-0000000000c1' });
    const saved = store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'ANEXO');
    if (saved === undefined) throw new Error('Sin ANEXO');
    Object.assign(saved, { taxEstablishmentCode: '0009', address: { ...ADDRESS, countryCode: 'CL' } });
    const { user } = await openEstablishments('ORG', { store });
    await user.click(await screen.findByRole('button', { name: /ANEXO · Anexo de prueba/ }));
    await chooseAction(user, 'ANEXO', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el establecimiento ANEXO' });
    expect(await within(dialog).findByRole('textbox', { name: 'Anexo SUNAT (opcional)' })).toHaveValue('0009');
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Oficina');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'ANEXO')).toMatchObject({ name: 'Oficina', taxEstablishmentCode: '0009' }));
  });

  it('G-759: address.country_unknown se pinta en el país, en español y sin el código técnico', async () => {
    const problem = new MdmProblemError({ title: 'Valor no admisible', detail: null, instance: 'prueba-0422', errors: {}, status: 422, code: 'address.country_unknown' }, 'prueba-0422');
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { openEstablishment: () => Promise.reject(problem) });
    const { user } = await openEstablishments('ORG', { decorateGateway });
    const dialog = await openForm(user);
    await fillRequired(user, dialog, 'lurin');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('combobox', { name: 'País (obligatorio)' })).toHaveAccessibleDescription(expect.stringContaining('El país de la dirección no existe en Geografía.')),
    );
    expect(within(dialog).queryByText(/address\.country_unknown/)).not.toBeInTheDocument();
  });

  it('U13 y O17: si un nivel tiene más lugares de los que caben en la página, la lista avisa y permite buscar dentro de ella', async () => {
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        searchPlaces: async (query, options) => {
          const page = await base.searchPlaces(query, options);
          return query.level === 1 ? { ...page, totalCount: 250, totalPages: 3 } : page;
        },
      });
    const { user } = await openEstablishments('ORG', { decorateGateway });
    const dialog = await openForm(user);
    const department = await within(dialog).findByRole('combobox', { name: 'Departamento (obligatorio)' });
    await waitFor(() => expect(department).toHaveAccessibleDescription(/Hay más resultados: se muestran los primeros \d+ de 250 lugares de nivel departamento\. Escribe para filtrar/));
    const search = await within(dialog).findByRole('textbox', { name: 'Buscar departamento' });
    await user.type(search, 'cus');
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Departamento (obligatorio)' })).toHaveTextContent('Cusco'));
  });

  it('valida antes de enviar: obligatorios, código ya usado en la ficha y anexo de 4 dígitos', async () => {
    const { user } = await openEstablishments('ORG');
    const dialog = await openForm(user);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    expect(await within(dialog).findByRole('link', { name: 'Escribe el nombre del establecimiento.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Escribe la dirección.' })).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Elige el departamento, la provincia y el distrito.' })).toBeInTheDocument();
    await fillRequired(user, dialog, 'callao');
    await user.type(within(dialog).getByRole('textbox', { name: 'Anexo SUNAT (opcional)' }), '12');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveAccessibleDescription('Ya usaste este código en este socio de negocio.'));
    expect(within(dialog).getByRole('textbox', { name: 'Anexo SUNAT (opcional)' })).toHaveAccessibleDescription('El anexo tiene 4 dígitos, por ejemplo 0001.');
  });

  it('principal duplicado: aviso al marcar y 409 establishment.principal_exists en el campo, nombrando al actual', async () => {
    const { user } = await openEstablishments('ORG');
    const dialog = await openForm(user);
    await fillRequired(user, dialog, 'lurin');
    const principal = within(dialog).getByRole('checkbox', { name: 'Principal del socio de negocio' });
    await user.click(principal);
    expect(principal).toHaveAccessibleDescription('El principal actual es CALLAO. Si guardas, el servidor lo rechazará; quita antes su marca.');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    await waitFor(() =>
      expect(principal).toHaveAccessibleDescription(
        'El principal actual es CALLAO · Sede Callao. Solo puede haber uno activo. Desmarca «Principal» o quita la marca al actual primero.',
      ),
    );
    expect(principal).toHaveAttribute('aria-invalid', 'true');
  });

  it('409 establishment.code_not_unique con un código que la ficha no conocía: error en el campo código', async () => {
    const store = new MdmMockStore();
    const { user } = await openEstablishments('ORG', { store });
    const dialog = await openForm(user);
    addEstablishment(store, 'ORG', { id: 'e0000000-0000-4000-8000-000000000501', isActive: false });
    await fillRequired(user, dialog, 'anexo');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' })).toHaveAccessibleDescription(
        'Ya hay un establecimiento con este código en el socio de negocio, aunque esté cerrado. Usa otro código.',
      ),
    );
  });

  it('412: conserva lo escrito y abre sobre la versión nueva tras «Recargar y revisar»', async () => {
    const { user, store } = await openEstablishments('ORG');
    const dialog = await openForm(user);
    await fillRequired(user, dialog, 'lurin');
    store.simulateConcurrentEdit(ORG_PARTY_ID);
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Otra persona cambió este socio de negocio mientras editabas. Tus cambios siguen aquí.');
    expect(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' })).toHaveValue('Planta Lurín');
    await user.click(within(alert).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    expect(await screen.findByText('Establecimiento abierto.')).toBeInTheDocument();
  });

  it('403 del servidor: el formulario no se cierra y explica que no hay permiso', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { openEstablishment: () => Promise.reject(forbiddenError()) });
    const { user } = await openEstablishments('ORG', { decorateGateway });
    const dialog = await openForm(user);
    await fillRequired(user, dialog, 'lurin');
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No tienes permiso para esta acción.');
  });

  it('editar: el código es inmutable; guarda y devuelve el foco al menú; Escape sin cambios cierra', async () => {
    const { user, store } = await openEstablishments('ORG');
    await chooseAction(user, 'CALLAO', 'Editar');
    let dialog = screen.getByRole('dialog', { name: 'Editar el establecimiento CALLAO' });
    expect(within(dialog).getByText('Código CALLAO (no se puede cambiar)')).toBeInTheDocument();
    expect(within(dialog).queryByRole('textbox', { name: 'Código (obligatorio)' })).not.toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Tipo (obligatorio)' })).toHaveFocus());
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Más acciones del establecimiento CALLAO' })).toHaveFocus());

    await chooseAction(user, 'CALLAO', 'Editar');
    dialog = screen.getByRole('dialog', { name: 'Editar el establecimiento CALLAO' });
    // D-074: la cascada se precarga con la ruta del lugar de la sede.
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Distrito (obligatorio)' })).toHaveDisplayValue('Callao'));
    expect(within(dialog).getByRole('combobox', { name: 'Departamento (obligatorio)' })).toHaveDisplayValue('Callao');
    expect(within(dialog).getByRole('combobox', { name: 'Provincia (obligatorio)' })).toHaveDisplayValue('Callao');
    const name = within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' });
    await user.clear(name);
    await user.type(name, 'Sede Callao Norte');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    expect(store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'CALLAO')?.name).toBe('Sede Callao Norte');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Más acciones del establecimiento CALLAO' })).toHaveFocus());
  });
});

describe('D-074: sedes anteriores sin lugar y ficha con el lugar', () => {
  it('la ficha muestra el lugar de la geografía y los textos derivados de solo lectura', async () => {
    await openEstablishments('ORG', { role: 'CONSULTOR' });
    const detail = await screen.findByRole('region', { name: 'Establecimiento CALLAO' });
    // U7: la ubicación va en una sola línea «Dep › Prov › Dist» con enlace al lugar; no se repite en tres campos.
    expect(within(detail).getByText('Ubicación')).toBeInTheDocument();
    expect(within(detail).getByRole('link', { name: 'Callao › Callao › Callao' })).toHaveAttribute('href', expect.stringContaining('/geografia/lugares/'));
    expect(within(detail).queryByText('Departamento')).not.toBeInTheDocument();
    expect(within(detail).queryByText('Ubigeo')).not.toBeInTheDocument();
  });

  it('una sede anterior con ubigeo llega con el lugar preseleccionado y un aviso; guardar la enlaza (U8)', async () => {
    const { user, store } = await openEstablishments('CORPORACION-PACIFICO-SUR');
    await user.click(await screen.findByRole('tab', { name: 'Inactivos' }));
    await user.click(await screen.findByRole('button', { name: /TRUJILLO · Sede Trujillo/ }));
    expect(within(screen.getByRole('region', { name: 'Establecimiento TRUJILLO' })).getByText(/sin enlazar: dirección anterior, solo texto/)).toBeInTheDocument();
    await chooseAction(user, 'TRUJILLO', 'Editar');
    const dialog = screen.getByRole('dialog', { name: 'Editar el establecimiento TRUJILLO' });
    expect(await within(dialog).findByText('Preseleccionamos el lugar a partir del ubigeo 130101 que tenía la sede. Revísalo antes de guardar.')).toBeInTheDocument();
    expect(await within(dialog).findByRole('combobox', { name: 'Departamento' })).toHaveDisplayValue('La Libertad');
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Distrito' })).toHaveDisplayValue('Trujillo'));
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), ' II');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    const party = [...store.parties.values()].find((item) => item.code === 'CORPORACION-PACIFICO-SUR');
    expect(party?.establishments.find((item) => item.code === 'TRUJILLO')?.address).toMatchObject({ ubigeo: '130101', district: 'Trujillo', geoPlaceId: expect.any(String) as unknown });
  });

  it('una sede anterior cuyo ubigeo no está en Geografía se edita sin elegir lugar: conserva su texto; elegir uno la enlaza', async () => {
    const { user, store } = await openEstablishments('CORPORACION-PACIFICO-SUR');
    const trujillo = [...store.parties.values()].find((item) => item.code === 'CORPORACION-PACIFICO-SUR')?.establishments.find((item) => item.code === 'TRUJILLO');
    if (trujillo === undefined) throw new Error('Sin TRUJILLO');
    trujillo.address = { ...trujillo.address, ubigeo: '139999' };
    await user.click(await screen.findByRole('tab', { name: 'Inactivos' }));
    await user.click(await screen.findByRole('button', { name: /TRUJILLO · Sede Trujillo/ }));
    await chooseAction(user, 'TRUJILLO', 'Editar');
    const dialog = screen.getByRole('dialog', { name: 'Editar el establecimiento TRUJILLO' });
    expect(await within(dialog).findByText(/Dirección anterior \(solo texto\): Trujillo, Trujillo, La Libertad, 139999\./)).toBeInTheDocument();
    expect(within(dialog).queryByText(/Preseleccionamos el lugar/)).not.toBeInTheDocument();
    // Sin lugar sigue siendo válido (grandfathering): la lista no es obligatoria.
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Departamento' })).toHaveDisplayValue('Elige departamento'));
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), ' II');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Cambios guardados.')).toBeInTheDocument();
    const party = [...store.parties.values()].find((item) => item.code === 'CORPORACION-PACIFICO-SUR');
    expect(party?.establishments.find((item) => item.code === 'TRUJILLO')?.address).toMatchObject({ geoPlaceId: null, ubigeo: '139999', district: 'Trujillo' });

    await chooseAction(user, 'TRUJILLO', 'Editar');
    const again = screen.getByRole('dialog', { name: 'Editar el establecimiento TRUJILLO' });
    await user.selectOptions(await within(again).findByRole('combobox', { name: 'Departamento' }), 'Lima');
    const province = within(again).getByRole('combobox', { name: 'Provincia' });
    await waitFor(() => expect(province).toBeEnabled());
    await user.selectOptions(province, 'Lima');
    const district = within(again).getByRole('combobox', { name: 'Distrito' });
    await waitFor(() => expect(district).toBeEnabled());
    await user.selectOptions(district, 'Lurin');
    await user.click(within(again).getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect([...store.parties.values()].find((item) => item.code === 'CORPORACION-PACIFICO-SUR')?.establishments.find((item) => item.code === 'TRUJILLO')?.address).toMatchObject({ ubigeo: '150119', district: 'Lurin' }),
    );
  });
});

describe('Desactivar, reactivar y D-MDM-09 cerrar (US-MDM-010)', () => {
  it('desactivar y reactivar son de un clic; con el filtro «Activos» el foco va al encabezado de la sección', async () => {
    const { user } = await openEstablishments('ORG');
    await user.click(await screen.findByRole('button', { name: /PIURA · Sede Piura/ }));
    // El analista no cierra (matriz supuesta).
    await user.click(screen.getByRole('button', { name: 'Más acciones del establecimiento PIURA' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Editar', 'Desactivar']);
    await user.click(screen.getByRole('menuitem', { name: 'Desactivar' }));
    expect(await screen.findByText('Establecimiento PIURA desactivado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /PIURA · Sede Piura/ })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Establecimientos de ORG' })).toHaveFocus());

    await user.click(screen.getByRole('tab', { name: 'Inactivos' }));
    const detail = await screen.findByRole('region', { name: 'Establecimiento PIURA' });
    expect(within(detail).getByText('Inactivo')).toBeInTheDocument();
    await chooseAction(user, 'PIURA', 'Reactivar');
    expect(await screen.findByText('Establecimiento PIURA reactivado.')).toBeInTheDocument();
  });

  it('cerrar: confirmación terminal que dice que es definitivo; foco en «Cancelar»; Escape devuelve el foco', async () => {
    const store = new MdmMockStore();
    const callao = store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'CALLAO');
    const [reference] = store.externalReferences.values();
    if (callao === undefined || reference === undefined) throw new Error('Semilla inesperada');
    store.externalReferences.set('a1000000-0000-4000-8000-000000000099', {
      ...reference,
      id: 'a1000000-0000-4000-8000-000000000099',
      externalKey: 'CALLAO-1',
      mdmObjectType: 'ESTABLISHMENT',
      mdmObjectId: callao.id,
    });
    const { user } = await openEstablishments('ORG', { store, role: 'RESPONSABLE_MDM' });
    await chooseAction(user, 'CALLAO', 'Cerrar');
    let dialog = screen.getByRole('dialog', { name: '¿Cerrar el establecimiento CALLAO?' });
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(dialog).toHaveTextContent('El cierre es definitivo: no se puede reabrir y el código CALLAO no podrá volver a usarse en este socio de negocio.');
    expect(dialog).toHaveTextContent('Es el establecimiento principal; el socio de negocio quedará sin principal.');
    expect(await within(dialog).findByText('Tiene 1 referencia externa vinculada.')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Más acciones del establecimiento CALLAO' })).toHaveFocus());

    await chooseAction(user, 'CALLAO', 'Cerrar');
    dialog = screen.getByRole('dialog', { name: '¿Cerrar el establecimiento CALLAO?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar establecimiento' }));
    expect(await screen.findByText('Establecimiento CALLAO cerrado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: 'Establecimientos de ORG' })).toHaveFocus());
    await user.click(screen.getByRole('tab', { name: 'Cerrados' }));
    const detail = await screen.findByRole('region', { name: 'Establecimiento CALLAO' });
    expect(within(detail).getByText(/^Cerrado el .+\d{1,2}:\d{2}:\d{2}(\s[ap]\.\sm\.)?$/)).toBeInTheDocument();
    expect(within(detail).queryByText('Principal')).not.toBeInTheDocument();
    expect(within(detail).queryByRole('button', { name: /Más acciones/ })).not.toBeInTheDocument();
  });

  it('412 al cerrar: aviso en el diálogo, que no se cierra; tras recargar, cierra', async () => {
    const { user, store } = await openEstablishments('ORG', { role: 'RESPONSABLE_MDM' });
    await chooseAction(user, 'CALLAO', 'Cerrar');
    const dialog = screen.getByRole('dialog', { name: '¿Cerrar el establecimiento CALLAO?' });
    store.simulateConcurrentEdit(ORG_PARTY_ID);
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar establecimiento' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Otra persona cambió este socio de negocio mientras editabas.');
    await user.click(within(alert).getByRole('button', { name: 'Recargar y revisar' }));
    await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar establecimiento' }));
    expect(await screen.findByText('Establecimiento CALLAO cerrado.')).toBeInTheDocument();
  });

  it('403 al desactivar: aviso en la sección', async () => {
    const decorateGateway = (base: MdmGateway) => overrideGateway(base, { deactivateEstablishment: () => Promise.reject(forbiddenError()) });
    const { user } = await openEstablishments('ORG', { decorateGateway });
    await chooseAction(user, 'CALLAO', 'Desactivar');
    expect(await screen.findByRole('alert')).toHaveTextContent('No tienes permiso para esta acción.');
  });
});

describe('Socio de negocio suspendido o archivado (contrato §6.2, INV-PTY-11)', () => {
  it('suspendida: «Abrir» y «Reactivar» deshabilitados con su explicación; editar y cerrar siguen', async () => {
    const store = new MdmMockStore();
    clearPartyTabs(store, 'TRANSLIM');
    addEstablishment(store, 'TRANSLIM', { id: 'e0000000-0000-4000-8000-000000000601', isActive: false });
    const { user } = await openEstablishments('TRANSLIM', { store, role: 'RESPONSABLE_MDM' });
    const open = screen.getByRole('button', { name: 'Abrir establecimiento' });
    expect(open).toHaveAttribute('aria-disabled', 'true');
    expect(open).toHaveAccessibleDescription('No disponible mientras el socio de negocio esté suspendido.');
    await user.click(open);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Inactivos' }));
    await user.click(await screen.findByRole('button', { name: 'Más acciones del establecimiento ANEXO' }));
    expect(screen.getByRole('menuitem', { name: /^Reactivar/ })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('menuitem', { name: 'Editar' })).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('menuitem', { name: 'Cerrar' })).not.toHaveAttribute('aria-disabled');
  });

  it('archivada: solo lectura, sin «Abrir» ni menús', async () => {
    const store = new MdmMockStore();
    addEstablishment(store, 'IMPORTADORA-ORIENTE', { id: 'e0000000-0000-4000-8000-000000000701' });
    await openEstablishments('IMPORTADORA-ORIENTE', { store, role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('region', { name: 'Establecimiento ANEXO' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir establecimiento' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones del establecimiento/ })).not.toBeInTheDocument();
  });
});

describe('El código de la tarjeta abre su hoja (patrón de la suite)', () => {
  it('desde `expanded` el elemento de la lista-detalle ya abre su detalle: no lleva otro enlace', async () => {
    await openEstablishments('ORG', { role: 'RESPONSABLE_MDM' });
    expect(await screen.findByRole('button', { name: /^CALLAO · Sede Callao/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'CALLAO' })).not.toBeInTheDocument();
  });

  it('medium: quien edita abre la hoja de edición; quien consulta, la de detalles sin campos editables, y el foco vuelve al código', async () => {
    const owner = await openEstablishments('ORG', { role: 'RESPONSABLE_MDM', width: WIDTHS.medium });
    const code = await screen.findByRole('button', { name: 'CALLAO' });
    expect(code).toHaveAttribute('aria-haspopup', 'dialog');
    await owner.user.click(code);
    expect(await screen.findByRole('dialog', { name: 'Editar el establecimiento CALLAO' })).toBeInTheDocument();
    owner.unmount();

    const consultant = await openEstablishments('ORG', { role: 'CONSULTOR', width: WIDTHS.medium });
    await consultant.user.click(await screen.findByRole('button', { name: 'CALLAO' }));
    const details = await screen.findByRole('dialog', { name: 'Establecimiento CALLAO' });
    expect(within(details).getByText('Sede Callao')).toBeInTheDocument();
    expect(within(details).getByText('Anexo SUNAT')).toBeInTheDocument();
    expect(within(details).getByText('Principal')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    await consultant.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'CALLAO' })).toHaveFocus());
  });

  it('compact: el código de la tarjeta abre la hoja de detalles a quien consulta', async () => {
    const { user } = await openEstablishments('ORG', { role: 'CONSULTOR', width: WIDTHS.compact });
    await user.click(await screen.findByRole('button', { name: 'PIURA' }));
    const details = await screen.findByRole('dialog', { name: 'Establecimiento PIURA' });
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('Establecimientos con un sitio registrado (ADR-MDM-003)', () => {
  it('un almacén que ya usa otra empresa se elige y no se vuelve a registrar', async () => {
    const { user, store } = await openEstablishments('ORG');
    const sites = store.siteLocations.size;
    const dialog = await openForm(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Código (obligatorio)' }), 'LURIN-COMPARTIDO');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo (obligatorio)' }), 'Planta');
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre (obligatorio)' }), 'Almacén compartido');
    await user.click(within(dialog).getByRole('checkbox', { name: /Usar un sitio registrado/ }));
    expect(within(dialog).queryByRole('textbox', { name: 'Dirección (obligatorio)' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    expect(await within(dialog).findByRole('link', { name: 'Elige un sitio de la lista.' })).toBeInTheDocument();
    await user.type(within(dialog).getByRole('combobox', { name: /Sitio registrado/ }), 'ALM-LURIN');
    await user.click(await within(dialog).findByRole('option', { name: 'ALM-LURIN · Almacén Lurín' }));
    await user.click(within(dialog).getByRole('button', { name: 'Abrir' }));
    await waitFor(() => expect(store.parties.get(ORG_PARTY_ID)?.establishments.some((item) => item.code === 'LURIN-COMPARTIDO')).toBe(true));
    const added = store.parties.get(ORG_PARTY_ID)?.establishments.find((item) => item.code === 'LURIN-COMPARTIDO');
    const site = [...store.siteLocations.values()].find((item) => item.code === 'ALM-LURIN');
    expect(added?.locationId).toBe(site?.id);
    expect(added?.address.line1).toBe(site?.address?.line1);
    expect(store.siteLocations.size).toBe(sites);
  });

  it('G-782: con un sitio registrado, el anexo SUNAT depende del país del sitio', async () => {
    const store = storeWithoutLocation('ORG');
    const site = [...store.siteLocations.values()].find((item) => item.code === 'ALM-LURIN');
    if (site?.address === undefined || site.address === null) throw new Error('Sin ALM-LURIN');
    Object.assign(site, { countryCode: 'CL' });
    const { user } = await openEstablishments('ORG', { store });
    const dialog = await openForm(user);
    await user.click(within(dialog).getByRole('checkbox', { name: /Usar un sitio registrado/ }));
    expect(within(dialog).getByRole('textbox', { name: 'Anexo SUNAT (opcional)' })).toBeInTheDocument();
    await user.type(within(dialog).getByRole('combobox', { name: /Sitio registrado/ }), 'ALM-LURIN');
    await user.click(await within(dialog).findByRole('option', { name: 'ALM-LURIN · Almacén Lurín' }));
    await waitFor(() => expect(within(dialog).queryByRole('textbox', { name: 'Anexo SUNAT (opcional)' })).not.toBeInTheDocument());
  });

  it('al escribir la dirección de un sitio registrado, ofrece usarlo', async () => {
    const { user } = await openEstablishments('ORG');
    const dialog = await openForm(user);
    await user.type(within(dialog).getByRole('textbox', { name: 'Dirección (obligatorio)' }), 'Antigua Panamericana Sur km 0');
    await choosePlace(user, dialog);
    await user.click(await within(dialog).findByRole('button', { name: 'Usar ALM-LURIN' }));
    expect(await within(dialog).findByDisplayValue('ALM-LURIN · Almacén Lurín')).toBeInTheDocument();
  });

  it('quien ya usa uno lo cambia, pero no vuelve a escribir su dirección', async () => {
    const { user } = await openEstablishments('ALMACENES-PACIFICO-SUR');
    await user.click(await screen.findByRole('button', { name: /LURIN · / }));
    expect(await screen.findByRole('link', { name: 'ALM-LURIN · Almacén Lurín' })).toBeInTheDocument();
    await chooseAction(user, 'LURIN', 'Editar');
    const dialog = await screen.findByRole('dialog', { name: 'Editar el establecimiento LURIN' });
    expect(await within(dialog).findByDisplayValue('ALM-LURIN · Almacén Lurín')).toBeInTheDocument();
    expect(within(dialog).queryByRole('checkbox', { name: /Usar un sitio registrado/ })).not.toBeInTheDocument();
  });
});
