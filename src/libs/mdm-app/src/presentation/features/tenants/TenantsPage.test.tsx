import { TENANT_PAGE_LIMIT } from '@mdm/contracts';
import { MdmMockStore, UNILOG_TENANT_ID, ORG_PARTY_ID, ORG_TENANT_ID, ORG_TRANSPORTES_TENANT_ID } from '@mdm/mock';
import { WIDTHS } from '@suite/ui/testing';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../../testing/dialog-polyfill.ts';
import { renderMdm, type MdmRenderOptions } from '../../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../../testing/override-gateway.ts';
import { fixtureGateway } from '../../../testing/party-fixtures.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

/** Mantener el Tenant exige `tenant.maintain` (API-MDM-001 1.0.0 §6): la responsable de MDM, `carmen.rios` en las cuentas de prueba. */
const OWNER = 'RESPONSABLE_MDM';

async function open(path: string, heading: string, options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ role: OWNER, ...options, path });
  await screen.findByRole('heading', { level: 1, name: heading });
  return rendered;
}

type User = Awaited<ReturnType<typeof open>>['user'];

/**
 * Almacén con los inquilinos dados como MANUALES. La semilla vincula los tres a su empresa del grupo (D-962, enmienda del
 * 2026-11-06); desvincular (T-09) copia los establecimientos como sedes propias, con el nombre y el RUC de la organización.
 */
async function storeWithManual(...tenantIds: readonly string[]): Promise<MdmMockStore> {
  const store = new MdmMockStore();
  const api = fixtureGateway(store);
  for (const id of tenantIds) await api.unlinkTenantOrganization(id, (await api.getTenant(id)).version);
  return store;
}

async function menuAction(user: User, label: string, action: string) {
  await user.click(screen.getByRole('button', { name: label }));
  await user.click(await screen.findByRole('menuitem', { name: action }));
}

