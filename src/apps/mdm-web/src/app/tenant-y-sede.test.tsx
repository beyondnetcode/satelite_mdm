import type { SignInTenant } from '@suite/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MDM_SESSION_KEY,
  MDM_TENANTS,
  createMdmSession,
  readSession,
  requestedTenant,
  withCurrentProfile,
  withoutTenantParam,
} from '../session/mdm-session.ts';
import { MDM_TEST_USERS, findTestUser, testUsersOf } from '../session/mdm-test-users.ts';
import { App } from './App.tsx';

const BETA: SignInTenant = { code: 'BETA', name: 'Beta Comercial' };
const DOUKAST: SignInTenant = { code: 'DOUKAST', name: 'Doukast Digital & Logistics S.A.C.' };

function testUser(id: string) {
  const found = findTestUser(id);
  if (found === undefined) throw new Error(`falta la persona de prueba ${id}`);
  return found;
}

function storeSession(userId: string, tenant: SignInTenant) {
  globalThis.sessionStorage.setItem(MDM_SESSION_KEY, JSON.stringify(createMdmSession(testUser(userId), tenant, Date.now())));
}

async function signInWith(user: ReturnType<typeof userEvent.setup>, fullName: string) {
  await user.click(screen.getByRole('button', { name: 'Usuarios de prueba' }));
  await user.click(screen.getByRole('menuitem', { name: new RegExp(`Usar a ${fullName}`, 'u') }));
}

/** La organización llega del lanzador de la suite por la URL (`?tenant=`) y la sede se elige dentro de MDM (D-056). */
describe('organización desde el lanzador de la suite', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
  });
  afterEach(() => {
    globalThis.history.replaceState(null, '', '/');
  });

  it('sin sesión abre el acceso con el tenant fijo y, al entrar, vuelve a la dirección pedida sin el parámetro', async () => {
    globalThis.history.replaceState(null, '', '/mdm/tipos-de-rol?tenant=doukast');
    const user = userEvent.setup();
    render(<App />);

    const company = await screen.findByRole('combobox', { name: /Empresa \(tenant\)/u });
    expect(company).toHaveValue('DOUKAST');
    expect(company).toBeDisabled();
    expect(screen.getByText('La eligió la suite al abrir MDM.')).toBeInTheDocument();

    await signInWith(user, 'Rosa Medina');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 })).toBeInTheDocument();
    expect(globalThis.location.pathname).toBe('/mdm/tipos-de-rol');
    expect(globalThis.location.search).toBe('');
    expect(readSession(globalThis.sessionStorage)?.tenant).toEqual(DOUKAST);
  });

  it('un código desconocido se ignora: el acceso es el de siempre', async () => {
    globalThis.history.replaceState(null, '', '/mdm/organizaciones?tenant=NO_EXISTE');
    render(<App />);

    const company = await screen.findByRole('combobox', { name: /Empresa \(tenant\)/u });
    expect(company).toBeEnabled();
    expect(company).toHaveValue(MDM_TENANTS[0]?.code);
    expect(screen.queryByText('La eligió la suite al abrir MDM.')).not.toBeInTheDocument();
  });

  it('con una sesión de otro tenant pide entrar de nuevo con el que llegó', async () => {
    storeSession('rosa.medina', BETA);
    globalThis.history.replaceState(null, '', '/mdm/tipos-de-rol?tenant=DOUKAST');
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/Tu sesión abierta es de Beta Comercial/u)).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Empresa \(tenant\)/u })).toHaveValue('DOUKAST');

    await signInWith(user, 'Jorge Paredes');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 })).toBeInTheDocument();
    const session = readSession(globalThis.sessionStorage);
    expect(session?.tenant.code).toBe('DOUKAST');
    expect(session?.user.id).toBe('jorge.paredes');
  });

  it('con una sesión del mismo tenant entra directo y retira el parámetro', async () => {
    storeSession('rosa.medina', DOUKAST);
    globalThis.history.replaceState(null, '', '/mdm/tipos-de-rol?tenant=DOUKAST');
    render(<App />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 })).toBeInTheDocument();
    expect(globalThis.location.search).toBe('');
  });

  it('la raíz conserva el parámetro al llevar al inicio de MDM', async () => {
    globalThis.history.replaceState(null, '', '/?tenant=GLORIA');
    render(<App />);

    expect(await screen.findByRole('combobox', { name: /Empresa \(tenant\)/u })).toHaveValue('GLORIA');
  });
});

