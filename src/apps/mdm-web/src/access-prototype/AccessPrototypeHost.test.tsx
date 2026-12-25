import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from '../app/App.tsx';

type User = ReturnType<typeof userEvent.setup>;

async function startPrototype(user: User): Promise<HTMLElement> {
  render(<App />);
  await user.click(await screen.findByRole('button', { name: 'Probar el prototipo' }));
  return screen.findByRole('complementary', { name: 'Mi acceso en MDM (simulado)' });
}

/** El contenido del token que muestra el panel. */
function tokenText(panel: HTMLElement): string {
  return within(panel).getByText(/"aud": "mdm-api"/u).textContent;
}

async function toggleUms(user: User, panel: HTMLElement) {
  await user.click(within(panel).getByRole('switch', { name: 'UMS contratado' }));
}

describe('prototipo «niveles de acceso»: MDM aplica el rol y la sede del token', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
    globalThis.history.replaceState(null, '', '/acceso');
  });
  afterEach(() => {
    globalThis.history.replaceState(null, '', '/');
  });

  it('Bruno en Callao sin UMS: el token trae VIEWER, sin permisos, y «Nuevo socio de negocio» queda deshabilitada con el motivo', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    expect(JSON.parse(tokenText(panel))).toEqual({
      aud: 'mdm-api',
      tenant_id: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a',
      sub: 'u-bruno',
      name: 'Bruno Díaz',
      role: 'VIEWER',
      branch_id: 'sede-callao',
    });
    expect(within(panel).getByRole('switch', { name: 'UMS contratado' })).toHaveAttribute('aria-checked', 'false');
    expect(within(panel).getByRole('list', { name: 'Funciones del manifiesto de MDM' })).toHaveTextContent(/Consultar Parties/u);

    const register = await screen.findByRole('button', { name: 'Nuevo socio de negocio' });
    expect(register).toHaveAttribute('aria-disabled', 'true');
    expect(register).toHaveAccessibleDescription(/^Tu rol en Callao, Consulta \(VIEWER\), no incluye «Crear y editar Parties» \(PARTIES_EDIT\)\./u);
  });

  it('Bruno con UMS edita las sedes (Analista de sedes); sin UMS, «Abrir sede» queda deshabilitada con el motivo', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    await toggleUms(user, panel);
    expect(JSON.parse(tokenText(panel))).toMatchObject({ role: 'tr-analista-sedes', branch_id: 'sede-callao' });
    expect(within(panel).getByText('Rol propio del tenant, proyectado desde UMS')).toBeInTheDocument();

    await user.click(within(panel).getByRole('link', { name: 'Ir a las sedes de Demo Logística' }));
    const open = await screen.findByRole('button', { name: 'Abrir sede' });
    expect(open).not.toHaveAttribute('aria-disabled');
    expect(await screen.findByText('Lima Centro', { selector: 'td *, td, th *, th, p, span' })).toBeInTheDocument();

    await toggleUms(user, panel);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Abrir sede' })).toHaveAttribute('aria-disabled', 'true'));
    expect(screen.getByRole('button', { name: 'Abrir sede' })).toHaveAccessibleDescription(/no incluye «Editar sedes» \(BRANCHES_EDIT\)/u);
    expect(within(panel).getByText('Suspendida')).toBeInTheDocument();
  });

  it('Carla en Paita con UMS es Auditor: consulta Parties sin poder crearlas', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Persona' }), 'u-carla');
    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Sede' }), 'sede-paita');
    expect(JSON.parse(tokenText(panel))).toMatchObject({ sub: 'u-carla', role: 'VIEWER', branch_id: 'sede-paita' });

    await toggleUms(user, panel);
    expect(JSON.parse(tokenText(panel))).toMatchObject({ role: 'tr-auditor', branch_id: 'sede-paita' });
    const register = await screen.findByRole('button', { name: 'Nuevo socio de negocio' });
    await waitFor(() => expect(register).toHaveAccessibleDescription(/^Tu rol en Paita, Auditor \(tr-auditor\), no incluye «Crear y editar Parties»/u));
  });

  it('Diego no tiene acceso a MDM: no hay token y MDM no se monta', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Persona' }), 'u-diego');
    expect(await screen.findByRole('heading', { level: 1, name: 'Diego Paz no tiene acceso a MDM' })).toBeInTheDocument();
    expect(within(panel).getByText(/UMS no emite token de MDM para Diego Paz/u)).toBeInTheDocument();
    expect(within(panel).getByRole('combobox', { name: 'Sede' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
  });
});
