import type { MdmGateway } from '@mdm/contracts';
import { MdmMockStore, mockUuid } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { chooseOption } from '../../../testing/choose-option.ts';
import { renderMdm } from '../../../testing/mdm-harness.tsx';

/** Estado inicial de la regla «listados vacíos por defecto»: sin filtros no se consulta. */
const IDLE = 'Busca un socio de negocio para ver resultados.';
const EMPTY_FILTERS = 'Ningún socio de negocio coincide con estos filtros.';

/** Códigos de la tabla de resultados, en orden. */
async function resultCodes(): Promise<string[]> {
  const table = await screen.findByRole('table', { name: /^Socios de negocio, \d+ resultados?$/ });
  return within(table)
    .getAllByRole('link')
    .map((link) => link.textContent);
}

function rowOf(code: string): HTMLElement {
  const row = screen.getByRole('link', { name: code }).closest('tr');
  if (row === null) throw new Error(`Sin fila para ${code}`);
  return row;
}

/** Registra cada consulta de P-01 sin perder el resto del gateway (sus métodos viven en el prototipo). */
function spyListParties(calls: (query: unknown) => void): (base: MdmGateway) => MdmGateway {
  return (base) =>
    Object.assign(Object.create(base) as MdmGateway, {
      listParties: (...args: Parameters<MdmGateway['listParties']>) => {
        calls(args[0]);
        return base.listParties(...args);
      },
    });
}

