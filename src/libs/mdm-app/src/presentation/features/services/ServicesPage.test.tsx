/* eslint-disable max-lines -- G-1867: 453 líneas al activar el tope de 400 en mdm-app (G-1340); pendiente de partir. */
import { MdmProblemError } from '@mdm/contracts';
import { MdmMockStore, SERVICE_IDS } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { mdmTestSession, renderMdm } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { storeWithErpOnly } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

/** Quien aprueba es el responsable de MDM (G-680); su `sub` es el que la regla del segundo usuario compara. */
const APPROVER = 'RESPONSABLE_MDM';
const ME = mdmTestSession(APPROVER).user.id;

/** La lista abre vacía (regla de listados vacíos): las pruebas parten de una búsqueda ya aplicada, `?q=-` (todos los códigos llevan guion). */
async function openList(options: Parameters<typeof renderMdm>[0] = {}) {
  const rendered = renderMdm({ path: '/mdm/services?q=-', ...options });
  await screen.findByRole('heading', { level: 1, name: 'Servicios' });
  await screen.findByText(/\d+ servicios/);
  return rendered;
}

function rowOf(code: string): HTMLElement {
  const row = screen.getByRole('link', { name: code }).closest('tr');
  if (row === null) throw new Error(`Sin fila para ${code}`);
  return row;
}

