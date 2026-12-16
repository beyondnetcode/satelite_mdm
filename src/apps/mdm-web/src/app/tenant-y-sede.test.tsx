import type { SignInTenant } from '@suite/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MDM_SESSION_KEY,
  MDM_TENANTS,
  createMdmSession,
  findTestUser,
  readSession,
  requestedTenant,
  withCurrentProfile,
  withoutTenantParam,
} from '../session/mdm-session.ts';
import { App } from './App.tsx';

const ACME: SignInTenant = { code: 'ACME', name: 'Acme Corporación' };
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
    storeSession('rosa.medina', ACME);
    globalThis.history.replaceState(null, '', '/mdm/tipos-de-rol?tenant=DOUKAST');
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText(/Tu sesión abierta es de Acme Corporación/u)).toBeInTheDocument();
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
    expect(session.profiles.every((profile) => profile.role === 'RESPONSABLE_MDM')).toBe(true);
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
