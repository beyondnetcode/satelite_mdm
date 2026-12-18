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

  it('Ana en Callao sin UMS: el token trae OPERATOR, el predeterminado, y MDM le abre todo, sin filtros funcionales', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    expect(JSON.parse(tokenText(panel))).toEqual({
      aud: 'mdm-api',
      tenant_id: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a',
      sub: 'u-ana',
      name: 'Ana Torres',
      role: 'OPERATOR',
      branch_id: 'sede-callao',
    });
    expect(within(panel).getByRole('switch', { name: 'UMS contratado' })).toHaveAttribute('aria-checked', 'false');
    expect(within(panel).getByText('Rol de serie del manifiesto de MDM · predeterminado')).toBeInTheDocument();

    await user.click(within(panel).getByRole('link', { name: 'Ir a las sedes de Demo Logística' }));
    expect(await screen.findByRole('button', { name: 'Abrir sede' })).not.toHaveAttribute('aria-disabled');
  });

  it('Bruno con UMS edita las sedes (Analista de sedes); sin UMS su asignación queda suspendida y se queda sin MDM', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);
    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Persona' }), 'u-bruno');
    expect(await screen.findByRole('heading', { level: 1, name: 'Bruno Díaz no tiene acceso a MDM' })).toBeInTheDocument();
    expect(screen.getByText(/Sus asignaciones de MDM están suspendidas/u)).toBeInTheDocument();
    expect(within(panel).getByText(/sus asignaciones están suspendidas/u)).toBeInTheDocument();

    await toggleUms(user, panel);
    expect(JSON.parse(tokenText(panel))).toMatchObject({ role: 'tr-analista-sedes', branch_id: 'sede-callao' });
    expect(within(panel).getByText('Rol propio del tenant, proyectado desde UMS')).toBeInTheDocument();

    await user.click(within(panel).getByRole('link', { name: 'Ir a las sedes de Demo Logística' }));
    const open = await screen.findByRole('button', { name: 'Abrir sede' });
    expect(open).not.toHaveAttribute('aria-disabled');
    expect(await screen.findByText('Lima Centro', { selector: 'td *, td, th *, th, p, span' })).toBeInTheDocument();

    await toggleUms(user, panel);
    expect(await screen.findByRole('heading', { level: 1, name: 'Bruno Díaz no tiene acceso a MDM' })).toBeInTheDocument();
    expect(within(panel).getByText('Suspendida')).toBeInTheDocument();
    expect(within(panel).getByText('Sin token: asignación suspendida')).toBeInTheDocument();
  });

  it('Carla en Paita con UMS es Auditor: consulta Parties sin poder crearlas', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Persona' }), 'u-carla');
    await toggleUms(user, panel);
    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Sede' }), 'sede-paita');
    expect(JSON.parse(tokenText(panel))).toMatchObject({ sub: 'u-carla', role: 'tr-auditor', branch_id: 'sede-paita' });
    const register = await screen.findByRole('button', { name: 'Nueva organización' });
    await waitFor(() => expect(register).toHaveAccessibleDescription(/^Tu rol en Paita, Auditor \(tr-auditor\), no incluye «Crear y editar Parties»/u));
  });

  it('Diego no tiene acceso a MDM: no hay token y MDM no se monta', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Persona' }), 'u-diego');
    expect(await screen.findByRole('heading', { level: 1, name: 'Diego Paz no tiene acceso a MDM' })).toBeInTheDocument();
    expect(within(panel).getByText(/UMS no emite token de MDM para Diego Paz/u)).toBeInTheDocument();
    expect(within(panel).getByRole('combobox', { name: 'Sede' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Nueva organización' })).not.toBeInTheDocument();
  });
});
