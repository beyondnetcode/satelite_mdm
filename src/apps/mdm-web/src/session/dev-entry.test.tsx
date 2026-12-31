import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app/App.tsx';
import { devSession } from './dev-entry.ts';
import { MDM_SESSION_KEY, createMdmSession } from './mdm-session.ts';
import { findTestUser } from './mdm-test-users.ts';
import '../testing/preload-mdm.ts';

describe('entrada directa de desarrollo (VITE_MDM_DEV_USER)', () => {
  beforeEach(() => {
    globalThis.sessionStorage.clear();
    globalThis.history.replaceState(null, '', '/mdm/tipos-de-rol');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    globalThis.history.replaceState(null, '', '/');
  });

  it('abre MDM con la persona indicada, sin pasar por el acceso', async () => {
    vi.stubEnv('VITE_MDM_DEV_USER', 'jorge.paredes');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 })).toBeInTheDocument();
    expect(globalThis.location.pathname).toBe('/mdm/tipos-de-rol');
  });

  it('respeta la sesión que ya tenía la pestaña', async () => {
    vi.stubEnv('VITE_MDM_DEV_USER', 'jorge.paredes');
    const carlos = findTestUser('carlos.vega');
    if (carlos === undefined) throw new Error('falta la persona de prueba');
    const stored = JSON.stringify(createMdmSession(carlos));
    globalThis.sessionStorage.setItem(MDM_SESSION_KEY, stored);
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: 'Tipos de rol' }, { timeout: 5000 });
    expect(globalThis.sessionStorage.getItem(MDM_SESSION_KEY)).toBe(stored);
  });

  it('sin la variable, con un usuario desconocido o fuera de desarrollo no hay entrada directa', () => {
    expect(devSession()).toBeNull();
    vi.stubEnv('VITE_MDM_DEV_USER', 'nadie');
    expect(devSession()).toBeNull();
    vi.stubEnv('VITE_MDM_DEV_USER', 'jorge.paredes');
    vi.stubEnv('DEV', false);
    expect(devSession()).toBeNull();
  });
});
