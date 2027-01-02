import type { MdmGateway } from '@mdm/contracts';
import { MdmMockStore } from '@mdm/mock';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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

async function openCatalog(options: Omit<MdmRenderOptions, 'path'> = {}) {
  const rendered = renderMdm({ ...options, path: '/mdm/relationship-types' });
  await screen.findByRole('heading', { level: 1, name: 'Tipos de relación' });
  return rendered;
}

function rowOf(name: string): HTMLElement {
  const table = screen.getByRole('table', { name: /^Tipos de relación/ });
  const row = within(table)
    .getAllByRole('row')
    .find((item) => within(item).queryByText(name, { exact: true }) !== null);
  if (row === undefined) throw new Error(`Sin fila para ${name}`);
  return row;
}

type User = Awaited<ReturnType<typeof openCatalog>>['user'];

async function openEditor(user: User, name: string) {
  await user.click(await screen.findByRole('button', { name: `Editar roles de ${name}` }));
  return screen.findByRole('dialog', { name: `Roles admitidos en «${name}»` });
}

function endOf(dialog: HTMLElement, legend: RegExp): HTMLElement {
  return within(dialog).getByRole('group', { name: legend });
}

describe('P-MDM-07 Tipos de relación: consulta (0.21.0, D-971)', () => {
  it('quien administra ve la entrada en Configuración y la tabla con los roles por extremo', async () => {
    await openCatalog();
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(rail).getByRole('link', { name: 'Tipos de relación' })).toHaveAttribute('aria-current', 'page');
    await screen.findByText('3 tipos de relación');
    const agent = rowOf('Agente de');
    expect(within(agent).getByText('AGENT_OF')).toBeInTheDocument();
    expect(within(agent).getByText('Exige al menos un rol')).toBeInTheDocument();
    expect(within(agent).getByText('Cualquier socio de negocio')).toBeInTheDocument();
    expect(within(agent).getByText(/Agente de aduanas/)).toBeInTheDocument();
    expect(within(rowOf('Matriz de')).queryByText('Exige al menos un rol')).not.toBeInTheDocument();
  });

  it('el tipo no se edita: su código abre la hoja de detalles de solo lectura; las reglas siguen en «Editar roles»', async () => {
    const { user } = await openCatalog();
    await screen.findByText('3 tipos de relación');
    await user.click(within(rowOf('Agente de')).getByRole('button', { name: 'AGENT_OF' }));
    const details = await screen.findByRole('dialog', { name: 'Tipo de relación Agente de' });
    expect(within(details).getByText('Código')).toBeInTheDocument();
    expect(within(details).getByText('AGENT_OF')).toBeInTheDocument();
    expect(within(details).getByText('Exige al menos un rol')).toBeInTheDocument();
    expect(within(details).getByText('Cualquier socio de negocio')).toBeInTheDocument();
    expect(within(details).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Guardar' })).not.toBeInTheDocument();
    await user.click(within(details).getByRole('button', { name: 'Cerrar' }));
    await waitFor(() => expect(within(rowOf('Agente de')).getByRole('button', { name: 'AGENT_OF' })).toHaveFocus());
    expect(await openEditor(user, 'Agente de')).toBeInTheDocument();
  });

  it('sin el permiso no figura en el menú y, por dirección, se explica sin cargar nada', async () => {
    const listRelationshipKinds = vi.fn<MdmGateway['listRelationshipKinds']>();
    await openCatalog({ role: 'CONSULTOR', decorateGateway: (base) => overrideGateway(base, { listRelationshipKinds }) });
    const rail = screen.getByRole('navigation', { name: 'Navegación de MDM' });
    expect(within(rail).queryByRole('link', { name: 'Tipos de relación' })).not.toBeInTheDocument();
    expect(screen.getByText(/Esta pantalla es para quien administra los catálogos de MDM/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(listRelationshipKinds).not.toHaveBeenCalled();
  });
});

describe('P-MDM-07 Tipos de relación: editar roles (C-24, C-25)', () => {
  it('añadir un rol al destino guarda, avisa y actualiza la tabla', async () => {
    const { user, store } = await openCatalog();
    const dialog = await openEditor(user, 'Agente de');
    await user.click(within(endOf(dialog, /Destino: Representada/)).getByRole('checkbox', { name: /Línea naviera/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Roles admitidos guardados.')).toBeInTheDocument();
    await waitFor(() => expect(within(rowOf('Agente de')).getByText('Línea naviera')).toBeInTheDocument());
    expect(store.relationshipKinds.get('AGENT_OF')).toMatchObject({ toRoleTypeCodes: ['SHIPPING_LINE'], version: 2 });
  });

  it('el origen de «Agente de» no puede quedar sin roles', async () => {
    const { user, store } = await openCatalog();
    const dialog = await openEditor(user, 'Agente de');
    const origin = endOf(dialog, /Origen: Agente/);
    expect(within(origin).getByText('Este extremo exige al menos un rol.')).toBeInTheDocument();
    for (const box of within(origin).getAllByRole('checkbox', { checked: true })) await user.click(box);
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect((await within(dialog).findAllByText('Marca al menos un rol en este extremo.')).length).toBeGreaterThan(0);
    expect(store.relationshipKinds.get('AGENT_OF')?.version).toBe(1);
  });

  it('quitar un rol del que dependen relaciones vigentes muestra cuáles y no guarda', async () => {
    const changeRelationshipKindRoleRules = vi.fn<MdmGateway['changeRelationshipKindRoleRules']>();
    const { user } = await openCatalog({ decorateGateway: (base) => overrideGateway(base, { changeRelationshipKindRoleRules }) });
    const dialog = await openEditor(user, 'Agente de');
    await user.click(within(endOf(dialog, /Origen: Agente/)).getByRole('checkbox', { name: /Agente marítimo/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await within(dialog).findByText(/relaci(ón|ones) vigentes? o por empezar dependen? de/)).toBeInTheDocument();
    expect(within(dialog).getAllByText(/AGENCIA MARÍTIMA DEL SUR S\.A\.C\. \(Origen, agente\), con Agente marítimo/).length).toBeGreaterThan(0);
    expect(within(dialog).queryByText(/otras? empresas? de la suite/)).not.toBeInTheDocument();
    expect(changeRelationshipKindRoleRules).not.toHaveBeenCalled();
  });

  it.each([
    { others: 2, total: 5, text: /^2 son de otras empresas de la suite/ },
    { others: 1, total: 4, text: /^1 es de otra empresa de la suite/ },
  ])('con 3 relaciones propias y $others ajenas dice cuántas son de otras empresas, sin nombrarlas', async ({ others, total, text }) => {
    const own = ['UNO', 'DOS', 'TRES'].map((name, index) => ({
      relationshipId: `0196f000-0000-7000-8000-00000000000${String(index)}`,
      end: 'from' as const,
      partyId: `0196f000-0000-7000-8000-00000000001${String(index)}`,
      code: name,
      legalName: `Propia ${name}`,
      validFrom: null,
      roleTypeCodes: ['SHIPPING_AGENT'],
    }));
    const getRelationshipKindImpact = vi.fn<MdmGateway['getRelationshipKindImpact']>().mockResolvedValue({
      kindCode: 'AGENT_OF',
      relationshipCount: 9,
      affectedCount: total + others,
      affectedRelationshipCount: total,
      otherTenantsRelationshipCount: others,
      items: own,
      nextCursor: null,
      hasMore: false,
    });
    const { user } = await openCatalog({ decorateGateway: (base) => overrideGateway(base, { getRelationshipKindImpact }) });
    const dialog = await openEditor(user, 'Agente de');
    await user.click(within(endOf(dialog, /Origen: Agente/)).getByRole('checkbox', { name: /Agente marítimo/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await within(dialog).findByText(`${String(total)} relaciones vigentes o por empezar dependen de los roles que quitas.`)).toBeInTheDocument();
    expect(within(dialog).getByText(text)).toBeInTheDocument();
    expect(within(dialog).getAllByRole('listitem').map((item) => item.textContent)).toEqual(own.map(({ legalName }) => expect.stringContaining(legalName) as string));
    expect(within(dialog).queryByText(/Hay más en tu empresa/)).not.toBeInTheDocument();
  });

  it('una relación que aún no empieza también bloquea, y la línea dice cuándo empieza (D-141)', async () => {
    const store = new MdmMockStore();
    const agent = [...store.relationships.values()].find((item) => item.kindCode === 'AGENT_OF' && item.status === 'Active');
    if (agent === undefined) throw new Error('Semilla inesperada');
    for (const [id, item] of store.relationships) if (item.kindCode === 'AGENT_OF' && item !== agent) store.relationships.delete(id);
    Object.assign(agent, { validFrom: '2099-01-15', validTo: null });
    const { user } = await openCatalog({ store });
    const dialog = await openEditor(user, 'Agente de');
    await user.click(within(endOf(dialog, /Origen: Agente/)).getByRole('checkbox', { name: /Agente marítimo/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await within(dialog).findByText('1 relación vigente o por empezar depende de un rol que quitas.')).toBeInTheDocument();
    expect(within(dialog).getByRole('listitem')).toHaveTextContent(/; empieza el 15\/01\/2099$/);
    expect(store.relationshipKinds.get('AGENT_OF')?.version).toBe(1);
  });

  it('un 412 ofrece recargar y conserva el borrador', async () => {
    const { user, store } = await openCatalog();
    const dialog = await openEditor(user, 'Matriz de');
    const kind = store.relationshipKinds.get('PARENT_OF');
    if (kind !== undefined) kind.version = 5;
    await user.click(within(endOf(dialog, /Destino: Filial/)).getByRole('checkbox', { name: /Cliente/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }));

    expect(await within(dialog).findByText(/Otra persona cambió los roles de este tipo de relación/)).toBeInTheDocument();
    expect(within(endOf(dialog, /Destino: Filial/)).getByRole('checkbox', { name: /Cliente/ })).toBeChecked();
  });
});