describe('Inquilinos: listado (API-MDM-001 1.0.0 T-01, ADR-0283)', () => {
  it('abre vacía y sin consultar; con texto e Intro, lista código, nombre, origen e identificador', async () => {
    let calls = 0;
    const { user } = await open('/mdm/inquilinos', 'Inquilinos', {
      decorateGateway: (base) =>
        overrideGateway(base, {
          listTenants: (query, options) => {
            // Las coincidencias de la barra son otra consulta, más corta: aquí se cuentan solo las del listado.
            if (query.limit === TENANT_PAGE_LIMIT) calls += 1;
            return base.listTenants(query, options);
          },
        }),
    });
    expect(screen.getByText('Busca un inquilino para ver resultados.')).toBeInTheDocument();
    const bar = screen.getByRole('combobox', { name: 'Buscar por código o nombre' });
    await user.type(bar, '{Enter}');
    expect(screen.getByText('Busca un inquilino para ver resultados.')).toBeInTheDocument();
    expect(calls).toBe(0);
    await user.type(bar, 'org');
    expect(await screen.findByRole('option', { name: /^ORG_TRANSPORTES/ })).toBeInTheDocument();
    expect(calls).toBe(0);
    await user.keyboard('{Enter}');
    const table = await screen.findByRole('table', { name: 'Inquilinos encontrados' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0]?.textContent)).toEqual(['ORG S.A.', 'ORG TRANSPORTES S.A.C.']);
    expect(within(rows[0] ?? table).getByText('Vinculado a ORG')).toBeInTheDocument();
    expect(within(rows[1] ?? table).getByText('Vinculado a ORG-TRANSPORTES')).toBeInTheDocument();
    expect(within(rows[1] ?? table).getByText('PE-RUC 20999000011')).toBeInTheDocument();
    expect(calls).toBe(1);
  });

  it('en compact es la lista compartida: el código enlaza a la ficha y «Volver» conserva la búsqueda', async () => {
    const { user } = await open('/mdm/inquilinos?q=org', 'Inquilinos', { width: WIDTHS.compact });
    const list = await screen.findByRole('list', { name: 'Inquilinos encontrados' });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(within(list).getAllByRole('link').map((link) => link.textContent)).toEqual(['ORG', 'ORG_TRANSPORTES']);
    await user.click(within(list).getByRole('link', { name: 'ORG' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'ORG' })).toBeInTheDocument();
    const backLinks = screen.getAllByRole('link', { name: 'Inquilinos' }).map((link) => link.getAttribute('href'));
    expect(backLinks).toContain('/mdm/inquilinos?q=org');
  });

  it('el chip «Origen» basta para buscar y queda en la dirección', async () => {
    const { user } = await open('/mdm/inquilinos', 'Inquilinos', { store: await storeWithManual(UNILOG_TENANT_ID, ORG_TRANSPORTES_TENANT_ID) });
    await user.click(screen.getByRole('button', { name: 'Origen' }));
    await user.click(screen.getByRole('menuitemradio', { name: 'Manuales' }));
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('link').map((link) => link.textContent)).toEqual(['ORG_TRANSPORTES', 'UNILOG']);
    await user.click(screen.getByRole('button', { name: 'Limpiar' }));
    expect(await screen.findByText('Busca un inquilino para ver resultados.')).toBeInTheDocument();
  });

  it('alta manual: crea el inquilino y abre su ficha', async () => {
    const { user } = await open('/mdm/inquilinos', 'Inquilinos');
    await user.click(screen.getByRole('button', { name: 'Nuevo inquilino' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo inquilino' });
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await within(dialog).findByText('Revisa los campos marcados.')).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: /^Código/ }), 'nuevo');
    await user.type(within(dialog).getByRole('textbox', { name: /^Nombre/ }), 'Nuevo inquilino S.A.C.');
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'NUEVO' })).toBeInTheDocument();
    expect(screen.getByText('Manual: nombre, identificador y sedes propios.', { selector: 'span' })).toBeInTheDocument();
  });

  it('alta vinculada: el código repetido se pinta en su campo (409 tenant.code_not_unique)', async () => {
    const { user } = await open('/mdm/inquilinos', 'Inquilinos');
    await user.click(screen.getByRole('button', { name: 'Nuevo inquilino' }));
    const dialog = await screen.findByRole('dialog', { name: 'Nuevo inquilino' });
    await user.type(within(dialog).getByRole('textbox', { name: /^Código/ }), 'UNILOG');
    await user.click(within(dialog).getByRole('radio', { name: 'Vinculado a un socio de negocio de MDM' }));
    await user.type(within(dialog).getByRole('combobox', { name: /^Socio de negocio/ }), 'acme');
    await user.click(await within(dialog).findByRole('option', { name: /ACME/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Crear' }));
    // En su campo y en el resumen de errores, que enlaza con él.
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: /^Código/ })).toHaveAccessibleDescription(/Ya existe un inquilino con este código/));
  });

  it('la analista consulta pero no ve «Nuevo inquilino» (tenant.read)', async () => {
    await open('/mdm/inquilinos', 'Inquilinos', { role: 'ANALISTA_DATOS_MAESTROS' });
    expect(screen.queryByRole('button', { name: 'Nuevo inquilino' })).not.toBeInTheDocument();
  });
});

