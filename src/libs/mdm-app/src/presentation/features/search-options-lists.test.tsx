import type { MdmGateway, PlaceCursorQuery, ServiceQuery, TenantQuery, TradeLocationQuery } from '@mdm/contracts';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../../testing/dialog-polyfill.ts';
import { renderMdm } from '../../testing/mdm-harness.tsx';
import { overrideGateway } from '../../testing/override-gateway.ts';

/**
 * «Opciones de búsqueda» en Puertos, Geografía, Inquilinos y Servicios (UI-MDM-001 §5.4, G-1653): el botón `tune` de la barra
 * abre `AdvancedSearchFrame`; «Buscar» aplica todo junto; la X, «Cancelar» y `Escape` cierran sin consultar (ADR-0283).
 */

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

const OWNER = 'RESPONSABLE_MDM';
const OPTIONS = 'Opciones de búsqueda';

interface Screen {
  readonly name: string;
  readonly path: string;
  readonly heading: string;
  /** Cuenta las consultas de la lista. */
  readonly spy: (calls: unknown[]) => (base: MdmGateway) => MdmGateway;
  /** Un campo `select` del panel y el valor que se elige para aplicar. */
  readonly select: { readonly label: string; readonly value: string };
  /** Lo que la consulta debe llevar tras aplicar. */
  readonly expected: Record<string, unknown>;
}

const SCREENS: readonly Screen[] = [
  {
    name: 'Puertos',
    path: '/mdm/puertos',
    heading: 'Puertos',
    spy: (calls) => (base) => overrideGateway(base, { searchTradeLocations: (query: TradeLocationQuery, options) => (calls.push(query), base.searchTradeLocations(query, options)) }),
    select: { label: 'País', value: 'PE' },
    expected: { countryCode: 'PE' },
  },
  {
    name: 'Geografía',
    path: '/mdm/geografia',
    heading: 'Geografía',
    spy: (calls) => (base) => overrideGateway(base, { searchPlacesByCursor: (query: PlaceCursorQuery, options) => (calls.push(query), base.searchPlacesByCursor(query, options)) }),
    select: { label: 'País', value: 'PE' },
    expected: { countryCode: 'PE' },
  },
  {
    name: 'Inquilinos',
    path: '/mdm/inquilinos',
    heading: 'Inquilinos',
    spy: (calls) => (base) => overrideGateway(base, { listTenants: (query: TenantQuery, options) => (calls.push(query), base.listTenants(query, options)) }),
    select: { label: 'Origen', value: 'vinculados' },
    expected: { linked: true },
  },
  {
    name: 'Servicios',
    path: '/mdm/servicios',
    heading: 'Servicios',
    spy: (calls) => (base) => overrideGateway(base, { listServices: (query: ServiceQuery, options) => (calls.push(query), base.listServices(query, options)) }),
    select: { label: 'Uso', value: 'SALE' },
    expected: { usageKind: 'SALE' },
  },
];

async function openScreen(target: Screen) {
  const calls: unknown[] = [];
  const rendered = renderMdm({ path: target.path, role: OWNER, decorateGateway: target.spy(calls) });
  await screen.findByRole('heading', { level: 1, name: target.heading });
  return { ...rendered, calls };
}

async function chooseIn(dialog: HTMLElement, user: ReturnType<typeof renderMdm>['user'], target: Screen): Promise<void> {
  const field = within(dialog).getByRole('combobox', { name: target.select.label });
  await waitFor(() => expect(within(field).queryByRole('option', { name: (_, element) => (element as HTMLOptionElement).value === target.select.value })).not.toBeNull());
  await user.selectOptions(field, target.select.value);
}

describe.each(SCREENS)('$name: «Opciones de búsqueda»', (target) => {
  it('abre el panel, «Buscar» aplica lo elegido de una vez y la insignia lo cuenta', async () => {
    const { user, calls } = await openScreen(target);
    expect(calls, 'abre vacía (ADR-0283)').toHaveLength(0);
    await user.click(screen.getByRole('button', { name: OPTIONS }));
    const dialog = await screen.findByRole('dialog', { name: OPTIONS });
    await chooseIn(dialog, user, target);
    expect(calls, 'elegir en el borrador no consulta').toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(calls.at(-1)).toMatchObject(target.expected));
    expect(screen.queryByRole('dialog', { name: OPTIONS })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `${OPTIONS}, 1 aplicado` })).toBeInTheDocument();
  });

  it('«Cancelar» y `Escape` cierran sin consultar y descartan el borrador; «Restablecer» lo vacía', async () => {
    const { user, calls } = await openScreen(target);
    const trigger = screen.getByRole('button', { name: OPTIONS });
    await user.click(trigger);
    let dialog = await screen.findByRole('dialog', { name: OPTIONS });
    await chooseIn(dialog, user, target);
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: OPTIONS })).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    await user.click(trigger);
    dialog = await screen.findByRole('dialog', { name: OPTIONS });
    const field = within(dialog).getByRole('combobox', { name: target.select.label });
    expect(field, 'el borrador descartado no vuelve').toHaveValue('');
    await chooseIn(dialog, user, target);
    await user.click(within(dialog).getByRole('button', { name: 'Restablecer' }));
    expect(field).toHaveValue('');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: OPTIONS })).not.toBeInTheDocument());
    expect(calls).toHaveLength(0);
  });
});
