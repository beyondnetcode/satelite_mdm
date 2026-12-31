import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MDM_SESSION_KEY, createMdmSession, readSession } from '../session/mdm-session.ts';
import { findTestUser } from '../session/mdm-test-users.ts';
import { App } from './App.tsx';
import '../testing/preload-mdm.ts';

/** MDM autónomo (D-051): entra y funciona sin la Shell de la suite. */
describe('MDM autónomo', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
  });
  afterEach(() => {
    globalThis.history.replaceState(null, '', '/');
  });

  it('sin sesión lleva al acceso propio y, con un usuario de prueba, abre MDM en la dirección pedida', async () => {
    globalThis.history.replaceState(null, '', '/mdm/tipos-de-rol');
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Inicia sesión' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Usuarios de prueba' }));
    await user.click(screen.getByRole('menuitem', { name: /Usar a Rosa Medina/ }));
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 })).toBeInTheDocument();
    expect(globalThis.location.pathname).toBe('/mdm/tipos-de-rol');
    expect(readSession(globalThis.sessionStorage)?.user.id).toBe('rosa.medina');
  });

  it('rechaza un usuario que no es de prueba', async () => {
    globalThis.history.replaceState(null, '', '/acceso');
    const user = userEvent.setup();
    render(<App />);

    await user.type(await screen.findByRole('textbox', { name: /Usuario/ }), 'nadie');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByText(/No reconocemos ese usuario/)).toBeInTheDocument();
    expect(globalThis.sessionStorage.getItem(MDM_SESSION_KEY)).toBeNull();
  });
});

describe('sesión de MDM', () => {
  it('concede un único perfil de MDM para todo el tenant y vence a las 8 horas', () => {
    const consultor = findTestUser(' Carlos.Vega ');
    expect(consultor?.role).toBe('CONSULTOR');
    if (consultor === undefined) return;
    const now = Date.parse('2026-12-14T08:00:00-05:00');
    const session = createMdmSession(consultor, { code: 'ACME', name: 'Acme Corporación' }, now);
    expect(session.tenant).toEqual({ code: 'ACME', name: 'Acme Corporación' });
    expect(session.profiles).toEqual([{ profileId: 'carlos.vega:MDM', system: 'MDM', role: 'CONSULTOR', site: null }]);
    expect(session.expiresAt).toBe('2026-12-14T16:00:00-05:00');
  });

  it('una sesión vencida o ilegible es «sin sesión»', () => {
    const analista = findTestUser('rosa.medina');
    if (analista === undefined) throw new Error('falta la analista de prueba');
    const now = Date.parse('2026-12-14T08:00:00-05:00');
    globalThis.sessionStorage.setItem(MDM_SESSION_KEY, JSON.stringify(createMdmSession(analista, undefined, now)));
    expect(readSession(globalThis.sessionStorage, now + 1000)?.user.id).toBe('rosa.medina');
    expect(readSession(globalThis.sessionStorage, now + 9 * 60 * 60 * 1000)).toBeNull();
    globalThis.sessionStorage.setItem(MDM_SESSION_KEY, '{no es json');
    expect(readSession(globalThis.sessionStorage, now)).toBeNull();
  });
});
