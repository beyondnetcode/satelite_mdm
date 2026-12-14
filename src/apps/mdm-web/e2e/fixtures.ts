import { MDM_SESSION_KEY, createMdmSession, findTestUser } from '../src/session/mdm-session.ts';
import { expect, test as base, type Page } from '@playwright/test';

/** Sesión sembrada: el usuario de prueba de MDM autónomo (D-051), por su identificador. */
export interface TestSessionOptions {
  readonly user: string;
}

/**
 * AYUDANTE DE PRUEBAS E2E: siembra la sesión de MDM en `sessionStorage` antes de que la página cargue, como si ya
 * se hubiera iniciado sesión, sin pasar por el acceso. La sesión no lleva credenciales. Se siembra una sola vez
 * por pestaña: si la prueba cierra la sesión, una recarga no la resucita.
 */
export async function seedSession(page: Page, options: TestSessionOptions): Promise<void> {
  const user = findTestUser(options.user);
  if (user === undefined) throw new Error(`Usuario de prueba desconocido: ${options.user}`);
  const session = JSON.stringify(createMdmSession(user));
  await page.addInitScript(
    ([key, value]) => {
      if (globalThis.sessionStorage.getItem('e2e.sembrada') !== null) return;
      globalThis.sessionStorage.setItem('e2e.sembrada', '1');
      if (key !== undefined && value !== undefined) globalThis.sessionStorage.setItem(key, value);
    },
    [MDM_SESSION_KEY, session],
  );
}

interface Options {
  /** Sesión sembrada; por defecto, la analista de datos maestros. `null`: sin sesión. */
  readonly session: TestSessionOptions | null;
}

export const test = base.extend<Options>({
  session: [{ user: 'rosa.medina' }, { option: true }],
  page: async ({ page, session }, provide) => {
    if (session !== null) await seedSession(page, session);
    await provide(page);
  },
});

/** Elige un usuario de prueba en el acceso: el menú «Usuarios de prueba» rellena el usuario. */
export async function chooseTestUser(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Usuarios de prueba' }).click();
  await page.getByRole('menuitem', { name: `Usar a ${name}` }).click();
}

export { expect };
