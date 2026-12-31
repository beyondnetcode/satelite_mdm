import { SnackbarProvider } from '@suite/ui';
import { WIDTHS, setWidth } from '@suite/ui/testing';
import type { SuiteSession } from '@suite/contracts';
import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { HeaderThemeContext, type HeaderTheme } from '../HeaderThemeContext.tsx';
import { LeaveGuardContext, type LeaveGuard } from '../LeaveGuardContext.tsx';
import { SuiteHeaderContext, type SuiteHeader } from '../SuiteHeaderContext.tsx';
import { SystemFrame, type SystemFrameProps } from '../frame/SystemFrame.tsx';
import { useSystemFrame } from '../frame/SystemFrameContext.tsx';

/* Arnés de las pruebas de `SystemFrame`: el marco de MDM con la cabecera de la suite, en la dirección y el ancho pedidos. */

const USER: SuiteSession['user'] = { id: 'rosa.medina', fullName: 'Rosa Medina', firstName: 'Rosa', initials: 'RM' };

const HEADER: SuiteHeader = {
  user: USER,
  signOut: () => undefined,
  notifications: {
    queryClient: new QueryClient(),
    queryRoot: ['prueba', 'notificaciones'],
    profile: null,
    unreadCount: 0,
    recent: [],
    list: () => Promise.resolve({ items: [], nextCursor: null, unread: 0 }),
    markRead: () => Promise.resolve({ type: 'ok', unread: 0 }),
    markAllRead: () => Promise.resolve({ type: 'ok', markedCount: 0, unread: 0 }),
    announce: () => undefined,
  },
};

const THEME: HeaderTheme = { effectiveTheme: 'light', themeSelector: null };

export const BASE: Omit<SystemFrameProps, 'children'> = {
  systemName: 'MDM',
  destinations: [
    { path: '/mdm/business-partners', label: 'Organizaciones', icon: 'group' },
    { path: '/mdm/personas', label: 'Personas', icon: 'person', matchPrefixes: ['/mdm/contactos'] },
  ],
  primaryAction: { path: '/mdm/business-partners/new', label: 'Nueva organización', icon: 'add' },
  signIn: { fullName: 'Rosa Medina', roleLabel: 'Analista de datos maestros', site: 'Callao' },
  notifications: false,
};

/** Pantalla de prueba: su título es la dirección actual. */
function Screen() {
  const { pathname } = useLocation();
  return <h1>{`Pantalla ${pathname}`}</h1>;
}

/** Pantalla que pinta su propia cabecera en la barra de `compact`, con su botón para abrir el cajón. */
export function WithCompactHeader() {
  const frame = useSystemFrame();
  const register = frame?.registerCompactHeader;
  useEffect(() => {
    register?.(true);
    return () => register?.(false);
  }, [register]);
  return (
    <>
      <h1>Con cabecera propia</h1>
      <button type="button" onClick={() => frame?.openMenu()}>
        Abrir menú desde la pantalla
      </button>
    </>
  );
}

interface Options {
  readonly width?: number;
  readonly path?: string;
  readonly props?: Partial<SystemFrameProps>;
  readonly guard?: LeaveGuard;
  readonly content?: ReactNode;
}

export function renderFrame({ width = WIDTHS.expanded, path = '/mdm/business-partners', props = {}, guard, content = <Screen /> }: Options = {}) {
  setWidth(width);
  const user = userEvent.setup();
  const frame = (
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<h1>Portal</h1>} />
        <Route
          path="*"
          element={
            <SystemFrame {...BASE} {...props}>
              {content}
            </SystemFrame>
          }
        />
      </Routes>
    </MemoryRouter>
  );
  render(
    <SnackbarProvider>
      <SuiteHeaderContext value={HEADER}>
        <HeaderThemeContext value={THEME}>{guard === undefined ? frame : <LeaveGuardContext value={guard}>{frame}</LeaveGuardContext>}</HeaderThemeContext>
      </SuiteHeaderContext>
    </SnackbarProvider>,
  );
  return { user };
}

/** El riel plegado se recuerda en el navegador: cada prueba arranca con él desplegado. */
export const RAIL_COLLAPSED_KEY = 'suite.rail.collapsed';
