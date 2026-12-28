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

describe('prototipo «niveles de acceso»: MDM consulta al UMS del tenant y suma los roles en la sede del filtro', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.localStorage.clear();
    globalThis.history.replaceState(null, '', '/acceso');
  });
  afterEach(() => {
    globalThis.history.replaceState(null, '', '/');
  });

  it('Ana en «Todas las sedes» sin UMS: el token no lleva rol ni sede, MDM no consulta y le abre todo', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    expect(JSON.parse(tokenText(panel))).toEqual({ aud: 'mdm-api', tenant_id: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a', sub: 'u-ana', name: 'Ana Torres' });
    expect(within(panel).getByRole('switch', { name: 'UMS contratado' })).toHaveAttribute('aria-checked', 'false');
    expect(within(panel).getByRole('combobox', { name: 'Sede' })).toHaveValue('todas');
    expect(within(panel).getByText('Sin UMS contratado, MDM no consulta: aplica el rol predeterminado.')).toBeInTheDocument();
    expect(within(panel).getByRole('heading', { name: 'Lo que MDM concede en Todas las sedes' })).toBeInTheDocument();

    await user.click(within(panel).getByRole('link', { name: 'Ir a las sedes de Demo Logística' }));
    expect(await screen.findByRole('button', { name: 'Abrir sede' })).not.toHaveAttribute('aria-disabled');
  });

  it('Bruno: sin UMS, MDM suspendido; con UMS, suma Consulta y Analista de sedes y edita sedes en Callao, no en «Todas»', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);
    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Persona' }), 'u-bruno');
    expect(await screen.findByRole('heading', { level: 1, name: 'Bruno Díaz no tiene acceso a MDM' })).toBeInTheDocument();
    expect(screen.getByText(/sus asignaciones de MDM quedaron suspendidas/u)).toBeInTheDocument();
    expect(within(panel).getAllByText('Suspendida')).toHaveLength(2);

    await toggleUms(user, panel);
    expect(JSON.parse(tokenText(panel))).toEqual(expect.not.objectContaining({ role: expect.anything() as unknown }));
    expect(within(panel).getByText('MDM pregunta: asignaciones de (DEMO, u-bruno, MDM)')).toBeInTheDocument();
    expect(within(panel).getByText('Consulta + Analista de sedes', { selector: 'p' })).toBeInTheDocument();

    await user.click(within(panel).getByRole('link', { name: 'Ir a las sedes de Demo Logística' }));
    const open = await screen.findByRole('button', { name: 'Abrir sede' });
    await waitFor(() => expect(open).toHaveAccessibleDescription(/^Tus roles en Todas las sedes \(Consulta \+ Analista de sedes\) no incluyen «Editar sedes»/u));

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Sede' }), 'sede-callao');
    expect(await screen.findByRole('button', { name: 'Abrir sede' })).not.toHaveAttribute('aria-disabled');
  });

  it('Carla en Paita con UMS es Auditor: consulta Parties sin poder crearlas', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Persona' }), 'u-carla');
    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Sede' }), 'sede-paita');
    await toggleUms(user, panel);
    expect(JSON.parse(tokenText(panel))).toEqual({ aud: 'mdm-api', tenant_id: '4b7e2c1a-9d3f-4e8b-a6c5-1f2e3d4c5b6a', sub: 'u-carla', name: 'Carla Ruiz' });
    const register = await screen.findByRole('button', { name: 'Nuevo socio de negocio' });
    await waitFor(() => expect(register).toHaveAccessibleDescription(/^Tus roles en Paita \(Auditor\) no incluyen «Crear y editar Parties»/u));
  });

  it('si el UMS del tenant no responde, MDM deniega', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);
    await toggleUms(user, panel);
    await user.click(within(panel).getByRole('switch', { name: 'El UMS del tenant no responde (simulado)' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Torres no tiene acceso a MDM' })).toBeInTheDocument();
    expect(screen.getByText(/El UMS del tenant no responde y no hay caché vigente/u)).toBeInTheDocument();
  });

  it('Diego no tiene acceso a MDM: no hay token y MDM no se monta', async () => {
    const user = userEvent.setup();
    const panel = await startPrototype(user);

    await user.selectOptions(within(panel).getByRole('combobox', { name: 'Persona' }), 'u-diego');
    expect(await screen.findByRole('heading', { level: 1, name: 'Diego Paz no tiene acceso a MDM' })).toBeInTheDocument();
    expect(within(panel).getByText(/no emite token de MDM para Diego Paz/u)).toBeInTheDocument();
    expect(within(panel).getByRole('combobox', { name: 'Sede' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Nuevo socio de negocio' })).not.toBeInTheDocument();
  });
});
