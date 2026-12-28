import type { SuiteProfile, SuiteSession, SwitchOutcome, SystemCode, SystemDescriptor } from '@suite/contracts';
import { SnackbarProvider } from '@suite/ui';
import { WIDTHS, setWidth } from '@suite/ui/testing';
import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { AccountMenu } from '../AccountMenu.tsx';
import { SystemFrame } from '../frame/SystemFrame.tsx';
import { HeaderThemeContext } from '../HeaderThemeContext.tsx';
import { LeaveGuardContext, type LeaveGuard } from '../LeaveGuardContext.tsx';
import { SuiteHeaderContext, type SuiteHeader } from '../SuiteHeaderContext.tsx';

const SIL: SystemDescriptor = { code: 'SIL', roleLabel: (role) => (role === 'JEFATURA' ? 'Jefatura' : null) };
const MDM: SystemDescriptor = { code: 'MDM', roleLabel: (role) => (role === 'ANALISTA' ? 'Analista' : null) };

const CALLAO: SuiteProfile = { profileId: 'p-cal', system: 'SIL', role: 'JEFATURA', site: 'Callao', businessUnit: { code: 'DEPOT' } };
const PIURA: SuiteProfile = { profileId: 'p-piu', system: 'SIL', role: 'JEFATURA', site: 'Piura', businessUnit: null };

function sessionOf(profiles: readonly SuiteProfile[]): SuiteSession {
  return {
    version: 1,
    sessionId: 's-1',
    user: { id: 'sofia.ramos', fullName: 'Sofía Ramos', firstName: 'Sofía', initials: 'SR' },
    tenant: { code: 'UNILOG', name: 'Unilog S.A.C.' },
    issuedAt: '2026-11-06T13:00:00Z',
    expiresAt: '2026-11-06T21:00:00Z',
    profiles,
    currentProfileBySystem: { SIL: 'p-cal' },
    currentSite: null,
  };
}

interface Options {
  readonly profiles?: readonly SuiteProfile[];
  readonly systems?: readonly SystemDescriptor[];
  readonly width?: number;
  readonly chooseProfile?: (system: SystemCode, profileId: string) => Promise<SwitchOutcome>;
  readonly guard?: LeaveGuard;
  readonly frame?: boolean;
  /** El anfitrión ofrece «Cambiar contraseña» (`HeaderSession.openChangePassword`). */
  readonly changePassword?: boolean;
}

function renderMenu({ profiles = [CALLAO], systems = [SIL], width = WIDTHS.expanded, chooseProfile, guard, frame = false, changePassword = false }: Options = {}) {
  setWidth(width);
  const session = sessionOf(profiles);
  const openSiteChooser = vi.fn();
  const openChangePassword = vi.fn();
  const choose = vi.fn(chooseProfile ?? (() => Promise.resolve<SwitchOutcome>({ type: 'ok', session })));
  const header: SuiteHeader = {
    user: session.user,
    signOut: () => undefined,
    notifications: {
      queryClient: new QueryClient(),
      queryRoot: ['prueba'],
      profile: null,
      unreadCount: 0,
      recent: [],
      list: () => Promise.resolve({ items: [], nextCursor: null, unread: 0 }),
      markRead: () => Promise.resolve({ type: 'ok', unread: 0 }),
      markAllRead: () => Promise.resolve({ type: 'ok', markedCount: 0, unread: 0 }),
      announce: () => undefined,
    },
    session: { session, systems, chooseProfile: choose, openSiteChooser, ...(changePassword ? { openChangePassword } : {}) },
  };
  const body = frame ? (
    <MemoryRouter initialEntries={['/service-requests']}>
      <SystemFrame
        systemName="SIL"
        destinations={[{ path: '/service-requests', label: 'Expedientes', icon: 'list_alt' }]}
        notifications={false}
        signIn={{ fullName: 'Sofía Ramos', roleLabel: 'Jefatura', site: 'Callao', businessUnit: { code: 'DEPOT' } }}
      >
        <h1>Bandeja</h1>
      </SystemFrame>
    </MemoryRouter>
  ) : (
    <AccountMenu currentSystem="SIL" />
  );
  const user = userEvent.setup();
  render(
    <SnackbarProvider>
      <HeaderThemeContext value={{ effectiveTheme: 'light', themeSelector: null }}>
        <SuiteHeaderContext value={header}>{guard === undefined ? body : <LeaveGuardContext value={guard}>{body}</LeaveGuardContext>}</SuiteHeaderContext>
      </HeaderThemeContext>
    </SnackbarProvider>,
  );
  return { user, choose, openSiteChooser, openChangePassword };
}

