import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

/**
 * Nx corre la prueba de cada proyecto en su propio proceso de Vitest y en paralelo, todos con esta
 * configuración. Con una caché común, dos procesos escribían a la vez en `node_modules/.vitest-cache` y
 * fallaban de forma intermitente con `ENOTEMPTY` (G-272). Cada proyecto guarda su caché aparte: Nx expone
 * el proyecto de la tarea en `NX_TASK_TARGET_PROJECT`; fuera de Nx se usa `workspace`.
 */
const proyecto = process.env.NX_TASK_TARGET_PROJECT ?? 'workspace';

/** Los instantes se pintan en la zona del navegador (D-061 de `satelite_ssm`): las pruebas fijan una para no depender de la del equipo o del CI. */
process.env.TZ = 'America/Lima';

export default defineConfig({
  plugins: [react()],
  cacheDir: resolve(import.meta.dirname, 'node_modules/.vite/vitest', proyecto),
  resolve: {
    alias: {
      // Las entradas estrechas (`/testing`, `/locale`) van antes que su librería: el alias se resuelve por prefijo.
      '@mdm/app/testing': resolve(import.meta.dirname, 'libs/mdm-app/src/testing/index.ts'),
      '@mdm/app': resolve(import.meta.dirname, 'libs/mdm-app/src/index.ts'),
      '@mdm/contracts': resolve(import.meta.dirname, 'libs/mdm-contracts/src/index.ts'),
      '@mdm/mock': resolve(import.meta.dirname, 'libs/mdm-mock/src/index.ts'),
      '@sil/ui-tokens': resolve(import.meta.dirname, 'libs/ui-tokens/src/index.ts'),
      '@suite/ui/locale': resolve(import.meta.dirname, 'libs/ui-suite/src/i18n.tsx'),
      '@suite/ui/testing': resolve(import.meta.dirname, 'libs/ui-suite/src/testing/index.ts'),
      '@suite/ui': resolve(import.meta.dirname, 'libs/ui-suite/src/index.ts'),
      '@suite/http': resolve(import.meta.dirname, 'libs/suite-http/src/index.ts'),
      '@suite/zip': resolve(import.meta.dirname, 'libs/suite-zip/src/index.ts'),
      '@suite/studio': resolve(import.meta.dirname, 'libs/suite-studio/src/index.ts'),
      '@suite/locale': resolve(import.meta.dirname, 'libs/suite-locale/src/index.ts'),
      '@suite/contracts': resolve(import.meta.dirname, 'libs/suite-contracts/src/index.ts'),
      '@suite/header': resolve(import.meta.dirname, 'libs/suite-header/src/index.ts'),
    },
  },
  test: {
    environment: 'jsdom',
    fsModuleCachePath: resolve(import.meta.dirname, 'node_modules/.vitest-cache', proyecto),
    setupFiles: [resolve(import.meta.dirname, 'vitest.setup.ts')],
    include: ['apps/**/src/**/*.test.{ts,tsx}', 'libs/**/src/**/*.test.{ts,tsx}'],
    exclude: ['**/node_modules/**'],
    css: false,
    restoreMocks: true,
    // `@material/material-color-utilities` publica ESM sin extensiones que Node no resuelve: lo transforma Vite (D-054).
    server: { deps: { inline: ['@material/material-color-utilities'] } },
    // Las pruebas de pantalla completa con user-event tardan más de 5 s cuando la puerta corre lint, build y
    // pruebas en paralelo: con el tope por defecto fallaban por tiempo, no por comportamiento.
    testTimeout: 20_000,
  },
});
