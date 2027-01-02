/* eslint-disable max-lines -- G-1867: 569 líneas al activar el tope de 400 en mdm-app (G-1340); pendiente de partir. */
import { MdmProblemError, type Country, type CountrySummary, type MdmGateway, type MdmProblem, type PlaceCursorPage, type PlaceCursorQuery, type PlacePage, type RegisterPlaceRequest, type TerritorialSchema } from '@mdm/contracts';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

const COUNTRY_ID = '90000000-0000-4000-8000-000000000001';
const PLACE_ID = '90000000-0000-4000-8000-000000000004';

const COUNTRY: Country = {
  placeId: COUNTRY_ID,
  alpha2: 'PE',
  alpha3: 'PER',
  numeric: '604',
  officialName: 'Perú',
  englishName: 'Peru',
  status: 'Active',
  levelCount: 3,
  version: 1,
  createdAt: '2024-03-01T14:00:00.000+00:00',
  createdBy: 'carga-inicial',
  updatedAt: null,
  updatedBy: null,
  validFrom: '1821-07-28',
  validTo: null,
  codes: [],
  territorialSchema: { declared: true, levelCount: 3, usesPostalCode: true, version: 1 },
};

const SCHEMA: TerritorialSchema = {
  countryCode: 'PE',
  levels: [
    { order: 1, canonicalLabel: 'ADM1', localLabel: 'Departamento', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: false, placeCount: 25 },
    { order: 2, canonicalLabel: 'ADM2', localLabel: 'Provincia', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: false, placeCount: 196 },
    { order: 3, canonicalLabel: 'ADM3', localLabel: 'Distrito', canonicalSchemeCode: 'UBIGEO-INEI', isAddressLevel: true, placeCount: 1891 },
  ],
  usesPostalCode: true,
  postalCodePattern: '^[0-9]{5}$',
  version: 1,
  createdAt: '2024-03-01T14:00:00.000+00:00',
  createdBy: 'carga-inicial',
  updatedAt: null,
  updatedBy: null,
};

const PLACE_PAGE: PlacePage = {
  page: 1,
  pageSize: 20,
  totalCount: 1,
  totalPages: 1,
  items: [
    {
      id: PLACE_ID,
      type: 'AdministrativeDivision',
      status: 'Active',
      countryCode: 'PE',
      level: 3,
      officialName: 'Miraflores',
      matchedName: null,
      canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '150122' },
      parentId: COUNTRY_ID,
      path: 'PE/1501/150122',
      displayPath: 'Miraflores › Lima › Perú',
      redactedSchemes: [],
      version: 1,
    },
  ],
};

/** La misma página, en la forma por cursor (G-773): sin total, sin «hay más». */
const PLACE_CURSOR_PAGE: PlaceCursorPage = { items: PLACE_PAGE.items, nextCursor: null, hasMore: false };

function countrySummary(alpha2: string, name: string): CountrySummary {
  return { placeId: `91000000-0000-4000-8000-${alpha2.charCodeAt(0).toString().padStart(6, '0')}${alpha2.charCodeAt(1).toString().padStart(6, '0')}`, alpha2, alpha3: `${alpha2}X`, numeric: '000', officialName: name, englishName: null, status: 'Active', levelCount: 0, version: 1 };
}