const term = (scope: HTMLElement, text: string): HTMLElement | null => within(scope).getByText(text).parentElement;

/**
 * Lo que un `dl` no admite (HTML; regla `definition-list` de axe, WCAG 1.3.1): hijos que no sean `dt`, `dd` o un `div` que
 * agrupe solo `dt` y `dd`. La estructura no tiene consulta por rol que la exprese; se recorre el DOM.
 */
function strayListChildren(scope: HTMLElement): string[] {
  const pair = (element: Element): boolean => element.tagName === 'DT' || element.tagName === 'DD';
  return [...scope.querySelectorAll('dl')].flatMap((list) =>
    [...list.children].filter((child) => !pair(child) && !(child.tagName === 'DIV' && [...child.children].every(pair))).map((child) => child.outerHTML),
  );
}

describe('«Cambiar contraseña» en el menú de cuenta', () => {
  it('va arriba, antes de «Tu sesión», cierra el menú y lleva a la pantalla a través del anfitrión', async () => {
    const { user, openChangePassword } = renderMenu({ changePassword: true });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    const entry = screen.getByRole('button', { name: 'Cambiar contraseña' });
    const block = screen.getByRole('region', { name: 'Tu sesión' });
    // Orden del documento: la entrada arriba, antes del resumen de la sesión y de «Cerrar sesión» (las acciones de la cuenta primero).
    expect(entry.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(entry.compareDocumentPosition(screen.getByRole('button', { name: 'Cerrar sesión' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(entry);
    expect(openChangePassword).toHaveBeenCalledOnce();
    expect(screen.queryByRole('region', { name: 'Tu sesión' })).not.toBeInTheDocument();
  });

  it('con cambios sin guardar pasa antes por «¿Salir sin guardar?»', async () => {
    const request = vi.fn<LeaveGuard['request']>();
    const { user, openChangePassword } = renderMenu({ changePassword: true, guard: { request } });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    expect(request).toHaveBeenCalledWith(openChangePassword);
    // Sin confirmar «Salir», no se navega.
    expect(openChangePassword).not.toHaveBeenCalled();
  });

  it('en `compact` también está en la hoja «Tu sesión»', async () => {
    const { user } = renderMenu({ changePassword: true, width: WIDTHS.compact });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cambiar contraseña' })).toBeInTheDocument();
  });

  it('sin la acción del anfitrión no se ofrece (aditivo)', async () => {
    const { user } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    expect(screen.queryByRole('button', { name: 'Cambiar contraseña' })).not.toBeInTheDocument();
  });
});

describe('«Tu sesión» en el menú de cuenta (UX-SIL-001-A2 §3.2)', () => {
  it('CA-11 y CA-12: empresa con código, sin fila de organización, sede de trabajo y la unidad del perfil vigente', async () => {
    const { user } = renderMenu();
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    const block = screen.getByRole('region', { name: 'Tu sesión' });
    expect(term(block, 'Empresa:')).toHaveTextContent('Empresa:Unilog S.A.C. (UNILOG)');
    expect(within(block).queryByText('Organización:')).not.toBeInTheDocument();
    expect(term(block, 'Sede de trabajo:')).toHaveTextContent('Sede de trabajo:Sede Callao');
    expect(term(block, 'Perfil:')).toHaveTextContent('Perfil:Jefatura');
    expect(term(block, 'Unidad:')).toHaveTextContent('Unidad:DEPOT');
    expect(within(block).getByText('Sesión iniciada a las 8:00 a. m.; vence a las 4:00 p. m.')).toBeInTheDocument();
    // Un solo sistema: el grupo va sin encabezado; un solo perfil: sin «Cambiar perfil».
    expect(within(block).queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    expect(within(block).queryByRole('button', { name: /Cambiar perfil/ })).not.toBeInTheDocument();
    expect(within(block).queryByRole('button', { name: 'Cambiar sede de trabajo' })).not.toBeInTheDocument();
  });

  it('CA-15: con dos perfiles de SIL lista «Callao (actual), Piura» y ofrece cambiar de perfil y de sede', async () => {
    const { user, openSiteChooser } = renderMenu({ profiles: [CALLAO, PIURA] });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    const block = screen.getByRole('region', { name: 'Tu sesión' });
    expect(term(block, 'Sedes:')).toHaveTextContent('Sedes:Callao (actual), Piura');
    expect(within(block).getByRole('button', { name: 'Cambiar perfil de SIL' })).toBeInTheDocument();
    // «Cambiar» va tras la sede, dentro de su `dd`: el `dl` solo agrupa pares término–valor.
    expect(term(block, 'Sede de trabajo:')).toHaveTextContent('Sede de trabajo:Todas las sedesCambiar');
    expect(strayListChildren(block)).toEqual([]);
    await user.click(within(block).getByRole('button', { name: 'Cambiar sede de trabajo' }));
    expect(openSiteChooser).toHaveBeenCalledOnce();
    expect(screen.queryByRole('region', { name: 'Tu sesión' })).not.toBeInTheDocument();
  });

  it('con varios sistemas cada grupo lleva su encabezado «{sigla} — {nombre}»', async () => {
    const { user } = renderMenu({ profiles: [CALLAO, { profileId: 'p-mdm', system: 'MDM', role: 'ANALISTA', site: 'Callao' }], systems: [SIL, MDM] });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    const headings = within(screen.getByRole('region', { name: 'Tu sesión' })).getAllByRole('heading', { level: 3 });
    expect(headings.map((heading) => heading.textContent)).toEqual(['MDM — Sistema de Datos Maestros', 'SIL — Sistema de Servicios Logísticos']);
  });

  it('cambio de perfil: «Elige tu perfil de SIL» con «Rol · Sede · Unidad», snackbar al cambiar y el diálogo se cierra', async () => {
    const { user, choose } = renderMenu({ profiles: [CALLAO, PIURA] });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    await user.click(screen.getByRole('button', { name: 'Cambiar perfil de SIL' }));
    const dialog = screen.getByRole('dialog', { name: 'Elige tu perfil de SIL' });
    expect(within(dialog).getByRole('radio', { name: 'Jefatura · Callao · DEPOT' })).toBeChecked();
    await user.click(within(dialog).getByRole('radio', { name: 'Jefatura · Piura · Todas las unidades' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cambiar' }));
    expect(choose).toHaveBeenCalledWith('SIL', 'p-piu');
    expect(await screen.findByText('Ahora trabajas en SIL como Jefatura · Piura · Todas las unidades.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Elige tu perfil de SIL' })).not.toBeInTheDocument());
  });

  it('CA-17: si el cambio falla, el diálogo dice que sigue el perfil anterior y ofrece reintentar', async () => {
    const { user, choose } = renderMenu({ profiles: [CALLAO, PIURA], chooseProfile: () => Promise.resolve({ type: 'unavailable', correlation: 'c-1' }) });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    await user.click(screen.getByRole('button', { name: 'Cambiar perfil de SIL' }));
    const dialog = screen.getByRole('dialog', { name: 'Elige tu perfil de SIL' });
    await user.click(within(dialog).getByRole('radio', { name: 'Jefatura · Piura · Todas las unidades' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cambiar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('No se pudo cambiar el perfil. Sigues con el anterior.');
    await user.click(within(dialog).getByRole('button', { name: 'Reintentar' }));
    expect(choose).toHaveBeenCalledTimes(2);
    expect(within(dialog).getByRole('radio', { name: 'Jefatura · Piura · Todas las unidades' })).toBeChecked();
  });

  it('CA-16: con cambios sin guardar pregunta antes de llamar a switch-profile; sin confirmar no se pide nada', async () => {
    const pending: Array<() => void> = [];
    const guard: LeaveGuard = { request: (action) => pending.push(action) };
    const { user, choose } = renderMenu({ profiles: [CALLAO, PIURA], guard });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    await user.click(screen.getByRole('button', { name: 'Cambiar perfil de SIL' }));
    const dialog = screen.getByRole('dialog', { name: 'Elige tu perfil de SIL' });
    await user.click(within(dialog).getByRole('radio', { name: 'Jefatura · Piura · Todas las unidades' }));
    await user.click(within(dialog).getByRole('button', { name: 'Cambiar' }));
    expect(pending).toHaveLength(1);
    expect(choose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Elige tu perfil de SIL' })).toBeInTheDocument();
    pending[0]?.();
    await waitFor(() => expect(choose).toHaveBeenCalledWith('SIL', 'p-piu'));
  });

  it('con más de cinco sistemas los grupos se pliegan y el del sistema actual queda abierto', async () => {
    const codes: readonly SystemCode[] = ['CMS', 'CNS', 'DT', 'MDM', 'SIL', 'YMS'];
    const systems = codes.map((code): SystemDescriptor => ({ code, roleLabel: () => 'Consulta', acceptsAllSites: true }));
    const profiles = codes.map((code): SuiteProfile => ({ profileId: `p-${code}`, system: code, role: 'X', site: null }));
    const { user } = renderMenu({ profiles, systems });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    const groups = [...screen.getByRole('region', { name: 'Tu sesión' }).querySelectorAll('details')];
    expect(groups).toHaveLength(6);
    expect(groups.filter((group) => group.open).map((group) => group.textContent)).toEqual([expect.stringMatching(/^SIL — /)]);
  });
});

describe('«Tu sesión» en compact (UX-SIL-001-A2 §3.4)', () => {
  it('el avatar abre una hoja a pantalla completa titulada «Tu sesión», con «Cerrar»', async () => {
    const { user } = renderMenu({ width: WIDTHS.compact });
    await user.click(screen.getByRole('button', { name: 'Cuenta de Sofía Ramos' }));
    const sheet = screen.getByRole('dialog', { name: 'Tu sesión' });
    expect(within(sheet).getByRole('button', { name: 'Cerrar' })).toBeInTheDocument();
    expect(within(sheet).getByText('Unidad:').parentElement).toHaveTextContent('Unidad:DEPOT');
    expect(within(sheet).getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument();
  });

  it('el chip de contexto bajo la barra dice «{Sede} · {Unidad}», su nombre empieza por ese texto y abre «Tu sesión»', async () => {
    const { user } = renderMenu({ width: WIDTHS.compact, frame: true });
    const chip = screen.getByRole('button', { name: 'Callao · DEPOT, ver tu sesión' });
    expect(chip).toHaveTextContent('Callao · DEPOT');
    await user.click(chip);
    expect(screen.getByRole('dialog', { name: 'Tu sesión' })).toBeInTheDocument();
  });

  it('desde medium no hay chip: la línea de contexto va en la barra', () => {
    renderMenu({ width: WIDTHS.medium, frame: true });
    expect(screen.queryByRole('button', { name: /ver tu sesión/ })).not.toBeInTheDocument();
    expect(screen.getByText('Jefatura · Callao · DEPOT')).toBeInTheDocument();
  });
});
