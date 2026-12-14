import { MdmProblemError, type MdmGateway, type MdmRole, type TradeLocationQuery } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

const OWNER = 'RESPONSABLE_MDM';
const ANALYST = 'ANALISTA_DATOS_MAESTROS';

/** Registra cada llamada a TL-01: la regla de carga vacía se prueba contando consultas. */
function spying(calls: TradeLocationQuery[]) {
  return (base: MdmGateway): MdmGateway =>
    overrideGateway(base, {
      searchTradeLocations: (query, options) => {
        calls.push(query);
        return base.searchTradeLocations(query, options);
      },
    });
}

async function openPorts(options: MdmRenderOptions = {}) {
  const rendered = renderMdm({ path: '/mdm/puertos', ...options });
  await screen.findByRole('heading', { level: 1, name: 'Puertos' });
  return rendered;
}

function results(): HTMLElement {
  return screen.getByRole('table', { name: 'Puertos encontrados' });
}

function rowOf(code: string): HTMLElement {
  const row = within(results()).getAllByRole('row').find((item) => within(item).queryByText(code, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${code}`);
  return row;
}

describe('P-CEX-05 Puertos: búsqueda con filtro mínimo (US-CEX-020)', () => {
  it('abre vacía, sin consultar, con la invitación a filtrar y la banda de uso interno', async () => {
    const calls: TradeLocationQuery[] = [];
    await openPorts({ decorateGateway: spying(calls) });
    expect(screen.getByText('Elige un país o escribe al menos 3 caracteres del UN/LOCODE o del nombre para buscar.')).toBeInTheDocument();
    expect(screen.getByText('Datos de UN/LOCODE para uso interno: no se comparten fuera de Organización.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Solo válidos para documentos' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('button', { name: /Exportar/ })).not.toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('la búsqueda es la SearchBar de la suite: un combobox con search view y recientes, no un campo propio', async () => {
    const { user } = await openPorts();
    const bar = screen.getByRole('combobox', { name: 'Buscar por UN/LOCODE o nombre' });
    expect(bar.closest('[role="search"]')).not.toBeNull();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Buscar' })).not.toBeInTheDocument();
    await user.click(bar);
    expect(screen.getByRole('heading', { name: 'Búsquedas recientes' })).toBeVisible();
    await user.type(bar, 'paita{Enter}');
    await screen.findByRole('table', { name: 'Puertos encontrados' });
    await user.clear(bar);
    expect(screen.getByRole('option', { name: 'paita' })).toBeInTheDocument();
  });

  it('«ca» o una función sola no consultan y la pantalla dice qué falta', async () => {
    const calls: TradeLocationQuery[] = [];
    const { user } = await openPorts({ decorateGateway: spying(calls) });
    const bar = screen.getByRole('combobox', { name: 'Buscar por UN/LOCODE o nombre' });
    await user.type(bar, 'ca{Enter}');
    expect(screen.getByText('Escribe al menos 3 caracteres o elige un país.', { selector: '.text-error' })).toBeVisible();
    await user.keyboard('{Escape}{Escape}');
    await user.click(screen.getByRole('button', { name: 'Función' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Puerto' }));
    expect(await screen.findByText(/Falta un filtro que acote la búsqueda/)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it('con «Perú» y sin «Solo válidos» lista los puertos con sus columnas; los inactivos solo con «Incluir inactivos»', async () => {
    const calls: TradeLocationQuery[] = [];
    const { user } = await openPorts({ decorateGateway: spying(calls) });
    await user.click(screen.getByRole('button', { name: 'País' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Perú' }));
    await user.click(screen.getByRole('button', { name: 'Solo válidos para documentos' }));
    await screen.findByRole('table', { name: 'Puertos encontrados' });
    await waitFor(() => expect(calls.at(-1)).toMatchObject({ countryCode: 'PE', usableInTradeDocuments: null }));
    expect(within(results()).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['UN/LOCODE', 'Nombre', 'División', 'Funciones', 'Estado UNECE', 'Válido para documentos', 'Origen', 'Estado']);
    expect(await within(results()).findByText('PEDES')).toBeInTheDocument();
    expect(within(rowOf('PEDES')).getByText('Paso de frontera (heredada)')).toBeInTheDocument();
    expect(within(rowOf('PEDES')).getByText('No')).toBeInTheDocument();
    expect(within(rowOf('PECHY')).getByText('Manual')).toBeInTheDocument();
    expect(within(rowOf('PEPAI')).getByRole('link', { name: 'PEPAI' })).toHaveAttribute('href', '/mdm/puertos/PEPAI');
    expect(within(results()).queryByText('PESVY')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Incluir inactivos' }));
    expect(await within(results()).findByText('PESVY')).toBeInTheDocument();
    expect(within(rowOf('PESVY')).getByText('Inactivo')).toBeInTheDocument();
  });

  it('la barra sugiere el país que coincide y elegirlo lo aplica como filtro', async () => {
    const calls: TradeLocationQuery[] = [];
    const { user } = await openPorts({ decorateGateway: spying(calls) });
    await user.type(screen.getByRole('combobox', { name: 'Buscar por UN/LOCODE o nombre' }), 'peru');
    await user.click(await screen.findByRole('option', { name: /^Perú \(PE\)/ }));
    expect(screen.getByRole('button', { name: /^País/ })).toHaveTextContent('Perú');
    await screen.findByRole('table', { name: 'Puertos encontrados' });
    expect(calls.at(-1)).toMatchObject({ countryCode: 'PE', name: null });
  });

  it('«PECLL» encuentra el código exacto primero y busca también por nombre; la barra ofrece abrir su ficha', async () => {
    const calls: TradeLocationQuery[] = [];
    const { user } = await openPorts({ decorateGateway: spying(calls) });
    const bar = screen.getByRole('combobox', { name: 'Buscar por UN/LOCODE o nombre' });
    await user.type(bar, 'PECLL');
    // El atajo llega cuando MDM confirma que el UN/LOCODE existe, con el nombre del puerto.
    expect(await screen.findByRole('option', { name: /^PECLL · .*Abrir la ficha del puerto/ })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    await screen.findByRole('table', { name: 'Puertos encontrados' });
    expect(calls.map((query) => [query.unLocode, query.name])).toEqual([['PECLL', null], [null, 'PECLL']]);
    expect(within(within(results()).getAllByRole('row')[1] ?? results()).getByText('PECLL')).toBeInTheDocument();
  });

  it('RS-05: un nombre con forma de UN/LOCODE que no existe («paita» → PAITA) no ofrece la ficha, solo «Buscar»', async () => {
    const asked: string[] = [];
    let settled: Promise<unknown> = Promise.resolve();
    const decorateGateway = (base: MdmGateway) =>
      overrideGateway(base, {
        resolvePlace: (query, options) => {
          asked.push(query.value);
          const answer = base.resolvePlace(query, options);
          settled = answer.catch(() => null);
          return answer;
        },
      });
    const { user } = await openPorts({ decorateGateway });
    await user.type(screen.getByRole('combobox', { name: 'Buscar por UN/LOCODE o nombre' }), 'paita');
    await waitFor(() => expect(asked).toContain('PAITA'));
    await settled;
    expect(await screen.findByRole('option', { name: /Buscar «paita»/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Abrir la ficha del puerto/ })).not.toBeInTheDocument();
  });

  it('sin resultados lo dice distinto del estado inicial, con «Quitar filtros»', async () => {
    const { user } = await openPorts();
    await user.type(screen.getByRole('combobox', { name: 'Buscar por UN/LOCODE o nombre' }), 'zzzz{Enter}');
    expect(await screen.findByText('Ningún puerto coincide con estos filtros')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText('Elige un país o escribe al menos 3 caracteres del UN/LOCODE o del nombre para buscar.')).toBeInTheDocument();
  });

  it('una dirección antigua sin filtro que acote no consulta y explica qué falta; un 422 del servidor, igual', async () => {
    const calls: TradeLocationQuery[] = [];
    const first = renderMdm({ path: '/mdm/puertos?funcion=puerto', decorateGateway: spying(calls) });
    expect(await screen.findByText(/Falta un filtro que acote la búsqueda/)).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    first.unmount();
    renderMdm({
      path: '/mdm/puertos?pais=PE',
      decorateGateway: (base) =>
        overrideGateway(base, {
          searchTradeLocations: () =>
            Promise.reject(new MdmProblemError({ status: 422, code: 'validation.filter_required', title: 'Falta el filtro mínimo', detail: null, instance: 'x', errors: {}, query: { requiredFilters: ['countryCode', 'unLocode', 'name'] } }, 'x')),
        }),
    });
    expect(await screen.findByText(/Falta un filtro que acote la búsqueda/)).toBeInTheDocument();
  });

  it.each<[MdmRole, boolean, boolean]>([
    [OWNER, true, true],
    [ANALYST, false, true],
    ['CONSULTOR', false, false],
  ])('%s: «Nuevo puerto» %s e «Importar UN/LOCODE» %s (SU-CEX-02)', async (role, canCreate, canImport) => {
    await openPorts({ role });
    expect(screen.queryByRole('button', { name: 'Nuevo puerto' }) !== null).toBe(canCreate);
    expect(screen.queryByRole('button', { name: 'Importar UN/LOCODE' }) !== null).toBe(canImport);
  });

  it('el responsable ve la insignia de lotes pendientes de aprobar en «Importaciones»', async () => {
    await openPorts({ role: OWNER });
    const link = screen.getByRole('link', { name: /Importaciones/ });
    await waitFor(() => expect(link).toHaveAccessibleName(/^Importaciones\s*1 lote pendiente de aprobar$/));
  });
});

describe('P-CEX-06 Ficha del puerto (US-CEX-021 y 024)', () => {
  it('muestra UN/LOCODE, división, funciones, estado UNECE, validez, origen de UNECE, uso interno y el enlace a Geografía', async () => {
    renderMdm({ path: '/mdm/puertos/PEPAI' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Paita' })).toBeInTheDocument();
    expect(screen.getByText(/PEPAI/)).toBeInTheDocument();
    expect(screen.getByText('Uso interno')).toBeInTheDocument();
    expect(screen.getByText('Importado de UNECE UN/LOCODE 2024-2')).toBeInTheDocument();
    expect(screen.getByText('Adoptado por un organismo internacional')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Ver en Geografía' })[0]).toHaveAttribute('href', '/mdm/geografia/lugares/90000000-0000-4000-8000-000000000801');
  });

  it('un puerto manual dice quién lo dio de alta; uno no válido dice por qué', async () => {
    const first = renderMdm({ path: '/mdm/puertos/PECHY' });
    expect(await screen.findByText(/^Alta manual por carmen\.rios el /)).toBeInTheDocument();
    expect(screen.getByText('Estado UNECE en estudio o no reconocido.')).toBeInTheDocument();
    first.unmount();
    renderMdm({ path: '/mdm/puertos/PEDES' });
    expect(await screen.findByText('Solo función frontera heredada.')).toBeInTheDocument();
  });

  it('un UN/LOCODE que no existe es «No encontramos el puerto» con «Volver a Puertos»', async () => {
    renderMdm({ path: '/mdm/puertos/PEZZZ' });
    expect(await screen.findByRole('heading', { level: 1, name: 'No encontramos el puerto PEZZZ' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a Puertos' })).toHaveAttribute('href', '/mdm/puertos');
  });

  it('el analista desactiva con D-CEX-11 (foco en «Cancelar») y reactiva; no ve «Editar»', async () => {
    const { user } = renderMdm({ path: '/mdm/puertos/PEPAI', role: ANALYST });
    await screen.findByRole('heading', { level: 1, name: 'Paita' });
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Desactivar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Desactivar Paita (PEPAI)?' });
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    expect(within(dialog).getByText(/Los registros que ya lo usan no cambian/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Desactivar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Inactivo')).toBeInTheDocument();
    expect(screen.getByText('Válido para documentos: No')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reactivar' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Reactivar' }));
    expect(await screen.findByText('Activo')).toBeInTheDocument();
  });
});

describe('D-CEX-10: alta y corrección de un puerto (US-CEX-022 y 023)', () => {
  it('el responsable da de alta con país fijo, división del país, función, estado y motivo; se abre la ficha manual', async () => {
    const { user } = await openPorts({ role: OWNER });
    await user.click(screen.getByRole('button', { name: 'Nuevo puerto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo puerto' });
    const code = within(dialog).getByRole('textbox', { name: /^UN\/LOCODE/ });
    await user.type(code, '1ab');
    await user.click(within(dialog).getByRole('button', { name: 'Dar de alta' }));
    // La validación se pinta tras el envío: se espera al nuevo render (bajo carga, la aserción síncrona era intermitente).
    await waitFor(() => expect(code).toHaveAccessibleDescription('Los tres últimos caracteres son letras o dígitos del 2 al 9.'));
    expect(within(dialog).getAllByText('Elige al menos una función.').length).toBeGreaterThan(0);
    expect(within(dialog).getAllByText('Indica por qué das de alta este puerto fuera de la importación.').length).toBeGreaterThan(0);
    expect(within(dialog).queryByRole('checkbox', { name: 'Paso de frontera' })).not.toBeInTheDocument();
    await user.clear(code);
    await user.type(code, 'xyz');
    await user.type(within(dialog).getByRole('textbox', { name: /^Nombre oficial/ }), 'Puerto de prueba');
    await user.type(within(dialog).getByRole('combobox', { name: /División que lo contiene/ }), 'Paita');
    await user.click((await within(dialog).findAllByRole('option', { name: /^Paita › Paita › Piura/ }))[0] ?? dialog);
    await user.click(within(dialog).getByRole('checkbox', { name: 'Puerto' }));
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /Estado UNECE/ }), 'RQ');
    expect(within(dialog).getByText('Con este estado o estas funciones no quedará válido para documentos.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: /^Motivo/ }), 'Aún no figura en UNECE');
    await user.click(within(dialog).getByRole('button', { name: 'Dar de alta' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Puerto de prueba' })).toBeInTheDocument();
    expect(screen.getByText(/^Alta manual por /)).toBeInTheDocument();
  });

  it('un UN/LOCODE ya usado, aunque esté inactivo, es 409 en su campo con enlace', async () => {
    const { user } = await openPorts({ role: OWNER });
    await user.click(screen.getByRole('button', { name: 'Nuevo puerto' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo puerto' });
    await user.type(within(dialog).getByRole('textbox', { name: /^UN\/LOCODE/ }), 'svy');
    await user.type(within(dialog).getByRole('textbox', { name: /^Nombre oficial/ }), 'Otro');
    await user.type(within(dialog).getByRole('combobox', { name: /División que lo contiene/ }), 'Paita');
    await user.click((await within(dialog).findAllByRole('option', { name: /^Paita › Paita › Piura/ }))[0] ?? dialog);
    await user.click(within(dialog).getByRole('checkbox', { name: 'Puerto' }));
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /Estado UNECE/ }), 'AI');
    await user.type(within(dialog).getByRole('textbox', { name: /^Motivo/ }), 'Prueba');
    await user.click(within(dialog).getByRole('button', { name: 'Dar de alta' }));
    expect(await within(dialog).findByRole('link', { name: 'Ver PESVY' })).toHaveAttribute('href', '/mdm/puertos/PESVY');
    expect(within(dialog).getByRole('textbox', { name: /^UN\/LOCODE/ })).toHaveAccessibleDescription(/Este UN\/LOCODE ya identifica a otro lugar/);
  });

  it('corregir: el UN/LOCODE como texto, aviso de importación y 412 con el borrador conservado', async () => {
    const store = new MdmMockStore();
    const { user } = renderMdm({ path: '/mdm/puertos/PEPAI', role: OWNER, store });
    await screen.findByRole('heading', { level: 1, name: 'Paita' });
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Editar Paita (PEPAI)' });
    expect(within(dialog).queryByRole('textbox', { name: /^UN\/LOCODE/ })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/La próxima importación de UNECE mostrará esta corrección/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('checkbox', { name: 'Ferrocarril' }));
    await user.type(within(dialog).getByRole('textbox', { name: /^Motivo/ }), 'Tiene línea férrea');
    const place = store.geoPlaces.get('90000000-0000-4000-8000-000000000801');
    if (place === undefined) throw new Error('Falta PEPAI');
    place.version += 1;
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await within(dialog).findByText('Este puerto cambió mientras lo editabas. Tus cambios siguen aquí.')).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Ferrocarril' })).toBeChecked();
    await user.click(within(dialog).getByRole('button', { name: 'Recargar y revisar' }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Ferrocarril')).toBeInTheDocument();
  });
});