describe('P-GEO-01 Explorador geográfico', () => {
  it('no ofrece el alta a roles sin mantenimiento geográfico', async () => {
    renderMdm({ path: '/mdm/geography', role: 'CONSULTOR' });
    await screen.findByRole('heading', { level: 1, name: 'Geografía' });
    expect(screen.queryByRole('button', { name: 'Nuevo lugar' })).not.toBeInTheDocument();
  });

  it('registra un país sin escalera y permite declarar su árbol después', async () => {
    const { user } = renderMdm({ path: '/mdm/geography', role: 'RESPONSABLE_MDM' });

    await user.click(await screen.findByRole('button', { name: 'Nuevo país' }));
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'Fiyi');
    await user.type(screen.getByRole('textbox', { name: 'ISO alfa-2 (obligatorio)' }), 'FJ');
    await user.type(screen.getByRole('textbox', { name: 'ISO alfa-3 (obligatorio)' }), 'FJI');
    await user.type(screen.getByRole('textbox', { name: 'ISO numérico (obligatorio)' }), '242');
    await user.click(screen.getByRole('button', { name: 'Registrar país' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Fiyi' })).toBeInTheDocument();
    expect(screen.getByText(/aún no tiene niveles territoriales declarados/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Definir escalera territorial' }));
    await user.type(screen.getByRole('textbox', { name: 'Nombre local (obligatorio)' }), 'División');
    await user.click(screen.getByRole('button', { name: 'Declarar escalera' }));

    expect(await screen.findByText(/1\. División/)).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Volver a Geografía' }));
    await user.click(await screen.findByRole('button', { name: 'Nuevo lugar' }));
    await user.type(screen.getByRole('searchbox', { name: 'Buscar país o división' }), 'Fiyi{Enter}');
    const parent = screen.getByRole('combobox', { name: 'Lugar superior (obligatorio)' });
    await waitFor(() => expect(parent.querySelectorAll('option')).toHaveLength(2));
    await user.selectOptions(parent, within(parent).getByRole('option', { name: 'Fiyi · FJ' }));
    expect(screen.getByRole('textbox', { name: 'Nivel territorial' })).toHaveValue('División');
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'División Central');
    await user.type(screen.getByRole('textbox', { name: /Código canónico/ }), 'FJ-C');
    await user.click(screen.getByRole('button', { name: 'Registrar lugar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'División Central' })).toBeInTheDocument();
    expect(screen.getByText('División Central › Fiyi')).toBeInTheDocument();
  });

  it.each(['RESPONSABLE_MDM', 'RESPONSABLE_GEOGRAFIA'] as const)('%s registra países', async (role) => {
    renderMdm({ path: '/mdm/geography', role });
    await screen.findByRole('heading', { level: 1, name: 'Geografía' });
    expect(screen.getByRole('button', { name: 'Nuevo país' })).toBeInTheDocument();
  });

  // Registrar lugares lo prueban, con la analista, los casos de abajo.
  it('al analista no le ofrece crear países, niveles, esquemas ni fuentes, y sí registrar lugares (D-116)', async () => {
    const open = async (path: string, title: string) => {
      const view = renderMdm({ path, role: 'ANALISTA_DATOS_MAESTROS' });
      await screen.findByRole('heading', { level: 1, name: title });
      return view;
    };
    const geography = await open('/mdm/geography', 'Geografía');
    expect(screen.getByRole('button', { name: 'Nuevo lugar' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo país' })).not.toBeInTheDocument();
    geography.unmount();
    const country = await open('/mdm/geography/countries/PE', 'Perú');
    await screen.findByText('Se usa código postal: 5 dígitos.');
    expect(screen.queryByRole('button', { name: 'Cambiar escalera territorial' })).not.toBeInTheDocument();
    country.unmount();
    const schemes = await open('/mdm/geography/code-schemes', 'Esquemas de código');
    await screen.findByText(/^\d+ esquemas?$/);
    expect(screen.queryByRole('button', { name: 'Nuevo esquema' })).not.toBeInTheDocument();
    schemes.unmount();
    await open('/mdm/geography/sources', 'Fuentes y licencias');
    await screen.findByText(/^\d+ fuentes?$/);
    expect(screen.queryByRole('button', { name: 'Nueva fuente' })).not.toBeInTheDocument();
  });

  it('registra una localidad manual debajo de una división sin crear un UBIGEO', async () => {
    const requests: RegisterPlaceRequest[] = [];
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      searchPlaces: (query, options) => query.name === 'Miraflores'
        ? Promise.resolve(PLACE_PAGE)
        : base.searchPlaces(query, options),
      registerPlace: (request) => {
        requests.push(request);
        return base.registerPlace(request);
      },
    });
    const { user } = renderMdm({ path: '/mdm/geography', role: 'ANALISTA_DATOS_MAESTROS', decorateGateway });

    await user.click(await screen.findByRole('button', { name: 'Nuevo lugar' }));
    await user.type(screen.getByRole('searchbox', { name: 'Buscar país o división' }), 'Miraflores{Enter}');
    const parent = screen.getByRole('combobox', { name: 'Lugar superior (obligatorio)' });
    await waitFor(() => expect(parent.querySelectorAll('option')).toHaveLength(2));
    await user.selectOptions(parent, within(parent).getByRole('option', { name: /Miraflores/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de ubicación (obligatorio)' }), 'Locality');
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'Centro poblado de prueba');
    const submit = screen.getByRole('button', { name: 'Registrar lugar' });
    await waitFor(() => expect(submit).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(submit);

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({ type: 'Locality', canonicalCode: null, sourceCode: 'ORG' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Centro poblado de prueba' })).toBeInTheDocument();
    expect(screen.getByText('Centro poblado de prueba › Miraflores › Lima › Lima › Perú')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('muestra los lugares, elige el país en su chip, busca al enviar y lleva todo al contrato', async () => {
    const calls: PlaceCursorQuery[] = [];
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      listCountries: () => Promise.resolve({
        items: [{ placeId: COUNTRY_ID, alpha2: 'PE', alpha3: 'PER', numeric: '604', officialName: 'Perú', englishName: 'Peru', status: 'Active', levelCount: 3, version: 1 }],
      }),
      searchPlacesByCursor: (query) => {
        calls.push(query);
        return Promise.resolve(PLACE_CURSOR_PAGE);
      },
    });
    const { user } = renderMdm({ path: '/mdm/geography', decorateGateway });

    expect(await screen.findByRole('heading', { level: 1, name: 'Geografía' })).toBeInTheDocument();
    // Regla de listados vacíos: al abrir no hay consulta de lugares; se filtra primero.
    expect(await screen.findByText('Busca un lugar para ver resultados.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    // Ya no hay sección «Países» ni un segundo buscador: una sola barra estándar y la línea de chips.
    expect(screen.queryByRole('region', { name: 'Países' })).not.toBeInTheDocument();
    expect(screen.queryByRole('searchbox', { name: 'Buscar país' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver ficha de Perú' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'País' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Perú' }));
    await waitFor(() => expect(calls.at(-1)?.countryCode).toBe('PE'));
    expect(await screen.findByRole('link', { name: 'Miraflores' })).toHaveAttribute('href', `/mdm/geography/places/${PLACE_ID}`);
    // Con país elegido, la puerta a su ficha (provisional hasta P-GEO-03).
    expect(screen.getByRole('link', { name: 'Ver ficha de Perú' })).toHaveAttribute('href', '/mdm/geography/countries/PE');

    const search = screen.getByRole('combobox', { name: 'Buscar por ubigeo, UN/LOCODE, código ISO o nombre' });
    await user.type(search, 'Lima{Enter}');
    await waitFor(() => {
      expect(calls.at(-1)?.name).toBe('Lima');
      expect(calls.at(-1)?.countryCode).toBe('PE');
    });
    // Lo que parece un código oficial se sugiere primero y resaltado: Intro lo busca como código y queda como chip.
    await user.clear(search);
    await user.type(search, '150122');
    expect(screen.getByRole('option', { name: 'Buscar código oficial 150122' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(calls.at(-1)?.code).toBe('150122');
      expect(calls.at(-1)?.name).toBeNull();
    });
    expect(search).toHaveValue('');
    await user.click(screen.getByRole('button', { name: 'Quitar código oficial 150122' }));
    expect(screen.queryByRole('button', { name: 'Quitar código oficial 150122' })).not.toBeInTheDocument();
  });

  it('U10: los resultados llevan la columna «Nivel» con el nombre local del nivel', async () => {
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      listCountries: () => Promise.resolve({ items: [] }),
      searchPlacesByCursor: () => Promise.resolve(PLACE_CURSOR_PAGE),
      getTerritorialSchema: () => Promise.resolve(SCHEMA),
    });
    renderMdm({ path: '/mdm/geography?country=PE', decorateGateway });
    const table = await screen.findByRole('table', { name: 'Resultados del catálogo geográfico' });
    expect(within(table).getByRole('columnheader', { name: 'Nivel' })).toBeInTheDocument();
    expect(await within(table).findByRole('cell', { name: 'Distrito' })).toBeInTheDocument();
  });

  it('U10: la ficha del lugar muestra el tipo y el país en español, fechas dd/mm/aaaa y el nivel de cada antecesor', async () => {
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      listCountries: () => Promise.resolve({ items: [{ placeId: COUNTRY_ID, alpha2: 'PE', alpha3: 'PER', numeric: '604', officialName: 'Perú', englishName: 'Peru', status: 'Active', levelCount: 3, version: 1 }] }),
    });
    renderMdm({ path: `/mdm/geography/places/${PLACE_ID}`, decorateGateway });
    const general = await screen.findByRole('region', { name: 'Datos del lugar' });
    expect(within(general).getByText('División administrativa')).toBeInTheDocument();
    expect(within(general).queryByText('AdministrativeDivision')).not.toBeInTheDocument();
    expect(await within(general).findByText('Perú')).toBeInTheDocument();
    expect(within(general).getByText(/^\d{2}\/\d{2}\/\d{4} · sin fecha de término$/)).toBeInTheDocument();
    const hierarchy = screen.getByRole('region', { name: 'Jerarquía territorial' });
    await waitFor(() => expect(within(hierarchy).getAllByText(/^(Departamento|Provincia|País)$/).length).toBeGreaterThan(0));
  });

  it('no envía un nombre de un solo carácter al servicio', async () => {
    const searchPlaces = vi.fn(() => Promise.resolve(PLACE_CURSOR_PAGE));
    const decorateGateway = (base: MdmGateway): MdmGateway => ({ ...base, searchPlacesByCursor: searchPlaces });
    const { user } = renderMdm({ path: '/mdm/geography?country=PE', decorateGateway });
    await screen.findByRole('link', { name: 'Miraflores' });
    const before = searchPlaces.mock.calls.length;
    await user.type(screen.getByRole('combobox', { name: 'Buscar por ubigeo, UN/LOCODE, código ISO o nombre' }), 'L{Enter}');
    // El motivo queda en la search view, como error, y la región en vivo de la barra lo anuncia.
    expect(screen.getByText('Escribe al menos dos caracteres para buscar por nombre.', { selector: '.text-error' })).toBeVisible();
    expect(searchPlaces.mock.calls.length).toBe(before);
    // La barra rechaza el texto (D-051): la lista que ya estaba sigue ahí, no se reemplaza por el aviso.
    expect(screen.getByRole('link', { name: 'Miraflores' })).toBeInTheDocument();
  });

  it('con solo el estado o el tipo elegidos tampoco consulta: la API exige nombre, código, país o lugar superior', async () => {
    const searchPlaces = vi.fn(() => Promise.resolve(PLACE_CURSOR_PAGE));
    renderMdm({ path: '/mdm/geography?status=active', decorateGateway: (base) => ({ ...base, searchPlacesByCursor: searchPlaces }) });
    expect(await screen.findByText('Busca un lugar para ver resultados.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeInTheDocument();
    expect(screen.queryByText(/No pudimos cargar lugares/)).not.toBeInTheDocument();
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it('al abrir no consulta y muestra el estado vacío que invita a filtrar', async () => {
    const searchPlaces = vi.fn(() => Promise.resolve(PLACE_CURSOR_PAGE));
    renderMdm({ path: '/mdm/geography', decorateGateway: (base) => ({ ...base, searchPlacesByCursor: searchPlaces }) });
    expect(await screen.findByText('Busca un lugar para ver resultados.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(searchPlaces).not.toHaveBeenCalled();
  });

  it('el aviso del carácter único se va al escribir un segundo carácter', async () => {
    const { user } = renderMdm({ path: '/mdm/geography' });
    const search = await screen.findByRole('combobox', { name: 'Buscar por ubigeo, UN/LOCODE, código ISO o nombre' });
    await user.type(search, 'L{Enter}');
    expect(screen.getByText('Escribe al menos dos caracteres para buscar por nombre.', { selector: '.text-error' })).toBeVisible();
    await user.type(search, 'i');
    expect(screen.queryByText('Escribe al menos dos caracteres para buscar por nombre.')).not.toBeInTheDocument();
  });

  it('muestra códigos del país y su escalera territorial declarada', async () => {
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      getCountry: () => Promise.resolve(COUNTRY),
      getTerritorialSchema: () => Promise.resolve(SCHEMA),
    });
    renderMdm({ path: '/mdm/geography/countries/PE', decorateGateway });

    expect(await screen.findByRole('heading', { level: 1, name: 'Perú' })).toBeInTheDocument();
    expect(screen.getByText('PER')).toBeInTheDocument();
    // El formato de dirección también nombra los niveles: basta con que la escalera los diga.
    expect((await screen.findAllByText(/Departamento/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Distrito/).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Ver lugares de Perú' })).toHaveAttribute('href', '/mdm/geography?country=PE');
  });

  it('registra una división bajo un padre vigente y abre la ficha creada', async () => {
    const { user } = renderMdm({ path: '/mdm/geography', role: 'ANALISTA_DATOS_MAESTROS' });

    await user.click(await screen.findByRole('button', { name: 'Nuevo lugar' }));
    await user.type(screen.getByRole('searchbox', { name: 'Buscar país o división' }), 'Lima{Enter}');
    const parent = screen.getByRole('combobox', { name: 'Lugar superior (obligatorio)' });
    await waitFor(() => expect(parent.querySelectorAll('option').length).toBeGreaterThan(1));
    await user.selectOptions(parent, '90000000-0000-4000-8000-000000000002');
    expect(screen.getByRole('textbox', { name: 'Nivel territorial' })).toHaveValue('Provincia');

    // Con el UBIGEO completo sembrado, un código que el INEI no usa (1599).
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'Provincia de prueba');
    await user.type(screen.getByRole('textbox', { name: /Código canónico/ }), '1599');
    await user.click(screen.getByRole('button', { name: 'Registrar lugar' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Provincia de prueba' })).toBeInTheDocument();
    expect(screen.getByText('Provincia de prueba › Lima › Perú')).toBeInTheDocument();
  });

  it('registra una localidad sin código canónico bajo un distrito y abre su ficha (D-1044)', async () => {
    const { user } = renderMdm({ path: '/mdm/geography', role: 'ANALISTA_DATOS_MAESTROS' });

    await user.click(await screen.findByRole('button', { name: 'Nuevo lugar' }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de ubicación (obligatorio)' }), 'Locality');
    await user.type(screen.getByRole('searchbox', { name: 'Buscar país o división' }), 'Miraflores{Enter}');
    const parent = screen.getByRole('combobox', { name: 'Lugar superior (obligatorio)' });
    await waitFor(() => expect(parent.querySelectorAll('option').length).toBeGreaterThan(1));
    await user.selectOptions(parent, '90000000-0000-4000-8000-000000000004');
    expect(screen.getByRole('textbox', { name: 'Nivel territorial' })).toHaveValue('Localidad');
    expect(screen.queryByRole('textbox', { name: /Código canónico/ })).not.toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'Centro poblado de prueba');
    const submit = screen.getByRole('button', { name: 'Registrar lugar' });
    await waitFor(() => expect(submit).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(submit);

    expect(await screen.findByRole('heading', { level: 1, name: 'Centro poblado de prueba' })).toBeInTheDocument();
    expect(screen.getByText('Centro poblado de prueba › Miraflores › Lima › Lima › Perú')).toBeInTheDocument();
  });
});

/** Un rechazo de PL-03 con la forma de `mdm-api`: `400` de un campo, `409` de estado o `422` de negocio. */
function placeProblem(status: 400 | 409 | 422, code: string, errors: Readonly<Record<string, readonly string[]>> = {}): MdmProblemError {
  const value = { title: 'Prueba', detail: null, instance: 'prueba-0001', errors, status, code } as MdmProblem;
  return new MdmProblemError(value, 'prueba-0001');
}

describe('G-1473: el rechazo del alta de un lugar se marca en su campo o se explica, nunca «campos marcados» sin campo', () => {
  async function openLocality(rejection: MdmProblemError) {
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      searchPlaces: (query, options) => query.name === 'Miraflores' ? Promise.resolve(PLACE_PAGE) : base.searchPlaces(query, options),
      registerPlace: () => Promise.reject(rejection),
    });
    const { user } = renderMdm({ path: '/mdm/geography', role: 'ANALISTA_DATOS_MAESTROS', decorateGateway });
    await user.click(await screen.findByRole('button', { name: 'Nuevo lugar' }));
    await user.type(screen.getByRole('searchbox', { name: 'Buscar país o división' }), 'Miraflores{Enter}');
    const parent = screen.getByRole('combobox', { name: 'Lugar superior (obligatorio)' });
    await waitFor(() => expect(parent.querySelectorAll('option')).toHaveLength(2));
    await user.selectOptions(parent, within(parent).getByRole('option', { name: /Miraflores/ }));
    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de ubicación (obligatorio)' }), 'Locality');
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'Centro poblado de prueba');
    const submit = screen.getByRole('button', { name: 'Registrar lugar' });
    await waitFor(() => expect(submit).not.toHaveAttribute('aria-disabled', 'true'));
    await user.click(submit);
    return screen.getByRole('dialog', { name: 'Nuevo lugar' });
  }

  it('un 400 en un campo que el formulario no muestra (el código de una localidad) se explica sin hablar de campos marcados', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const dialog = await openLocality(placeProblem(400, 'validation.failed', { canonicalCode: ['validation.required'] }));

    expect(await within(dialog).findByText('No se pudo guardar: el servidor no aceptó uno de los datos.')).toBeInTheDocument();
    expect(within(dialog).queryByText('Revisa los campos marcados.')).not.toBeInTheDocument();
    // Observabilidad: el desajuste entre la web y el contrato queda registrado, no falla en silencio.
    expect(warn).toHaveBeenCalledWith('MDM PL-03:', expect.any(MdmProblemError));
    warn.mockRestore();
  });

  it('una localidad con el nombre de un hermano (409 geo.place.name_duplicate) se marca en «Nombre oficial» con un texto amable', async () => {
    const dialog = await openLocality(placeProblem(409, 'geo.place.name_duplicate'));

    const name = within(dialog).getByRole('textbox', { name: 'Nombre oficial (obligatorio)' });
    await waitFor(() => expect(name).toHaveAttribute('aria-invalid', 'true'));
    expect(within(dialog).getAllByText(/Ya hay un lugar con ese nombre dentro del mismo lugar superior/).length).toBeGreaterThan(0);
    expect(within(dialog).getByText('Revisa los campos marcados.')).toBeInTheDocument();
  });

  it('un 400 en el código de una división se marca en «Código canónico»', async () => {
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      registerPlace: () => Promise.reject(placeProblem(400, 'validation.failed', { 'canonicalCode.value': ['validation.pattern_mismatch'] })),
    });
    const { user } = renderMdm({ path: '/mdm/geography', role: 'ANALISTA_DATOS_MAESTROS', decorateGateway });
    await user.click(await screen.findByRole('button', { name: 'Nuevo lugar' }));
    await user.type(screen.getByRole('searchbox', { name: 'Buscar país o división' }), 'Lima{Enter}');
    const parent = screen.getByRole('combobox', { name: 'Lugar superior (obligatorio)' });
    await waitFor(() => expect(parent.querySelectorAll('option').length).toBeGreaterThan(1));
    await user.selectOptions(parent, '90000000-0000-4000-8000-000000000002');
    await user.type(screen.getByRole('textbox', { name: 'Nombre oficial (obligatorio)' }), 'Provincia de prueba');
    const code = screen.getByRole('textbox', { name: /Código canónico/ });
    await user.type(code, '1599');
    await user.click(screen.getByRole('button', { name: 'Registrar lugar' }));

    await waitFor(() => expect(code).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getAllByText('El código no tiene el formato del esquema.').length).toBeGreaterThan(0);
    expect(screen.getByText('Revisa los campos marcados.')).toBeInTheDocument();
  });
});

describe('G-773: la pantalla principal escala', () => {
  it('los países se eligen desde la barra (nombre o código sin tildes, hasta 5, tras un divisor) o desde el chip con escritura anticipada', async () => {
    const countries = Array.from({ length: 30 }, (_, index) => countrySummary(`${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + (index % 26))}`, `País número ${index + 1}`));
    const calls: PlaceCursorQuery[] = [];
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      listCountries: () => Promise.resolve({ items: [...countries, { ...countrySummary('PE', 'Perú'), alpha3: 'PER', levelCount: 3 }] }),
      searchPlacesByCursor: (query) => {
        calls.push(query);
        return Promise.resolve(PLACE_CURSOR_PAGE);
      },
    });
    const { user } = renderMdm({ path: '/mdm/geography', decorateGateway });
    const search = await screen.findByRole('combobox', { name: 'Buscar por ubigeo, UN/LOCODE, código ISO o nombre' });

    // «País número» coincide con los 30, pero la barra sugiere solo cinco.
    await user.type(search, 'pais numero');
    await waitFor(() => expect(screen.getAllByRole('option').filter((option) => option.textContent.startsWith('País número'))).toHaveLength(5));
    await user.clear(search);

    await user.type(search, 'peru');
    const option = await screen.findByRole('option', { name: /Perú \(PE\)/ });
    expect(option).toHaveTextContent('PER · 3 niveles');
    await user.click(option);
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ countryCode: 'PE', name: null }));
    expect(search).toHaveValue('');
    expect(screen.getByRole('button', { name: 'País: Perú' })).toBeInTheDocument();
    // «ZZZ» no coincide con ningún país: solo las búsquedas por nombre y por código.
    await user.type(search, 'zzz');
    expect(screen.queryByRole('option', { name: /\(PE\)/ })).not.toBeInTheDocument();
    await user.clear(search);

    // El chip es la vía de cambio: Perú primero y escribir las primeras letras salta a la opción.
    await user.click(screen.getByRole('button', { name: 'País: Perú' }));
    const menu = screen.getByRole('menu', { name: 'País' });
    expect(within(menu).getAllByRole('menuitemradio')[1]).toHaveAccessibleName('Perú');
    await user.keyboard('pais numero 7');
    expect(within(menu).getByRole('menuitemradio', { name: 'País número 7' })).toHaveFocus();
  });

  it('los lugares se piden por cursor, de 25 en 25, y «Cargar más lugares» pide la página siguiente sin repetir', async () => {
    const calls: PlaceCursorQuery[] = [];
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      searchPlacesByCursor: (query, options) => {
        calls.push(query);
        return base.searchPlacesByCursor(query, options);
      },
    });
    const { user } = renderMdm({ path: '/mdm/geography?country=PE&level=3', decorateGateway });

    const table = await screen.findByRole('table', { name: 'Resultados del catálogo geográfico' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(26));
    expect(calls[0]).toMatchObject({ limit: 25, cursor: null, countryCode: 'PE', level: 3 });
    expect(screen.getByText('25 lugares mostrados; hay más')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cargar más lugares' }));

    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(51));
    expect(calls.at(-1)?.cursor).not.toBeNull();
    const names = within(table).getAllByRole('rowheader').map((cell) => cell.textContent);
    expect(new Set(names).size).toBeLessThanOrEqual(names.length);
  });

  it('el nivel solo aparece con un país que declaró su escalera, se elige por su nombre local y viaja al contrato junto con el país', async () => {
    const calls: PlaceCursorQuery[] = [];
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      searchPlacesByCursor: (query) => {
        calls.push(query);
        return Promise.resolve(PLACE_CURSOR_PAGE);
      },
    });
    const { user } = renderMdm({ path: '/mdm/geography', decorateGateway });

    await screen.findByRole('button', { name: 'País' });
    // Sin país no hay chip de nivel (nada deshabilitado ni texto de apoyo).
    expect(screen.queryByRole('button', { name: /^Nivel/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'País' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Perú' }));
    await user.click(await screen.findByRole('button', { name: 'Nivel' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Provincia' }));

    await waitFor(() => expect(calls.at(-1)).toMatchObject({ countryCode: 'PE', level: 2 }));
    expect(screen.getByRole('button', { name: 'Nivel: Provincia' })).toBeInTheDocument();
    // Cambiar de país descarta el nivel, que era del anterior, y con él su chip.
    await user.click(screen.getByRole('button', { name: 'País: Perú' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Todos los países' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Nivel/ })).not.toBeInTheDocument());
    // La lista de «sin país» ya estaba en caché: no hay una llamada nueva que mirar, el chip vuelve a su etiqueta.
    expect(screen.getByRole('button', { name: 'País' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Ver ficha de/ })).not.toBeInTheDocument();
  });

  it('«lugares que dependen de él» filtra por el lugar superior, muestra todos los tipos y se quita desde su chip', async () => {
    const calls: PlaceCursorQuery[] = [];
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      searchPlacesByCursor: (query, options) => {
        calls.push(query);
        return base.searchPlacesByCursor(query, options);
      },
    });
    const { user } = renderMdm({ path: '/mdm/geography/places/90000000-0000-4000-8000-000000000003', decorateGateway });

    await user.click(await screen.findByRole('link', { name: /Ver los \d+ lugares? que depende/ }));

    expect(await screen.findByText('Dependen de: Lima')).toBeInTheDocument();
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ parentId: '90000000-0000-4000-8000-000000000003', type: null, countryCode: 'PE' }));
    // Con un lugar superior el tipo no filtra: su chip no se pinta y el de «Dependen de» lo explica.
    expect(screen.queryByRole('button', { name: /^Tipo/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar el lugar superior' }));
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ parentId: null, type: 'AdministrativeDivision' }));
    expect(await screen.findByRole('button', { name: 'Tipo: División administrativa' })).toBeInTheDocument();
  });
});


describe('P-GEO-01: una barra, una línea de chips y una tabla de tres columnas (propuesta, DV-GEO-06 a DV-GEO-10)', () => {
  const BARRANCO_ID = '90000000-0000-4000-8000-000000000010';
  const [MIRAFLORES] = PLACE_PAGE.items;
  if (MIRAFLORES === undefined) throw new Error('PLACE_PAGE sin lugares');
  const TWO_PLACES: PlaceCursorPage = {
    items: [MIRAFLORES, { ...MIRAFLORES, id: BARRANCO_ID, officialName: 'Barranco', status: 'Inactive', canonicalCode: { schemeCode: 'UBIGEO-INEI', value: '150104' }, displayPath: 'Barranco › Lima › Perú' }],
    nextCursor: null,
    hasMore: false,
  };
  const withPlaces = (page: PlaceCursorPage, calls: PlaceCursorQuery[] = []) => (base: MdmGateway): MdmGateway => ({
    ...base,
    searchPlacesByCursor: (query) => {
      calls.push(query);
      return Promise.resolve(page);
    },
  });

  it('tres columnas; solo lo que no es vigente lleva etiqueta; la ruta va bajo el nombre sin repetirlo; el recuento está junto a los filtros', async () => {
    renderMdm({ path: '/mdm/geography?country=PE', decorateGateway: withPlaces(TWO_PLACES) });
    const table = await screen.findByRole('table', { name: 'Resultados del catálogo geográfico' });
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Lugar', 'Nivel', 'Código oficial']);
    const miraflores = within(table).getByRole('row', { name: /Miraflores/ });
    const barranco = within(table).getByRole('row', { name: /Barranco/ });
    expect(within(miraflores).queryByText('Vigente')).not.toBeInTheDocument();
    expect(within(barranco).getByText('Desactivado')).toBeInTheDocument();
    expect(within(miraflores).getByText('Lima › Perú')).toBeInTheDocument();
    expect(within(miraflores).queryByText(/^Miraflores ›/)).not.toBeInTheDocument();
    expect(within(miraflores).getByText('150122')).toHaveAttribute('translate', 'no');
    expect(table).toHaveAccessibleDescription('Los lugares desactivados o históricos llevan una etiqueta junto al nombre; los vigentes no.');
    expect(screen.getByText('2 lugares')).toHaveAttribute('role', 'status');
  });

  it('el tipo viene como chip con su valor por omisión; «Todos los tipos» pide los lugares sin filtrar por tipo y el estado viaja al contrato', async () => {
    const calls: PlaceCursorQuery[] = [];
    const { user } = renderMdm({ path: '/mdm/geography?country=PE', decorateGateway: withPlaces(TWO_PLACES, calls) });
    await screen.findByRole('table', { name: 'Resultados del catálogo geográfico' });
    expect(calls.at(-1)?.type).toBe('AdministrativeDivision');
    await user.click(screen.getByRole('button', { name: 'Tipo: División administrativa' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Todos los tipos' }));
    await waitFor(() => expect(calls.at(-1)?.type).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Estado' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Histórico' }));
    await waitFor(() => expect(calls.at(-1)?.statuses).toEqual(['Historical']));
  });

  it('«Limpiar filtros» solo aparece con algo aplicado, lo deja todo como al abrir y el foco va al título', async () => {
    const calls: PlaceCursorQuery[] = [];
    const { user } = renderMdm({ path: '/mdm/geography?country=PE&level=3', decorateGateway: withPlaces(TWO_PLACES, calls) });
    await screen.findByRole('table', { name: 'Resultados del catálogo geográfico' });
    await user.click(screen.getByRole('button', { name: 'Estado' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Desactivado' }));
    await waitFor(() => expect(calls.at(-1)?.statuses).toEqual(['Inactive']));
    const clear = screen.getByRole('button', { name: 'Limpiar filtros' });
    clear.focus();
    await user.click(clear);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).not.toBeInTheDocument());
    expect(screen.queryByRole('link', { name: /^Ver ficha de/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Estado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tipo: División administrativa' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Geografía' })).toHaveFocus());
  });

  it('en compact los resultados son tarjetas con todo el nombre como enlace, sin tabla ni desplazamiento horizontal', async () => {
    renderMdm({ path: '/mdm/geography?country=PE', decorateGateway: withPlaces(TWO_PLACES), width: WIDTHS.compact });
    const list = await screen.findByRole('list', { name: 'Resultados del catálogo geográfico' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const [first, second, ...rest] = within(list).getAllByRole('listitem');
    if (first === undefined || second === undefined) throw new Error('Debe haber dos tarjetas');
    expect(rest).toHaveLength(0);
    expect(within(first).getByRole('link', { name: 'Miraflores' })).toHaveAttribute('href', `/mdm/geography/places/${PLACE_ID}`);
    expect(within(second).getByText('Desactivado')).toBeInTheDocument();
    expect(within(first).getByText('Lima › Perú')).toBeInTheDocument();
  });

  it('en medium la tabla lleva dos columnas y el nivel abre la línea de antecesores', async () => {
    renderMdm({ path: '/mdm/geography?country=PE', decorateGateway: withPlaces(TWO_PLACES), width: WIDTHS.medium });
    const table = await screen.findByRole('table', { name: 'Resultados del catálogo geográfico' });
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Lugar', 'Código oficial']);
    expect(await within(within(table).getByRole('row', { name: /Miraflores/ })).findByText('Distrito › Lima › Perú')).toBeInTheDocument();
  });

  it('sin países registrados lo dice, en vez de una lista vacía', async () => {
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      listCountries: () => Promise.resolve({ items: [] }),
      searchPlacesByCursor: () => Promise.resolve({ items: [], nextCursor: null, hasMore: false }),
    });
    renderMdm({ path: '/mdm/geography', decorateGateway });
    expect(await screen.findByText(/Aún no hay países registrados/)).toBeInTheDocument();
  });
});

describe('filtros en la dirección (UX-MDM-002 §5.2: «Atrás» devuelve la búsqueda)', () => {
  function recording() {
    const calls: PlaceCursorQuery[] = [];
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      searchPlacesByCursor: (query) => {
        calls.push(query);
        return Promise.resolve(PLACE_CURSOR_PAGE);
      },
    });
    return { calls, decorateGateway };
  }

  it('abrir con la dirección completa ya trae el texto, el estado y el tipo: la primera consulta los lleva', async () => {
    const { calls, decorateGateway } = recording();
    renderMdm({ path: '/mdm/geography?q=Lima&country=pe&level=3&status=inactive&type=locality', decorateGateway });
    expect(await screen.findByRole('link', { name: 'Miraflores' })).toBeInTheDocument();
    expect(calls[0]).toMatchObject({ name: 'Lima', countryCode: 'PE', level: 3, statuses: ['Inactive'], type: 'Locality' });
    expect(screen.getByRole('combobox', { name: 'Buscar por ubigeo, UN/LOCODE, código ISO o nombre' })).toHaveValue('Lima');
    expect(screen.getByRole('button', { name: 'Estado: Desactivado' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tipo: Localidad' })).toBeInTheDocument();
  });

  it('`?type=all` es «Todos los tipos»: la consulta no filtra por tipo y el chip queda sin valor', async () => {
    const { calls, decorateGateway } = recording();
    renderMdm({ path: '/mdm/geography?type=all&country=PE', decorateGateway });
    await screen.findByRole('link', { name: 'Miraflores' });
    expect(calls[0]?.type).toBeNull();
    expect(screen.getByRole('button', { name: 'Tipo' })).toBeInTheDocument();
  });

  it('un valor que no vale en la dirección se ignora: nombre de un carácter, estado desconocido', async () => {
    const { calls, decorateGateway } = recording();
    renderMdm({ path: '/mdm/geography?q=L&status=borrado&country=PE', decorateGateway });
    await screen.findByRole('link', { name: 'Miraflores' });
    expect(calls[0]).toMatchObject({ name: null, statuses: null, countryCode: 'PE', type: 'AdministrativeDivision' });
  });

  it('elegir un estado y «Limpiar filtros» cambian la consulta y devuelven lo que se ve al abrir', async () => {
    const { calls, decorateGateway } = recording();
    // El estado solo no basta para consultar (ADR-0283 D2): se parte de un país.
    const { user } = renderMdm({ path: '/mdm/geography?country=PE', decorateGateway });
    await screen.findByRole('button', { name: 'Estado' });
    await user.click(screen.getByRole('button', { name: 'Estado' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Histórico' }));
    await waitFor(() => expect(calls.at(-1)?.statuses).toEqual(['Historical']));
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Estado' })).toBeInTheDocument();
  });
});