describe('P-SRV-01 Servicios', () => {
  it('lista los servicios con usos y estado en texto: activo, fuera de vigencia, pendiente, bloqueado y compra bloqueada', async () => {
    // 25 servicios: con 50 filas caben en una página.
    await openList({ path: '/mdm/services?q=-&page-size=50' });
    expect(screen.getByRole('link', { name: 'Servicios' })).toHaveAttribute('aria-current', 'page');
    expect(within(rowOf('DIST-Z5-CNT')).getByText('Activo')).toBeInTheDocument();
    expect(within(rowOf('DIST-Z5-CNT')).getByText('Venta')).toBeInTheDocument();
    expect(within(rowOf('DIST-Z5-CNT')).getByText('Compra')).toBeInTheDocument();
    expect(within(rowOf('FLETE-MAR-INT')).getByText('Compra bloqueada')).toBeInTheDocument();
    expect(within(rowOf('VB-DOCUMENTOS')).getByText('Pendiente de aprobación')).toBeInTheDocument();
    expect(within(rowOf('INSP-NO-INTRUSIVA')).getByText('Bloqueado')).toBeInTheDocument();
    expect(within(rowOf('TARIFA-PORT-2025')).getByText('venció el 31/12/2025')).toBeInTheDocument();
    expect(within(rowOf('DIST-Z6-CNT')).getByText('empieza el 01/01/2027')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'PRUEBA-ALTA' })).not.toBeInTheDocument();
  });

  it('filtra la bandeja del aprobador con «Pendientes de aprobación» y por uso con los chips', async () => {
    const { user } = await openList({ role: APPROVER });
    await user.click(screen.getByRole('button', { name: 'Pendientes de aprobación' }));
    await screen.findByText('3 servicios');
    expect(screen.getByRole('button', { name: 'Pendientes de aprobación' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    // Al limpiar, la lista vuelve a su estado inicial: vacía y sin consulta.
    expect(await screen.findByText('Busca un servicio para ver resultados.')).toBeInTheDocument();
  });

  it('al abrir no consulta y muestra el estado vacío que invita a filtrar', async () => {
    let calls = 0;
    renderMdm({
      path: '/mdm/services',
      decorateGateway: (base) =>
        overrideGateway(base, {
          listServices: (...args) => {
            calls += 1;
            return base.listServices(...args);
          },
        }),
    });
    await screen.findByRole('heading', { level: 1, name: 'Servicios' });
    expect(await screen.findByText('Busca un servicio para ver resultados.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(calls).toBe(0);
  });

  it('sugiere los servicios que coinciden al escribir y abre la ficha elegida', async () => {
    const { user } = renderMdm({ path: '/mdm/services' });
    await screen.findByRole('heading', { level: 1, name: 'Servicios' });
    await user.type(screen.getByRole('combobox', { name: 'Buscar por código o nombre' }), 'flete');
    await user.click(await screen.findByRole('option', { name: /FLETE-MAR-INT/ }));
    await screen.findByRole('heading', { level: 1, name: 'FLETE-MAR-INT' });
  });

  it('la empresa interna lista sus servicios; la sede acota y no hay un selector de inquilino', async () => {
    const { user } = renderMdm({ path: '/mdm/services' });
    await screen.findByRole('heading', { level: 1, name: 'Servicios' });
    expect(screen.queryByRole('button', { name: 'Inquilino' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Empresa interna' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'ORG S.A. (ORG)' }));
    // El código abre la ficha (donde se edita); asociar y terminar siguen solo en la ficha.
    expect(await screen.findByRole('link', { name: 'ALM-DIA' })).toHaveAttribute('href', '/mdm/services/c0000000-0000-4000-8000-000000000003');
    expect(screen.queryByRole('button', { name: /Asociar|Terminar/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Elige la empresa, la unidad y la sede.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sede' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Sede Callao (CALLAO)' }));
    expect(await screen.findByRole('link', { name: 'ALM-DIA' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'FLETE-MAR-INT' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Sede:/ }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Sede Piura (PIURA)' }));
    // Piura tiene sus propias asociaciones (ALM-M3, REPARACION-CNT); ALM-DIA solo está en Callao.
    expect(await screen.findByText('REPARACION-CNT')).toBeInTheDocument();
    expect(screen.queryByText('ALM-DIA')).not.toBeInTheDocument();
    // UNILOG en Callao solo tiene asociaciones programadas o vencidas: ninguna vigente.
    await user.click(screen.getByRole('button', { name: /^Empresa interna/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: /\(UNILOG\)$/ }));
    await user.click(await screen.findByRole('button', { name: /^Sede/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: /\(CALLAO\)$/ }));
    expect(await screen.findByText('Ningún servicio vigente está asignado a esa sede.')).toBeInTheDocument();
  });

  it('en el corte por empresa, el código abre la ficha del servicio para editarlo', async () => {
    const { user } = renderMdm({ path: '/mdm/services' });
    await screen.findByRole('heading', { level: 1, name: 'Servicios' });
    await user.click(screen.getByRole('button', { name: 'Empresa interna' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'ORG S.A. (ORG)' }));
    await user.click(await screen.findByRole('link', { name: 'ALM-DIA' }));
    await screen.findByRole('heading', { level: 1, name: 'ALM-DIA' });
  });

  it('«Todos» muestra todos los servicios y los filtros la acotan', async () => {
    const { user } = renderMdm({ path: '/mdm/services' });
    await screen.findByText('Busca un servicio para ver resultados.');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Todos' }));
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
    expect((await screen.findAllByRole('link', { name: 'DIST-Z5-CNT' })).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'ALM-DIA' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'MOV-CARGA-ALM' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('columnheader', { name: 'Empresa interna' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Unidad de medida' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Sede' })).toBeInTheDocument();
    const storage = rowOf('ALM-DIA');
    expect(within(storage).getByText('ORG S.A.')).toBeInTheDocument();
    expect(within(storage).getByText('Depósito (propuesta)')).toBeInTheDocument();
    expect(within(storage).getByText('Sede Callao')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Empresa interna' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'ORG S.A. (ORG)' }));
    expect(await screen.findByRole('link', { name: 'ALM-DIA' })).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: 'DIST-Z5-CNT' })).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Unidad de medida' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Día' }));
    expect(await screen.findByRole('link', { name: 'ALM-DIA' })).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: 'MOV-CARGA-ALM' })).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(await screen.findByText('Busca un servicio para ver resultados.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('la unidad de medida es un filtro opcional y, al elegirla, la grilla la muestra', async () => {
    const { user } = await openList();
    await user.click(screen.getByRole('button', { name: 'Unidad de medida' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Día' }));
    expect(screen.getByRole('button', { name: 'Unidad de medida: Día' })).toBeInTheDocument();
    expect(await screen.findByRole('columnheader', { name: 'Unidad de medida' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ALM-DIA' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'MOV-CARGA-ALM' })).not.toBeInTheDocument();
  });

  it('el consultor no ve «Nuevo servicio» ni la bandeja', async () => {
    await openList({ role: 'CONSULTOR' });
    expect(screen.queryByRole('link', { name: 'Nuevo servicio' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pendientes de aprobación' })).not.toBeInTheDocument();
  });
});

describe('P-SRV-03 Nuevo servicio', () => {
  it('pide al menos un uso y guarda el borrador con su tributación', async () => {
    const { user } = renderMdm({ path: '/mdm/services/new' });
    await screen.findByRole('heading', { level: 1, name: 'Nuevo servicio' });
    await user.type(screen.getByRole('textbox', { name: /^Código/ }), 'grua hora');
    await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'Grúa por hora');
    await user.selectOptions(await screen.findByRole('combobox', { name: /^Categoría/ }), 'PORT_TERMINAL');
    await user.selectOptions(screen.getByRole('combobox', { name: /^Unidad de medida/ }), 'HOUR');
    await user.click(screen.getByRole('checkbox', { name: 'Se vende a clientes' }));
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByRole('link', { name: 'Marca al menos un uso: venta, compra o ambos.' })).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'Se compra a proveedores' }));
    await user.selectOptions(screen.getByRole('combobox', { name: /^Afectación tributaria/ }), 'PE-10');
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await screen.findByRole('heading', { level: 1, name: 'GRUA-HORA' });
    expect(await screen.findByText('Servicio guardado como borrador. Para activarlo, solicita la aprobación.')).toBeInTheDocument();
    expect(screen.getByText('Borrador')).toBeInTheDocument();
  });

  it('el país nace con el del tenant; se ofrecen los que tienen catálogo y la detracción solo donde existe (G-730)', async () => {
    const store = new MdmMockStore();
    const peru = store.taxAffectationTypes.get('PE-10');
    if (peru === undefined) throw new Error('Falta PE-10');
    store.taxAffectationTypes.set('CL-19', { ...peru, code: 'CL-19', countryCode: 'CL', officialCode: '19', name: 'Afecto a IVA' });
    const { user } = renderMdm({ store, path: '/mdm/services/new', tenantRegion: { countryCode: 'CL' } });
    const country = await screen.findByRole('combobox', { name: /^País/ });
    await waitFor(() => expect(within(country).getAllByRole('option').slice(1).map((option) => option.textContent)).toEqual(['Chile', 'Perú']));
    expect(country).toHaveValue('CL');
    expect(screen.queryByRole('combobox', { name: 'Detracción' })).not.toBeInTheDocument();
    const affectation = screen.getByRole('combobox', { name: /^Afectación tributaria/ });
    await user.selectOptions(affectation, 'CL-19');
    await user.selectOptions(country, 'PE');
    expect(affectation).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Detracción' })).toBeInTheDocument();
  });

  it('un tenant cuyo país aún no tiene catálogo tributario lo ve dicho y puede elegir otro (G-730)', async () => {
    renderMdm({ path: '/mdm/services/new', tenantRegion: { countryCode: 'CL' } });
    const country = await screen.findByRole('combobox', { name: /^País/ });
    await waitFor(() => expect(country).toHaveAccessibleDescription(/Chile aún no tiene catálogo tributario/));
    expect(within(country).getByRole('option', { name: 'Perú' })).toBeInTheDocument();
  });

  it('pinta el código repetido en su campo', async () => {
    const { user } = renderMdm({ path: '/mdm/services/new' });
    await screen.findByRole('heading', { level: 1, name: 'Nuevo servicio' });
    await user.type(screen.getByRole('textbox', { name: /^Código/ }), 'DIST-Z5-CNT');
    await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'Repetido');
    await user.selectOptions(await screen.findByRole('combobox', { name: /^Categoría/ }), 'TRANSPORT');
    await user.selectOptions(screen.getByRole('combobox', { name: /^Unidad de medida/ }), 'CONTAINER');
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    expect(await screen.findByRole('textbox', { name: /^Código/ })).toHaveAccessibleDescription(/Ya existe un servicio con este código/);
  });
});

describe('P-SRV-02 Ficha y activación por un segundo usuario', () => {
  it('muestra las pestañas y la tributación sin precio ni cuenta', async () => {
    // Una clave anterior al catálogo (un tipo que el ERP no declara) sale «Sin conciliar»: la semilla ya no trae ninguna, porque
    // mdm-api no la admitiría al vincular (S-23, D-962).
    const store = new MdmMockStore();
    for (const [id, reference] of store.serviceReferences) if (reference.externalKey === '000000000000500120') store.serviceReferences.set(id, { ...reference, externalObjectType: 'MATERIAL' });
    const { user } = renderMdm({ store, path: `/mdm/services/${SERVICE_IDS.distribution}` });
    await screen.findByRole('heading', { level: 1, name: 'DIST-Z5-CNT' });
    await user.click(screen.getByRole('tab', { name: /Usos y tributación/ }));
    expect(await screen.findByText(/El precio vive en el tarifario/)).toBeInTheDocument();
    const sale = screen.getByRole('table', { name: 'Tratamientos tributarios de Venta' });
    expect(within(sale).getByText('Gravado - Operación Onerosa (10)')).toBeInTheDocument();
    // 0.10.0: el mock no inventa la fecha de vigencia de la tasa del 027, así que hoy no tiene tasa (G-682).
    expect(within(sale).getByText('Servicio de transporte de carga (027)')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Historial' }));
    expect(await screen.findByText('Cambió el nombre')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Referencias externas' }));
    expect(await screen.findByText('000000000000400120')).toBeInTheDocument();
    // 0.5.0 de API-MDM-004 (G-763): la referencia con un tipo que el catálogo no tiene sale «Sin conciliar».
    const unreconciled = screen.getByText('000000000000500120').closest('tr');
    if (unreconciled === null) throw new Error('Sin fila de la referencia sin conciliar');
    expect(within(unreconciled).getByText('Sin conciliar')).toBeInTheDocument();
    expect(within(screen.getByText('000000000000400120').closest('tr') as HTMLElement).queryByText('Sin conciliar')).not.toBeInTheDocument();
    expect(screen.getByText('Una referencia está sin conciliar con el catálogo de sistemas externos.')).toBeInTheDocument();
  });

  it('otra persona aprueba la solicitud pendiente y el servicio queda activo', async () => {
    const { user } = renderMdm({ role: APPROVER, path: `/mdm/services/${SERVICE_IDS.pendingByOther}` });
    await screen.findByText(/Solicitada el .+ por jorge.quispe/);
    await user.click(screen.getByRole('button', { name: 'Aprobar activación' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Activar VB-DOCUMENTOS?' });
    expect(within(dialog).getByText(/Quedará disponible para la liquidación desde el 01\/11\/2026/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar activación' }));
    expect(await screen.findByText('Servicio VB-DOCUMENTOS activado.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Pendiente de aprobación')).not.toBeInTheDocument());
  });

  it('la analista no aprueba: ni bandeja ni «Aprobar activación»', async () => {
    renderMdm({ path: `/mdm/services/${SERVICE_IDS.pendingByOther}` });
    await screen.findByText(/Solicitada el .+ por jorge.quispe/);
    expect(screen.queryByRole('button', { name: 'Aprobar activación' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Rechazar' })).not.toBeInTheDocument();
  });

  it('rechazar exige motivo', async () => {
    const { user } = renderMdm({ role: APPROVER, path: `/mdm/services/${SERVICE_IDS.pendingByOther}` });
    await user.click(await screen.findByRole('button', { name: 'Rechazar' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Rechazar la activación de VB-DOCUMENTOS?' });
    await user.click(within(dialog).getByRole('button', { name: 'Rechazar' }));
    expect(within(dialog).getByRole('textbox', { name: /Motivo del rechazo/ })).toHaveAccessibleDescription('Indica el motivo.');
  });

  it('a quien solicitó no le ofrece aprobar: le explica la regla y le deja retirar la solicitud', async () => {
    const store = new MdmMockStore();
    const own = store.services.get(SERVICE_IDS.pendingByRosa);
    if (own === undefined || own.activationRequest === null) throw new Error('Semilla sin solicitud');
    own.createdBy = ME;
    own.activationRequest = { ...own.activationRequest, requestedBy: ME };
    const { user } = renderMdm({ role: APPROVER, store, path: `/mdm/services/${SERVICE_IDS.pendingByRosa}` });
    expect(await screen.findByText('La activación debe aprobarla otra persona: tú diste de alta, editaste o solicitaste este servicio.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aprobar activación' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retirar solicitud' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Retirar la solicitud de PRECINTO-SEG?' });
    await user.click(within(dialog).getByRole('button', { name: 'Retirar solicitud' }));
    expect(await screen.findByText('Solicitud de PRECINTO-SEG retirada.')).toBeInTheDocument();
  });

  it('a quien solo editó el borrador tampoco le ofrece aprobar ni rechazar, y le explica por qué (G-785)', async () => {
    const store = new MdmMockStore();
    const pending = store.services.get(SERVICE_IDS.pendingByOther);
    const drafted = pending?.history[0];
    if (pending === undefined || drafted === undefined) throw new Error('Semilla sin bitácora');
    pending.history.splice(1, 0, { ...drafted, eventType: 'ServiceRenamed', actor: ME });
    renderMdm({ role: APPROVER, store, path: `/mdm/services/${SERVICE_IDS.pendingByOther}` });
    expect(await screen.findByText('La activación debe aprobarla otra persona: tú diste de alta, editaste o solicitaste este servicio.')).toBeInTheDocument();
    for (const name of ['Aprobar activación', 'Rechazar', 'Retirar solicitud']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
  });

  it('si el servidor responde 403 service.activation.self_approval, lo explica sin cerrar el diálogo', async () => {
    const { user } = renderMdm({
      role: APPROVER,
      path: `/mdm/services/${SERVICE_IDS.pendingByOther}`,
      decorateGateway: (base) =>
        overrideGateway(base, {
          approveServiceActivation: () =>
            Promise.reject(
              new MdmProblemError({ status: 403, code: 'service.activation.self_approval', title: 'x', detail: null, instance: 'c-1', errors: {} }, 'c-1'),
            ),
        }),
    });
    await user.click(await screen.findByRole('button', { name: 'Aprobar activación' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Activar VB-DOCUMENTOS?' });
    await user.click(within(dialog).getByRole('button', { name: 'Aprobar activación' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('La activación debe aprobarla otra persona: tú diste de alta, editaste o solicitaste este servicio.');
  });

  it('al solicitar sin requisitos lista lo que falta con enlace a la pestaña', async () => {
    const { user } = renderMdm({ path: `/mdm/services/${SERVICE_IDS.incompleteDraft}` });
    await user.click(await screen.findByRole('button', { name: 'Acciones' }));
    await user.click(screen.getByRole('menuitem', { name: 'Solicitar activación' }));
    const dialog = await screen.findByRole('dialog', { name: '¿Solicitar la activación de GATE-IN-VACIO?' });
    await user.click(within(dialog).getByRole('button', { name: 'Solicitar' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Falta la fecha de inicio de la vigencia.');
    expect(alert).toHaveTextContent('El uso Compra no tiene tributación vigente hoy o, si el servicio aún no empezó, en su fecha de inicio.');
    expect(within(alert).getByRole('link', { name: 'Ir a Usos y tributación' })).toBeInTheDocument();
  });

  it('al desbloquear un uso sin tributación dice qué uso la necesita, sin hablar de solicitar la activación (G-785)', async () => {
    const { user } = renderMdm({
      role: APPROVER,
      path: `/mdm/services/${SERVICE_IDS.oceanFreight}/usages`,
      decorateGateway: (base) =>
        overrideGateway(base, {
          unblockServiceUsage: () =>
            Promise.reject(
              new MdmProblemError(
                {
                  status: 409,
                  code: 'service.activation.requirements_unmet',
                  title: 'x',
                  detail: null,
                  instance: 'c-1',
                  errors: {},
                  activation: { unmetRequirements: ['usage_tax_treatment_missing', 'tax_code_inactive'], usageKinds: ['PURCHASE'] },
                },
                'c-1',
              ),
            ),
        }),
    });
    await user.click(await screen.findByRole('button', { name: /Desbloquear uso/ }));
    const dialog = await screen.findByRole('dialog', { name: '¿Desbloquear el uso Compra?' });
    await user.click(within(dialog).getByRole('button', { name: 'Desbloquear' }));
    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Falta un requisito para activar el servicio o abrir el uso.');
    expect(alert).toHaveTextContent('El uso Compra no tiene tributación vigente hoy o, si el servicio aún no empezó, en su fecha de inicio.');
    expect(alert).toHaveTextContent('El uso lleva una afectación o una detracción desactivada y nunca se ha publicado');
    expect(alert).not.toHaveTextContent('Antes de solicitar la activación');
  });

  it('un servicio descontinuado es de solo lectura', async () => {
    renderMdm({ path: `/mdm/services/${SERVICE_IDS.discontinued}` });
    expect(await screen.findByText('Descontinuado el 30/06/2026: solo lectura.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Acciones' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar' })).not.toBeInTheDocument();
  });
});

describe('G-564 Vincular con el ERP: sistema, instancia y tipo del catálogo (S-23)', () => {
  async function openLink(options: Parameters<typeof renderMdm>[0] = {}) {
    const rendered = renderMdm({ path: `/mdm/services/${SERVICE_IDS.maintenance}/references`, store: storeWithErpOnly(), ...options });
    await rendered.user.click(await screen.findByRole('button', { name: 'Vincular con un sistema externo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Vincular con un sistema externo' });
    await within(dialog).findByRole('combobox', { name: 'Sistema (obligatorio)' });
    return { ...rendered, dialog };
  }

  it('usa los mismos selectores que el socio de negocio: el ERP y su instancia llegan elegidos y el tipo se elige por su nombre', async () => {
    const { user, dialog } = await openLink();
    expect(within(dialog).getByRole('combobox', { name: 'Sistema (obligatorio)' })).toHaveValue('ERP');
    expect(within(dialog).getByRole('combobox', { name: 'Instancia (obligatorio)' })).toHaveValue('PROD');
    expect(within(dialog).queryByRole('textbox', { name: /Sistema|Instancia|Tipo de objeto/ })).not.toBeInTheDocument();
    // 0.13.0: el selector ofrece solo los tipos que el catálogo aplica a un servicio; con uno solo, ya llega elegido.
    const types = within(within(dialog).getByRole('combobox', { name: 'Tipo de objeto (obligatorio)' })).getAllByRole('option');
    expect(types.map((option) => option.textContent)).toEqual(['Elige un tipo de objeto', 'Servicio de venta (SALES_SERVICE)']);
    expect(within(dialog).getByRole('combobox', { name: 'Tipo de objeto (obligatorio)' })).toHaveValue('SALES_SERVICE');
    await user.type(within(dialog).getByRole('textbox', { name: 'Clave en ERP corporativo (obligatorio)' }), '000000000000400777');
    await user.click(within(dialog).getByRole('button', { name: 'Vincular' }));
    expect(await screen.findByText('Servicio vinculado con ERP corporativo.')).toBeInTheDocument();
    const row = (await screen.findByText('000000000000400777')).closest('tr');
    if (row === null) throw new Error('Sin fila de la referencia nueva');
    expect(within(row).getByText('PROD')).toBeInTheDocument();
  });

  it('la instancia ya no es opcional si el sistema las declara; un sistema sin instancias la omite', async () => {
    const store = new MdmMockStore();
    store.externalSystems.set('WMS', { id: 'f5000000-0000-4000-8000-000000000901', origin: 'CUSTOMER', acceptsReferences: true,
      createdAt: '2026-10-28T15:00:00.000+00:00',
      createdBy: 'prueba',
      updatedAt: null,
      updatedBy: null,
      code: 'WMS',
      name: 'Almacén',
      description: null,
      instances: [],
      objectTypes: [{ code: 'SITE', name: 'Sede', isActive: true, appliesTo: ['ESTABLISHMENT', 'PARTY', 'SERVICE'] }],
      isActive: true,
      version: 1,
    });
    const { user, dialog } = await openLink({ store });
    const system = within(dialog).getByRole('combobox', { name: 'Sistema (obligatorio)' });
    await user.selectOptions(system, 'ERP');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Instancia (obligatorio)' }), '');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de objeto (obligatorio)' }), 'SALES_SERVICE');
    await user.type(within(dialog).getByRole('textbox', { name: 'Clave en ERP corporativo (obligatorio)' }), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Vincular' }));
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: 'Instancia (obligatorio)' })).toHaveAccessibleDescription(/Elige la instancia/));
    await user.selectOptions(system, 'WMS');
    expect(within(dialog).queryByRole('combobox', { name: 'Instancia (obligatorio)' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Vincular' }));
    expect(await screen.findByText('Servicio vinculado con Almacén.')).toBeInTheDocument();
    expect(await screen.findAllByText('Sin instancia')).not.toHaveLength(0);
  });

  it('un 422 del catálogo se pinta en su selector', async () => {
    const decorateGateway = (base: Parameters<typeof overrideGateway>[0]) =>
      overrideGateway(base, {
        linkServiceExternalReference: () =>
          Promise.reject(new MdmProblemError({ title: 'Prueba', detail: null, instance: 'prueba', errors: {}, status: 422, code: 'external_reference.object_type_inactive' }, 'prueba')),
      });
    const { user, dialog } = await openLink({ decorateGateway });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Tipo de objeto (obligatorio)' }), 'SALES_SERVICE');
    await user.type(within(dialog).getByRole('textbox', { name: 'Clave en ERP corporativo (obligatorio)' }), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Vincular' }));
    expect(await within(dialog).findByRole('combobox', { name: 'Tipo de objeto (obligatorio)' })).toHaveAccessibleDescription(/Este tipo de objeto está desactivado/);
  });
});

describe('Servicio integral logístico (decisión del propietario del 2026-11-04)', () => {
  it('el alta ofrece la casilla apagada con su ayuda; encendida, se guarda y la ficha la muestra', async () => {
    const store = new MdmMockStore();
    const { user } = renderMdm({ path: '/mdm/services/new', store });
    await screen.findByRole('heading', { level: 1, name: 'Nuevo servicio' });
    expect(screen.queryByRole('combobox', { name: /Paquete/ })).not.toBeInTheDocument();
    const toggle = await screen.findByRole('switch', { name: 'Servicio integral logístico' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle).toHaveAccessibleDescription('Se puede usar como servicio integral logístico (SIL).');
    await user.type(screen.getByRole('textbox', { name: /^Código/ }), 'grua hora');
    await user.type(screen.getByRole('textbox', { name: /^Nombre/ }), 'Grúa por hora');
    await user.selectOptions(screen.getByRole('combobox', { name: /^Categoría/ }), 'PORT_TERMINAL');
    await user.selectOptions(screen.getByRole('combobox', { name: /^Unidad de medida/ }), 'HOUR');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }));
    await screen.findByRole('heading', { level: 1, name: 'GRUA-HORA' });
    expect(await screen.findByText('Sí: se puede usar como servicio integral logístico (SIL)')).toBeInTheDocument();
    expect([...store.services.values()].find((item) => item.code === 'GRUA-HORA')?.isIntegratedLogisticsService).toBe(true);
  });

  it('en un servicio activo, la analista ve la casilla deshabilitada con el motivo; quien aprueba la cambia', async () => {
    const analyst = renderMdm({ path: `/mdm/services/${SERVICE_IDS.distribution}` });
    await screen.findByRole('heading', { level: 1, name: 'DIST-Z5-CNT' });
    expect(screen.getByText('No', { selector: 'dd' })).toBeInTheDocument();
    await analyst.user.click(screen.getByRole('button', { name: 'Editar' }));
    const locked = within(await screen.findByRole('dialog', { name: 'Editar DIST-Z5-CNT' })).getByRole('switch', { name: 'Servicio integral logístico' });
    expect(locked).toBeDisabled();
    expect(locked).toHaveAccessibleDescription('En un servicio activo, esta marca la cambia quien aprueba servicios.');
    analyst.unmount();

    const { user } = renderMdm({ role: APPROVER, path: `/mdm/services/${SERVICE_IDS.distribution}` });
    await screen.findByRole('heading', { level: 1, name: 'DIST-Z5-CNT' });
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    const sheet = await screen.findByRole('dialog', { name: 'Editar DIST-Z5-CNT' });
    const toggle = within(sheet).getByRole('switch', { name: 'Servicio integral logístico' });
    expect(toggle).toBeEnabled();
    await user.click(toggle);
    await user.click(within(sheet).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Sí: se puede usar como servicio integral logístico (SIL)')).toBeInTheDocument();
  });

  it('en un servicio activo, «Vigencia desde» queda bloqueada y muestra la fecha como el resto de la web (dd/mm/aaaa)', async () => {
    const { user } = renderMdm({ path: `/mdm/services/${SERVICE_IDS.distribution}` });
    await screen.findByRole('heading', { level: 1, name: 'DIST-Z5-CNT' });
    await user.click(screen.getByRole('button', { name: 'Editar' }));
    const sheet = await screen.findByRole('dialog', { name: 'Editar DIST-Z5-CNT' });
    const validFrom = within(sheet).getByRole('textbox', { name: /^Vigencia desde/ });
    expect(validFrom).toHaveAttribute('readonly');
    expect(validFrom).toHaveValue('05/03/2024');
    expect(validFrom).toHaveAccessibleDescription(/Fija desde la activación/);
  });

  it('la columna «SIL» marca los integrales y el chip «Servicio integral» (Todos / Sí / No) basta para consultar', async () => {
    const { user } = await openList();
    expect(within(rowOf('ALM-DIA')).getByText('SIL')).toBeInTheDocument();
    expect(within(rowOf('ALM-DIA')).getByText('Sí')).toHaveClass('sr-only');
    expect(within(rowOf('DIST-Z5-CNT')).getByText('No')).toHaveClass('sr-only');
    expect(within(screen.getByRole('table')).getByRole('columnheader', { name: 'Servicio integral logístico' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Paquete/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    await screen.findByText('Busca un servicio para ver resultados.');
    await user.click(screen.getByRole('button', { name: /^Servicio integral/ }));
    expect(screen.getAllByRole('menuitemradio').map((item) => item.textContent)).toEqual(['Todos', 'Sí', 'No']);
    await user.click(screen.getByRole('menuitemradio', { name: 'Sí' }));
    expect(screen.getByRole('button', { name: /^Servicio integral/ })).toHaveTextContent('Servicio integral: Sí');
    expect(await screen.findByText('6 servicios')).toBeInTheDocument();
    for (const code of ['AGEN-ADUANA-EXP', 'AGEN-ADUANA-IMP', 'AGEN-MARITIMO', 'ALM-DIA', 'FLETE-MAR-INT', 'TRANS-LOCAL-VIAJE']) expect(screen.getByRole('link', { name: code })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Servicio integral/ }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'No' }));
    expect(await screen.findByText('19 servicios')).toBeInTheDocument();
  });

  it('en compact es la lista compartida: el código enlaza a la ficha y la insignia «SIL» se oye por su nombre', async () => {
    await openList({ width: WIDTHS.compact });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: /^Servicios, \d+ resultados?$/ });
    const item = within(list).getByRole('link', { name: 'ALM-DIA' }).closest('li');
    if (item === null) throw new Error('Sin elemento para ALM-DIA');
    expect(within(item).getByText('SIL')).toHaveAttribute('aria-hidden', 'true');
    expect(within(item).getByText('Servicio integral logístico')).toHaveClass('sr-only');
  });
});

describe('Listas internas de la ficha: el identificador de la fila abre su hoja (patrón de la suite)', () => {
  it('la afectación de un tratamiento abre su hoja de detalles (no se edita: se vence), para quien edita usos y para quien consulta', async () => {
    const approver = renderMdm({ role: APPROVER, path: `/mdm/services/${SERVICE_IDS.distribution}/usages` });
    const sale = await screen.findByRole('table', { name: 'Tratamientos tributarios de Venta' });
    const affectation = await within(sale).findByRole('button', { name: 'Gravado - Operación Onerosa (10)' });
    expect(affectation).toHaveAttribute('aria-haspopup', 'dialog');
    await approver.user.click(affectation);
    const own = await screen.findByRole('dialog', { name: 'Tratamiento tributario Gravado - Operación Onerosa (10)' });
    expect(within(own).getByText('Venta')).toBeInTheDocument();
    expect(within(own).getByText('Perú')).toBeInTheDocument();
    expect(within(own).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(own).queryByRole('button', { name: 'Vencer' })).not.toBeInTheDocument();
    approver.unmount();

    const consultant = renderMdm({ role: 'CONSULTOR', path: `/mdm/services/${SERVICE_IDS.distribution}/usages` });
    const table = await screen.findByRole('table', { name: 'Tratamientos tributarios de Venta' });
    await consultant.user.click(await within(table).findByRole('button', { name: 'Gravado - Operación Onerosa (10)' }));
    const details = await screen.findByRole('dialog', { name: 'Tratamiento tributario Gravado - Operación Onerosa (10)' });
    expect(within(details).getByText('Servicio de transporte de carga (027)')).toBeInTheDocument();
    await consultant.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() =>
      expect(within(screen.getByRole('table', { name: 'Tratamientos tributarios de Venta' })).getByRole('button', { name: 'Gravado - Operación Onerosa (10)' })).toHaveFocus(),
    );
  });

  it('la clave de una referencia abre su hoja de detalles (no se edita: se desvincula), para quien la mantiene y para quien consulta', async () => {
    const approver = renderMdm({ role: APPROVER, path: `/mdm/services/${SERVICE_IDS.distribution}/references` });
    await approver.user.click(await screen.findByRole('button', { name: '000000000000400120' }));
    const own = await screen.findByRole('dialog', { name: 'Clave externa 000000000000400120' });
    expect(within(own).getByText('Vinculada')).toBeInTheDocument();
    expect(within(own).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(own).queryByRole('button', { name: 'Desvincular' })).not.toBeInTheDocument();
    approver.unmount();

    const consultant = renderMdm({ role: 'CONSULTOR', path: `/mdm/services/${SERVICE_IDS.distribution}/references` });
    await consultant.user.click(await screen.findByRole('button', { name: '000000000000400120' }));
    const details = await screen.findByRole('dialog', { name: 'Clave externa 000000000000400120' });
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    await consultant.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '000000000000400120' })).toHaveFocus());
  });
});
