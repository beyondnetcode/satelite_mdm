import { MDM_SESSION_KEY, createMdmSession, findTenant } from '../src/session/mdm-session.ts';
import { findTestUser } from '../src/session/mdm-test-users.ts';
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';

/** Sesión sembrada: el usuario de prueba de MDM autónomo (D-051), por su identificador. */
export interface TestSessionOptions {
  readonly user: string;
  /** Código del tenant; por omisión, el primero del prototipo (ORG). */
  readonly tenant?: string;
}

/**
 * AYUDANTE DE PRUEBAS E2E: siembra la sesión de MDM en `sessionStorage` antes de que la página cargue, como si ya
 * se hubiera iniciado sesión, sin pasar por el acceso. La sesión no lleva credenciales. Se siembra una sola vez
 * por pestaña: si la prueba cierra la sesión, una recarga no la resucita.
 */
export async function seedSession(page: Page, options: TestSessionOptions): Promise<void> {
  const user = findTestUser(options.user);
  if (user === undefined) throw new Error(`Usuario de prueba desconocido: ${options.user}`);
  const tenant = options.tenant === undefined ? undefined : findTenant(options.tenant);
  const session = JSON.stringify(createMdmSession(user, tenant));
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

/** Los criterios de WCAG 2.2 AA que miden las pruebas con axe (ADR-0110 §2.8). */
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Espera a que terminen las animaciones finitas del documento. axe mide el contraste con los colores de ESE instante: durante la
 * entrada de un diálogo, un menú o una hoja (`enter-animation`: 300 ms de opacidad y desplazamiento, más el fundido del scrim en
 * `::backdrop`) o la salida del cajón de navegación (200 ms, con el `<dialog>` ya sin `[open]`), el texto a media opacidad no llega
 * a 4,5:1 y la prueba fallaba de forma intermitente (G-1491). Esperar solo las del `dialog[open]` no bastaba: dejaba fuera el
 * scrim, las salidas y lo que no es un diálogo. Se repite por si al terminar una arranca otra (la capa de estado del botón
 * pulsado). Las infinitas —la barra de progreso indeterminada, el esqueleto— no terminan nunca y se dejan, como las ve el usuario.
 */
export async function settleAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const running = (): Animation[] =>
      document.getAnimations().filter((animation) => animation.playState !== 'finished' && animation.effect?.getComputedTiming().endTime !== Infinity);
    for (let pending = running(); pending.length > 0; pending = running()) {
      // Una transición sustituida o cancelada rechaza `finished`: para seguir basta con que haya dejado de correr.
      await Promise.all(pending.map((animation) => animation.finished.catch(() => undefined)));
    }
  });
}

/**
 * Las infracciones de WCAG 2.2 AA de la página quieta, como «regla: selector | selector». Antes espera a que terminen las
 * animaciones (`settleAnimations`): una transición a medias no es el estado en que se lee la pantalla.
 */
export async function axeViolations(page: Page): Promise<string[]> {
  await settleAnimations(page);
  const result = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  return result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`);
}

export { expect };