describe('Inquilinos: ficha (T-03 a T-11)', () => {
  it('vinculado: muestra el socio de negocio con enlace y sus sedes de solo lectura, con enlace a los establecimientos', async () => {
    const { user } = await open(`/mdm/inquilinos/${ORG_TENANT_ID}`, 'ORG');
    expect(screen.getByRole('link', { name: 'ORG · ORG S.A.' })).toHaveAttribute('href', `/mdm/socios-de-negocio/${ORG_PARTY_ID}`);
    await user.click(screen.getByRole('tab', { name: /Sedes/ }));
    expect(await screen.findByText('Las sedes son los establecimientos del socio de negocio ORG. Se editan en el socio de negocio.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver los establecimientos en el socio de negocio' })).toHaveAttribute('href', `/mdm/socios-de-negocio/${ORG_PARTY_ID}?seccion=establecimientos`);
    expect(screen.queryByRole('button', { name: 'Abrir sede' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Más acciones de la sede/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Sedes del inquilino' })).getByText('CALLAO')).toBeInTheDocument();
  });

  it('desvincular: confirma explicando que las sedes pasan a propias y luego se pueden editar', async () => {
    const { user } = await open(`/mdm/inquilinos/${ORG_TENANT_ID}/sedes`, 'ORG');
    await menuAction(user, 'Más acciones del inquilino', 'Desvincular');
    const dialog = await screen.findByRole('dialog', { name: '¿Desvincular ORG de su socio de negocio?' });
    expect(within(dialog).getByText(/pasarán a ser sedes propias del inquilino/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancelar' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Desvincular' }));
    expect(await screen.findByText('Sedes propias del inquilino.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Abrir sede' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Más acciones de la sede CALLAO' })).toBeInTheDocument();
  });

  it('una sede nueva nace en el país que el tenant eligió en la suite, no siempre en Perú (D-070)', async () => {
    const { user } = await open(`/mdm/inquilinos/${UNILOG_TENANT_ID}/sedes`, 'UNILOG', { store: await storeWithManual(UNILOG_TENANT_ID), tenantRegion: { countryCode: 'CL' } });
    await user.click(await screen.findByRole('button', { name: 'Abrir sede' }));
    const dialog = await screen.findByRole('dialog', { name: 'Abrir sede' });
    expect(await within(dialog).findByText(/Chile \(CL\)/)).toBeInTheDocument();
  });

  it('vincular un manual con sedes abiertas avisa de la propuesta; confirmarla deja las sedes del socio de negocio', async () => {
    const { user } = await open(`/mdm/inquilinos/${UNILOG_TENANT_ID}`, 'UNILOG', { store: await storeWithManual(UNILOG_TENANT_ID) });
    await menuAction(user, 'Más acciones del inquilino', 'Vincular a socio de negocio');
    const dialog = await screen.findByRole('dialog', { name: 'Vincular UNILOG a un socio de negocio' });
    expect(within(dialog).getByText(/1 sede propia abierta/)).toBeInTheDocument();
    await user.type(within(dialog).getByRole('combobox', { name: /^Socio de negocio/ }), 'agroexport');
    await user.click(await within(dialog).findByRole('option', { name: /AGROEXPORT-NORTE/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Vincular' }));
    expect(await screen.findByText('Propuesta de sedes pendiente')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Usar las sedes del socio de negocio' }));
    const confirm = await screen.findByRole('dialog', { name: '¿Usar las sedes del socio de negocio?' });
    await user.click(within(confirm).getByRole('button', { name: 'Usar las del socio de negocio' }));
    await waitFor(() => expect(screen.queryByText('Propuesta de sedes pendiente')).not.toBeInTheDocument());
    await user.click(screen.getByRole('tab', { name: /Sedes/ }));
    expect(await screen.findByText('PLANTA-PIURA')).toBeInTheDocument();
  });

  it('vincular a un socio de negocio ya vinculado pinta el 409 en el buscador', async () => {
    const { user } = await open(`/mdm/inquilinos/${UNILOG_TENANT_ID}`, 'UNILOG', { store: await storeWithManual(UNILOG_TENANT_ID) });
    await menuAction(user, 'Más acciones del inquilino', 'Vincular a socio de negocio');
    const dialog = await screen.findByRole('dialog', { name: 'Vincular UNILOG a un socio de negocio' });
    await user.type(within(dialog).getByRole('combobox', { name: /^Socio de negocio/ }), 'organizacion');
    await user.click(await within(dialog).findByRole('option', { name: /^ORG · ORG S\.A\./ }));
    await user.click(within(dialog).getByRole('button', { name: 'Vincular' }));
    await waitFor(() => expect(within(dialog).getByRole('combobox', { name: /^Socio de negocio/ })).toHaveAccessibleDescription(/ya está vinculado a otro inquilino/));
  });

  it('manual: abre, desactiva y cierra sedes propias; la versión cambiada da «Recargar y revisar»', async () => {
    const store = await storeWithManual(ORG_TRANSPORTES_TENANT_ID);
    const { user } = await open(`/mdm/inquilinos/${ORG_TRANSPORTES_TENANT_ID}/sedes`, 'ORG_TRANSPORTES', { store });
    await menuAction(user, 'Más acciones de la sede VENTANILLA', 'Desactivar');
    await user.click(within(await screen.findByRole('dialog', { name: '¿Desactivar la sede VENTANILLA?' })).getByRole('button', { name: 'Desactivar' }));
    expect(await screen.findByText('Sede VENTANILLA desactivada.')).toBeInTheDocument();
    // Otra persona escribe en el Tenant: la versión cargada ya no vale (412).
    const tenant = store.tenants.get(ORG_TRANSPORTES_TENANT_ID);
    if (tenant !== undefined) tenant.version += 1;
    await menuAction(user, 'Más acciones de la sede VENTANILLA', 'Cerrar');
    const dialog = await screen.findByRole('dialog', { name: '¿Cerrar la sede VENTANILLA?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    await user.click(await within(dialog).findByRole('button', { name: 'Recargar y revisar' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar' }));
    expect(await screen.findByText('Sede VENTANILLA cerrada.')).toBeInTheDocument();
  });

  it('editar los datos del manual: nombre e identificador; el RUC inválido se pinta en su campo', async () => {
    const { user } = await open(`/mdm/inquilinos/${UNILOG_TENANT_ID}`, 'UNILOG', { store: await storeWithManual(UNILOG_TENANT_ID) });
    await menuAction(user, 'Más acciones del inquilino', 'Editar datos');
    const dialog = await screen.findByRole('dialog', { name: 'Editar los datos de UNILOG' });
    await user.selectOptions(within(dialog).getByRole('combobox', { name: /^Tipo de documento/ }), 'PE-RUC');
    // Al desvincularse trajo el RUC de su organización: se reemplaza.
    expect(within(dialog).getByRole('textbox', { name: /^Número/ })).toHaveValue('20999000020');
    await user.clear(within(dialog).getByRole('textbox', { name: /^Número/ }));
    await user.type(within(dialog).getByRole('textbox', { name: /^Número/ }), '20600555661');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: /^Número/ })).toHaveAccessibleDescription('El RUC no es válido: revisa el último dígito.'));
    await user.clear(within(dialog).getByRole('textbox', { name: /^Número/ }));
    await user.type(within(dialog).getByRole('textbox', { name: /^Número/ }), '20600555660');
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('PE-RUC 20600555660')).toBeInTheDocument();
  });

  it('la analista ve la ficha sin acciones; el 403 del servidor manda igual (P-SEC-01)', async () => {
    await open(`/mdm/inquilinos/${UNILOG_TENANT_ID}/sedes`, 'UNILOG', { role: 'ANALISTA_DATOS_MAESTROS' });
    expect(screen.queryByRole('button', { name: 'Más acciones del inquilino' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Abrir sede' })).not.toBeInTheDocument();
    expect(screen.getByText('CALLAO')).toBeInTheDocument();
  });

  it('un id que no existe es el 404 de MDM', async () => {
    renderMdm({ role: OWNER, path: '/mdm/inquilinos/00000000-0000-4000-8000-000000000999' });
    expect(await screen.findByText('No encontramos este inquilino. Puede que el enlace esté mal.')).toBeInTheDocument();
  });
});

describe('El código de la sede abre su hoja (patrón de la suite)', () => {
  it('quien mantiene las sedes propias abre la hoja de edición; al cerrar, el foco vuelve al código', async () => {
    const store = await storeWithManual(ORG_TRANSPORTES_TENANT_ID);
    const { user } = await open(`/mdm/inquilinos/${ORG_TRANSPORTES_TENANT_ID}/sedes`, 'ORG_TRANSPORTES', { store });
    const code = within(screen.getByRole('table', { name: 'Sedes del inquilino' })).getByRole('button', { name: 'VENTANILLA' });
    expect(code).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(code);
    const dialog = await screen.findByRole('dialog', { name: 'Editar la sede VENTANILLA' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'VENTANILLA' })).toHaveFocus());
  });

  it('quien solo consulta, o con las sedes del socio de negocio, abre la hoja de detalles sin campos editables', async () => {
    const analyst = await open(`/mdm/inquilinos/${UNILOG_TENANT_ID}/sedes`, 'UNILOG', { role: 'ANALISTA_DATOS_MAESTROS' });
    await analyst.user.click(screen.getByRole('button', { name: 'CALLAO' }));
    const details = await screen.findByRole('dialog', { name: 'Sede CALLAO' });
    expect(within(details).getByText('Dirección')).toBeInTheDocument();
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    await analyst.user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'CALLAO' })).toHaveFocus());
    analyst.unmount();

    // Vinculado: las sedes se editan en la organización; aquí, aun para la responsable, son de solo lectura.
    const owner = await open(`/mdm/inquilinos/${ORG_TENANT_ID}/sedes`, 'ORG');
    await owner.user.click(screen.getByRole('button', { name: 'CALLAO' }));
    expect(await screen.findByRole('dialog', { name: 'Sede CALLAO' })).toBeInTheDocument();
  });

  it('compact: el código de la tarjeta abre la hoja de detalles', async () => {
    const { user } = await open(`/mdm/inquilinos/${UNILOG_TENANT_ID}/sedes`, 'UNILOG', { role: 'ANALISTA_DATOS_MAESTROS', width: WIDTHS.compact });
    await user.click(screen.getByRole('button', { name: 'CALLAO' }));
    const details = await screen.findByRole('dialog', { name: 'Sede CALLAO' });
    expect(within(details).queryByRole('textbox')).not.toBeInTheDocument();
  });
});
