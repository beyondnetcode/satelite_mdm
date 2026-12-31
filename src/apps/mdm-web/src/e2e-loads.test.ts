// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKSPACE = resolve(import.meta.dirname, '../../..');

/**
 * Playwright carga las E2E con la resolución de módulos de Node, que rechaza `@material/material-color-utilities`. Basta que lo que
 * usa `e2e/fixtures.ts` importe el índice de `@suite/ui` o de `@sil/ui-tokens` para que no se cargue ninguna prueba (G-723), y ni el
 * typecheck ni Vitest lo notan. Aquí solo se listan: no hace falta navegador ni servidor.
 */
describe('E2E de navegador', () => {
  it('Playwright carga todas las pruebas', () => {
    // Sin las opciones de Node de quien ejecuta: un cargador propio taparía el fallo.
    const env = { ...process.env, NODE_OPTIONS: '' };
    const listed = spawnSync(
      process.execPath,
      ['node_modules/@playwright/test/cli.js', 'test', '--list', '-c', 'apps/mdm-web/playwright.config.ts'],
      { cwd: WORKSPACE, env, encoding: 'utf8' },
    );

    expect(listed.stdout + listed.stderr).toMatch(/Total: [1-9]\d* tests/);
    expect(listed.status).toBe(0);
  });
});