describe('P-MDM-01 Socios de negocio', () => {
  it('lista los socios de negocio por código, de 20 en 20, con su estado en texto y el código como enlace a la ficha', async () => {
    // 53 de la semilla general más las cinco instituciones portuarias de PROP-MDM-008 §7, todas activas.
    renderMdm({ path: '/mdm/business-partners?status=active' });
    expect(screen.getByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeInTheDocument();
    expect(await screen.findByText('65 socios de negocio')).toBeInTheDocument();
    const codes = await resultCodes();
    expect(codes).toHaveLength(20);
    expect(codes[0]).toBe('ACME');
    expect(codes).not.toContain('IMPORTADORA-ORIENTE');
    expect(within(rowOf('ACME')).getByText('Activo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ACME' })).toHaveAttribute('href', expect.stringMatching(/^\/mdm\/business-partners\/[0-9a-f-]{36}$/));
    expect(screen.getByRole('columnheader', { name: /Código/ })).toHaveAttribute('aria-sort', 'ascending');
    expect(document.title).toBe('Socios de negocio · MDM · Suite');
  });

  it('al abrir no consulta: muestra el estado inicial que invita a filtrar y no llama a listParties', async () => {
    const calls = vi.fn();
    renderMdm({ decorateGateway: spyListParties(calls) });
    expect(await screen.findByText(IDLE)).toBeInTheDocument();
    expect(screen.getByText('Escribe un nombre, un código o un identificador, o elige un rol o un estado.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(calls).not.toHaveBeenCalled();
  });

  it('al aplicar un filtro sí consulta', async () => {
    const calls = vi.fn();
    const { user } = renderMdm({ decorateGateway: spyListParties(calls) });
    await screen.findByText(IDLE);
    await user.click(screen.getByRole('button', { name: 'Estado' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Archivado' }));
    expect(await screen.findByText('5 socios de negocio')).toBeInTheDocument();
    expect(calls).toHaveBeenCalledTimes(1);
    expect(calls).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'Archived' }));
  });

  it('busca por texto al pulsar Intro y muestra la suspendida con su etiqueta', async () => {
    const { user } = renderMdm();
    await screen.findByText(IDLE);
    await user.type(screen.getByRole('combobox', { name: 'Buscar por código, razón social, nombre o identificador' }), 'translima{Enter}');
    expect(await screen.findByText('1 socio de negocio')).toBeInTheDocument();
    expect(await resultCodes()).toEqual(['TRANSLIM']);
    expect(within(rowOf('TRANSLIM')).getByText('Suspendido')).toBeInTheDocument();
  });

  it('filtra por rol vigente: un rol vencido no cuenta', async () => {
    const { user } = renderMdm();
    await screen.findByText(IDLE);
    await user.click(screen.getByRole('button', { name: 'Rol: Todos los roles' }));
    await user.click(await screen.findByRole('checkbox', { name: 'Transportista' }));
    expect(await screen.findByRole('button', { name: 'Rol: Transportista' })).toBeInTheDocument();
    // 9: LINEA-MARITIMA-ANDINA pasó a ser Línea naviera (G-786) y ya no cuenta como Transportista.
    expect(await screen.findByText('9 socios de negocio')).toBeInTheDocument();
    const carriers = await resultCodes();
    expect(carriers).toContain('COURIER-ANDINO-EXPRESS');
    expect(carriers).not.toContain('CISTERNAS-DEL-SUR');
    expect(carriers).not.toContain('AGROEXPORT-NORTE');
    expect(screen.getByRole('button', { name: 'Limpiar filtros' })).toBeInTheDocument();
  });

  it('filtra por VARIOS roles (alguno de ellos, O25): se leen de la URL, se envían repetidos y se quitan con el teclado', async () => {
    const calls = vi.fn();
    const { user } = renderMdm({ path: '/mdm/business-partners?role=CUSTOMER&role=CARRIER&role=%3Cscript%3E', decorateGateway: spyListParties(calls) });
    // La URL es entrada no confiable: lo que no es un código se descarta; los roles quedan ordenados.
    expect(await screen.findByRole('button', { name: 'Rol: Transportista y Cliente' })).toBeInTheDocument();
    await waitFor(() => expect(calls).toHaveBeenLastCalledWith(expect.objectContaining({ roleTypeCode: null, roleTypeCodes: ['CARRIER', 'CUSTOMER'] })));
    const both = await screen.findByText(/^\d+ socios de negocio$/);
    const bothCount = Number(both.textContent.split(' ')[0]);

    await user.click(screen.getByRole('button', { name: 'Rol: Transportista y Cliente' }));
    const group = screen.getByRole('group', { name: 'Rol' });
    expect(within(group).getByRole('checkbox', { name: 'Transportista' })).toBeChecked();
    expect(within(group).getByRole('checkbox', { name: 'Cliente' })).toBeChecked();
    await user.click(within(group).getByRole('checkbox', { name: 'Cliente' }));
    expect(await screen.findByRole('button', { name: 'Rol: Transportista' })).toBeInTheDocument();
    await waitFor(() => expect(calls).toHaveBeenLastCalledWith(expect.objectContaining({ roleTypeCodes: ['CARRIER'] })));
    // «Alguno de ellos»: con un rol menos no hay más organizaciones que con los dos.
    const one = await screen.findByText(/^\d+ socios? de negocio/);
    expect(Number(one.textContent.split(' ')[0])).toBeLessThanOrEqual(bothCount);
    // Escape cierra el menú y devuelve el foco al chip.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Rol: Transportista' })).toHaveFocus();
  });

  it('opciones de búsqueda: el rol admite varios, con ayuda, y se aplican juntos', async () => {
    const calls = vi.fn();
    const { user } = renderMdm({ decorateGateway: spyListParties(calls) });
    await screen.findByText(IDLE);
    await user.click(screen.getByRole('button', { name: 'Opciones de búsqueda' }));
    const dialog = screen.getByRole('dialog', { name: 'Opciones de búsqueda' });
    const field = within(dialog).getByRole('button', { name: /Roles vigentes/ });
    expect(field).toHaveAccessibleName(/Todos los roles/);
    expect(within(dialog).getByText('Socios de negocio que tengan alguno de los roles elegidos. Hasta 10.')).toBeInTheDocument();
    await user.click(field);
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Transportista' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Cliente' }));
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(calls).toHaveBeenLastCalledWith(expect.objectContaining({ roleTypeCodes: ['CARRIER', 'CUSTOMER'] })));
    expect(await screen.findByRole('button', { name: 'Rol: Transportista y Cliente' })).toBeInTheDocument();
  });

  it('opciones de búsqueda: el país del socio de negocio (0.13.0, G-764) se aplica con su chip y se quita', async () => {
    const calls = vi.fn();
    const { user } = renderMdm({ decorateGateway: spyListParties(calls) });
    await screen.findByText(IDLE);
    await user.click(screen.getByRole('button', { name: 'Opciones de búsqueda' }));
    const dialog = screen.getByRole('dialog', { name: 'Opciones de búsqueda' });
    expect(within(dialog).getByText(/Socios de negocio cuyo identificador principal es de ese país/)).toBeInTheDocument();
    const country = within(dialog).getByRole('combobox', { name: 'País del socio de negocio' });
    await waitFor(() => expect(country).toBeEnabled());
    await chooseOption(user, country, 'Perú');
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));

    await waitFor(() => expect(calls).toHaveBeenLastCalledWith(expect.objectContaining({ countryCode: 'PE', identifier: null })));
    expect(await screen.findByRole('button', { name: 'Quitar el filtro de país PE' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Opciones de búsqueda, 1 aplicado' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar el filtro de país PE' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Quitar el filtro de país PE' })).not.toBeInTheDocument());
    expect(await screen.findByText(IDLE)).toBeInTheDocument();
  });

  it.each([
    ['CL', 'CL-RUT'],
    ['PE', 'PE-RUC'],
  ])('opciones de búsqueda: el identificador nace en el país del tenant (%s) y su esquema fiscal, también al restablecer (G-776)', async (countryCode, scheme) => {
    const { user } = renderMdm({ tenantRegion: { countryCode } });
    await screen.findByText(IDLE);
    await user.click(screen.getByRole('button', { name: 'Opciones de búsqueda' }));
    const dialog = screen.getByRole('dialog', { name: 'Opciones de búsqueda' });
    const country = within(dialog).getByRole('combobox', { name: 'País' });
    await waitFor(() => expect(country).toHaveValue(countryCode));
    expect(within(dialog).getByRole('combobox', { name: 'Esquema' })).toHaveValue(scheme);
    await user.selectOptions(country, countryCode === 'CL' ? 'PE' : 'CL');
    await user.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    expect(country).toHaveValue(countryCode);
  });

  it('opciones de búsqueda: la unidad de negocio (PROP-MDM-006 §9.3) lista las empresas del grupo que la operan hoy', async () => {
    const calls = vi.fn();
    const { user } = renderMdm({ decorateGateway: spyListParties(calls) });
    await screen.findByText(IDLE);
    await user.click(screen.getByRole('button', { name: 'Opciones de búsqueda' }));
    const dialog = screen.getByRole('dialog', { name: 'Opciones de búsqueda' });
    await user.click(within(dialog).getByRole('button', { name: /Unidad de negocio/ }));
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Depósito (propuesta)' }));
    await user.keyboard('{Escape}');
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(calls).toHaveBeenLastCalledWith(expect.objectContaining({ businessUnitCodes: ['DEPOT'] })));
    expect(await resultCodes()).toEqual(['ORG']);
  });

  it('filtra por estado: las archivadas solo aparecen si se piden', async () => {
    const { user } = renderMdm();
    await screen.findByText(IDLE);
    await user.click(screen.getByRole('button', { name: 'Estado' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Archivado' }));
    // Las dos que el simulador tenía fusionadas son archivadas: mdm-api no produce `Merged` todavía (G-537, D-962).
    expect(await screen.findByText('5 socios de negocio')).toBeInTheDocument();
    expect(await resultCodes()).toEqual(['CONFECCIONES-LA-VICTORIA', 'IMPORTADORA-FRONTERA-SUR', 'IMPORTADORA-ORIENTE', 'IMPORTADORA-ORIENTE-2', 'REFRIGERADOS-PAITA']);
    expect(within(rowOf('IMPORTADORA-ORIENTE')).getByText('Archivado')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(await screen.findByText(IDLE)).toBeInTheDocument();
  });

  it('un RUC escrito en la barra se sugiere como búsqueda exacta: Intro la aplica como chip y encuentra también la archivada', async () => {
    const calls = vi.fn();
    const decorateGateway = spyListParties(calls);
    const { user } = renderMdm({ decorateGateway });
    await screen.findByText(IDLE);
    const bar = screen.getByRole('combobox', { name: 'Buscar por código, razón social, nombre o identificador' });
    const before = calls.mock.calls.length;
    await user.type(bar, '20471471471');
    // Teclear no busca (WCAG 3.2.2): solo sugiere.
    expect(calls.mock.calls.length).toBe(before);
    await screen.findByRole('option', { name: 'Buscar PE-RUC 20471471471' });
    const listbox = screen.getByRole('listbox');
    expect(within(listbox).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Buscar PE-RUC 20471471471',
      'Buscar «20471471471» en código, razón social y nombre',
    ]);
    expect(within(listbox).getByRole('option', { name: 'Buscar PE-RUC 20471471471' })).toHaveAttribute('aria-selected', 'true');
    await user.keyboard('{Enter}');
    expect(await resultCodes()).toEqual(['IMPORTADORA-ORIENTE']);
    expect(calls).toHaveBeenLastCalledWith(expect.objectContaining({ identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20471471471' }, search: null }));
    expect(bar).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Opciones de búsqueda, 1 aplicado' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar PE-RUC 20471471471' }));
    expect(await screen.findByText(IDLE)).toBeInTheDocument();
  });

  it('opciones de búsqueda: el identificador incompleto no se envía y dice qué falta; completo se aplica', async () => {
    const calls = vi.fn();
    const decorateGateway = spyListParties(calls);
    const { user } = renderMdm({ decorateGateway });
    await screen.findByText(IDLE);
    const options = screen.getByRole('button', { name: 'Opciones de búsqueda' });
    await user.click(options);
    const dialog = screen.getByRole('dialog', { name: 'Opciones de búsqueda' });
    expect(within(dialog).getByRole('textbox', { name: 'Contiene' })).toHaveFocus();
    await within(within(dialog).getByRole('combobox', { name: 'País' })).findByRole('option', { name: 'Chile' });
    await user.type(within(dialog).getByRole('textbox', { name: 'Valor' }), '20471471471');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'País' }), 'Chile');
    const before = calls.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    const scheme = within(dialog).getByRole('combobox', { name: 'Esquema' });
    expect(scheme).toHaveAttribute('aria-invalid', 'true');
    expect(scheme).toHaveAccessibleDescription('Indica también el esquema para buscar por identificador.');
    expect(scheme).toHaveFocus();
    expect(calls.mock.calls.length).toBe(before);
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'País' }), 'Perú');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Esquema' }), 'Registro Único de Contribuyentes');
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    expect(await resultCodes()).toEqual(['IMPORTADORA-ORIENTE']);
    expect(calls).toHaveBeenLastCalledWith(expect.objectContaining({ identifier: { countryCode: 'PE', schemeCode: 'PE-RUC', value: '20471471471' } }));
    expect(screen.getByRole('button', { name: 'Quitar PE-RUC 20471471471' })).toBeInTheDocument();
  });

  it('vacío por texto: lo dice con el texto buscado y ofrece buscar por identificador', async () => {
    const { user } = renderMdm({ path: '/mdm/business-partners?q=zzz' });
    expect(await screen.findByText('Ningún socio de negocio coincide con «zzz».')).toBeInTheDocument();
    expect(screen.getByText('Prueba con el identificador: es la búsqueda más segura.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Buscar por identificador' }));
    const value = within(screen.getByRole('dialog', { name: 'Opciones de búsqueda' })).getByRole('textbox', { name: 'Valor' });
    expect(value).toHaveValue('zzz');
    expect(value).toHaveFocus();
  });

  it('vacío por identificador: lleva el identificador al alta (WCAG 3.3.7)', async () => {
    renderMdm({ path: '/mdm/business-partners?country=PE&scheme=PE-RUC&value=20101010105' });
    expect(await screen.findByText('No hay ningún socio de negocio con PE-RUC 20101010105, ni vigente ni vencido.')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Nuevo socio de negocio' });
    expect(links.map((link) => link.getAttribute('href'))).toContain('/mdm/business-partners/new?country=PE&scheme=PE-RUC&value=20101010105');
  });

  it('vacío inicial: el maestro sin socios de negocio', async () => {
    renderMdm({ path: '/mdm/business-partners?status=active', settings: { mode: 'empty' } });
    // Con el maestro vacío, tras filtrar, el aviso es el de filtros sin resultados («Aún no hay…» ya no es alcanzable).
    expect(await screen.findByText(EMPTY_FILTERS)).toBeInTheDocument();
    // El contador va en la barra de resultados (UI-SUITE-001 §4.2): sin resultados no se pinta «0 organizaciones».
    expect(screen.queryByText(/\d+ socios? de negocio/)).not.toBeInTheDocument();
  });

  it('error: aviso con «Reintentar» y nunca una lista parcial', async () => {
    renderMdm({ path: '/mdm/business-partners?status=active', settings: { mode: 'error' } });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('No pudimos cargar los socios de negocio.');
    expect(within(alert).getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('una respuesta fuera de contrato falla cerrado: se muestra el error, no datos a medias', async () => {
    const decorateGateway = (base: MdmGateway): MdmGateway => ({
      ...base,
      listParties: async (query, options) => {
        const page = await base.listParties(query, options);
        // Aserción justificada: la prueba rompe a propósito el contrato de la respuesta.
        return { ...page, items: [{ ...page.items[0], status: 'Borrada' }] } as unknown as typeof page;
      },
    });
    renderMdm({ path: '/mdm/business-partners?status=active', decorateGateway });
    expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar los socios de negocio.');
    expect(screen.queryByRole('link', { name: 'ACME' })).not.toBeInTheDocument();
  });

  it('ordena por código descendente y pagina', async () => {
    const { user } = renderMdm({ path: '/mdm/business-partners?status=active' });
    await screen.findByText('65 socios de negocio');
    await user.click(screen.getByRole('button', { name: /^Código/ }));
    await waitFor(() => expect(screen.getByRole('columnheader', { name: /Código/ })).toHaveAttribute('aria-sort', 'descending'));
    expect((await resultCodes())[0]).toBe('UNILOG');
    await user.click(screen.getByRole('button', { name: /^Código/ }));
    await user.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(await screen.findByText('21–40 de 65')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(await screen.findByText('41–60 de 65')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Página siguiente' }));
    await waitFor(async () => expect((await resultCodes()).at(-1)).toBe('UNILOG'));
    expect(await resultCodes()).toHaveLength(5);
    expect(screen.getByText('61–65 de 65')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
  });

  it('compact: lista de tarjetas con «Cargar más», sin tabla', async () => {
    const { user } = renderMdm({ path: '/mdm/business-partners?status=active', width: WIDTHS.compact });
    expect(await screen.findByText('65 socios de negocio')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: /^Socios de negocio, \d+ resultados?$/ });
    expect(within(list).getByRole('link', { name: 'ACME' })).toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')).toHaveLength(20);
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(40));
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(60));
    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(65));
    expect(screen.queryByRole('button', { name: 'Cargar más' })).not.toBeInTheDocument();
  });

  it('la acción «Nuevo socio de negocio» solo se ofrece a quien puede registrar (supuesto SU-MDM-02)', async () => {
    renderMdm({ path: '/mdm/business-partners?status=active', role: 'CONSULTOR' });
    await screen.findByText('65 socios de negocio');
    expect(screen.queryByRole('link', { name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
  });

  it('abre la ficha desde el código y vuelve a la lista', async () => {
    const { user } = renderMdm({ path: '/mdm/business-partners?q=organizacion' });
    await user.click(await screen.findByRole('link', { name: 'ORG' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'ORG' })).toBeInTheDocument();
    expect(screen.getAllByText('ORG S.A.').length).toBeGreaterThan(0);
    expect(screen.getByText('PE-RUC 20100412447')).toBeInTheDocument();
    // El enlace de vuelta de la ficha, no el destino del riel.
    await user.click(within(screen.getByRole('main')).getByRole('link', { name: 'Socios de negocio' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeInTheDocument();
  });
});

describe('P-MDM-02 y rutas de MDM', () => {
  it('un socio de negocio inexistente es «no encontrada» con vuelta a Socios de negocio', async () => {
    renderMdm({ path: '/mdm/business-partners/00000000-0000-4000-8000-000000000000' });
    expect(await screen.findByText('No encontramos el socio de negocio. Puede que el enlace esté mal.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Socios de negocio' })).toHaveAttribute('href', '/mdm/business-partners');
  });

  it('un socio de negocio archivado se lee con su aviso de solo lectura', async () => {
    // IMPORTADORA-ORIENTE: la archivada de los datos de ejemplo.
    renderMdm({ path: `/mdm/business-partners/${mockUuid('b0000000', 24)}` });
    expect(await screen.findByRole('heading', { level: 1, name: 'IMPORTADORA-ORIENTE' })).toBeInTheDocument();
    expect(screen.getByText(/^Socio de negocio archivado el .+\d{1,2}:\d{2}:\d{2}(\s[ap]\.\sm\.)?; se muestra en solo lectura\.$/)).toBeInTheDocument();
  });

  it('/mdm lleva a Socios de negocio y una dirección desconocida es el 404 de MDM', async () => {
    const first = renderMdm({ path: '/mdm' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Socios de negocio' })).toBeInTheDocument();
    first.unmount();
    renderMdm({ path: '/mdm/otra-cosa' });
    expect(await screen.findByText('La dirección que abriste no existe en MDM.')).toBeInTheDocument();
  });

  it('U18: /socios de negocio/{id}/roles lleva a la sección de la ficha; una sección que no existe es el 404 de MDM', async () => {
    const store = new MdmMockStore();
    const partyId = [...store.parties.values()].find((item) => item.code === 'ACME')?.id ?? '';
    const first = renderMdm({ path: `/mdm/business-partners/${partyId}/roles`, store });
    expect(await screen.findByRole('heading', { level: 1, name: 'ACME' })).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: /^Roles/ })).toHaveAttribute('aria-selected', 'true');
    first.unmount();
    renderMdm({ path: `/mdm/business-partners/${partyId}/inventada`, store });
    expect(await screen.findByText('La dirección que abriste no existe en MDM.')).toBeInTheDocument();
  });
});