describe('sede dentro de MDM', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
  });
  afterEach(() => {
    globalThis.history.replaceState(null, '', '/');
  });

  it('con una sola sede no se pregunta: se entra directo a ella', async () => {
    globalThis.history.replaceState(null, '', '/acceso');
    const user = userEvent.setup();
    render(<App />);

    await signInWith(user, 'Carlos Vega');
    expect(screen.queryByRole('combobox', { name: /Sede/u })).not.toBeInTheDocument();
  });

  it('con varias sedes se elige con cuál entrar', async () => {
    globalThis.history.replaceState(null, '', '/mdm/tipos-de-rol?tenant=DOUKAST');
    const user = userEvent.setup();
    render(<App />);

    await screen.findByRole('heading', { level: 1, name: 'Inicia sesión' });
    await signInWith(user, 'Andrés Cárdenas');
    const site = screen.getByRole('combobox', { name: /Sede/u });
    expect(site).toHaveValue('Callao');
    await user.selectOptions(site, 'Piura');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 })).toBeInTheDocument();
    const session = readSession(globalThis.sessionStorage);
    expect(session?.currentSite).toBe('Piura');
    expect(session?.currentProfileBySystem.MDM).toBe('admin.plataforma:MDM:PIURA');
  });

  it('cambia la sede desde «Tu sesión» de la cabecera y vuelve a montar MDM con el perfil nuevo', async () => {
    storeSession('admin.plataforma', DOUKAST);
    globalThis.history.replaceState(null, '', '/mdm/tipos-de-rol');
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cuenta de Andrés Cárdenas' }));
    expect(screen.getByText(/Doukast Digital & Logistics S\.A\.C\. \(DOUKAST\)/u)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cambiar sede de trabajo' }));

    const dialog = await screen.findByRole('dialog', { name: 'Elige tu perfil de MDM' });
    await user.click(within(dialog).getByRole('radio', { name: /Piura/u }));
    await user.click(within(dialog).getByRole('button', { name: 'Cambiar' }));

    await waitFor(() => expect(readSession(globalThis.sessionStorage)?.currentSite).toBe('Piura'));
    expect(readSession(globalThis.sessionStorage)?.currentProfileBySystem.MDM).toBe('admin.plataforma:MDM:PIURA');
    expect(await screen.findByText(/Ahora trabajas en MDM como .*Piura/u)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe('sesión con varias sedes', () => {
  it('concede un perfil de MDM por sede y siempre deja una vigente', () => {
    const admin = testUser('admin.plataforma');
    const session = createMdmSession(admin, DOUKAST, Date.parse('2026-12-16T08:00:00-05:00'));
    expect(session.profiles.map((profile) => profile.profileId)).toEqual(['admin.plataforma:MDM:CALLAO', 'admin.plataforma:MDM:PIURA']);
    // Alineado con la suite (G-664): analista de datos maestros en las dos sedes.
    expect(session.profiles.every((profile) => profile.role === 'ANALISTA_DATOS_MAESTROS')).toBe(true);
    expect(session.tenant).toEqual(DOUKAST);
    expect(session.currentSite).toBe('Callao');

    const inPiura = withCurrentProfile(session, 'admin.plataforma:MDM:PIURA');
    expect(inPiura?.currentSite).toBe('Piura');
    expect(inPiura?.currentProfileBySystem.MDM).toBe('admin.plataforma:MDM:PIURA');
    // Un perfil ajeno no cambia nada.
    expect(withCurrentProfile(session, 'rosa.medina:MDM:CALLAO')).toBeNull();
    // Una sede que no es suya no se concede: se entra a la primera.
    expect(createMdmSession(testUser('rosa.medina'), DOUKAST, Date.now(), 'Piura').currentSite).toBe('Callao');
  });

  it('lee el tenant de la URL sin distinguir mayúsculas e ignora el desconocido', () => {
    expect(requestedTenant('?tenant=doukast')).toEqual(DOUKAST);
    expect(requestedTenant('?tenant=ACEROS_AREQUIPA')?.name).toBe('Corporación Aceros Arequipa S.A.');
    expect(requestedTenant('?tenant=NO_EXISTE')).toBeUndefined();
    expect(requestedTenant('')).toBeUndefined();
    expect(withoutTenantParam('?tenant=DOUKAST&simulation=slow')).toBe('?simulation=slow');
    expect(withoutTenantParam('?tenant=DOUKAST')).toBe('');
  });
});

/** Las personas de prueba son de un tenant, como en la suite (D-056): la lista y el acceso siguen al tenant elegido. */
describe('usuarios de prueba por tenant', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
  });
  afterEach(() => {
    globalThis.history.replaceState(null, '', '/');
  });

  it('la lista dice de qué tenant es y cambia al cambiar el tenant', async () => {
    globalThis.history.replaceState(null, '', '/acceso');
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Usuarios de prueba' }));
    expect(screen.getByText('Usuarios de prueba de Doukast Digital & Logistics S.A.C.')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Usar a Rosa Medina/u })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: /Mónica Aguilar/u })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: /Empresa \(tenant\)/u }), 'ACME');
    const menu = screen.getByRole('menu', { name: 'Usuarios de prueba de Acme Logística S.A.' });
    expect(within(menu).getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      expect.stringContaining('Mónica Aguilar'),
      expect.stringContaining('Fernando Rivas'),
      expect.stringContaining('Verónica Llanos'),
    ]);
    expect(within(menu).queryByRole('menuitem', { name: /Rosa Medina/u })).not.toBeInTheDocument();
  });

  it('con el tenant del lanzador, solo sus personas', async () => {
    globalThis.history.replaceState(null, '', '/mdm/organizaciones?tenant=ALICORP');
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Usuarios de prueba' }));
    const menu = screen.getByRole('menu', { name: 'Usuarios de prueba de Alicorp S.A.A.' });
    expect(within(menu).getAllByRole('menuitem')).toHaveLength(3);
    expect(within(menu).getByRole('menuitem', { name: /Usar a Lucía Medina/u })).toBeInTheDocument();
  });

  it('un tenant sin personas de MDM lo dice', async () => {
    globalThis.history.replaceState(null, '', '/mdm/organizaciones?tenant=ACEROS_AREQUIPA');
    const user = userEvent.setup();
    render(<App />);

    await user.click(await screen.findByRole('button', { name: 'Usuarios de prueba' }));
    expect(screen.getByText('Este tenant no tiene usuarios de prueba en MDM.')).toBeInTheDocument();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('rechaza a una persona de otro tenant', async () => {
    globalThis.history.replaceState(null, '', '/mdm/organizaciones?tenant=ACME');
    const user = userEvent.setup();
    render(<App />);

    await user.type(await screen.findByRole('textbox', { name: /Usuario/u }), 'rosa.medina');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByText(/Ese usuario no pertenece a Acme Logística S\.A\./u)).toBeInTheDocument();
    expect(globalThis.sessionStorage.getItem(MDM_SESSION_KEY)).toBeNull();
  });

  it('cada persona es única y de un tenant del acceso; los casos de la suite conservan su usuario', () => {
    const ids = MDM_TEST_USERS.map((person) => person.id);
    expect(new Set(ids).size).toBe(ids.length);
    const codes = new Set(MDM_TENANTS.map((tenant) => tenant.code));
    expect(MDM_TEST_USERS.every((person) => codes.has(person.tenant))).toBe(true);
    expect(testUsersOf('ACME').map((person) => person.id)).toEqual(['monica.aguilar', 'fernando.rivas', 'veronica.llanos']);
    expect(testUsersOf('GLORIA').map((person) => person.id)).toEqual(['elena.castro', 'miguel.flores', 'martin.quispe']);
    expect(testUsersOf('RANSA').map((person) => person.id)).toEqual(['natalia.cruz']);
    expect(testUser('fernando.rivas')).toMatchObject({ initials: 'FR', role: 'CONSULTOR', sites: ['Piura'] });
  });
});
