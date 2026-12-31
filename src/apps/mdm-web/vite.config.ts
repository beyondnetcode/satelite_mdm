import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { CSP_META, SECURITY_HEADERS } from './security-headers.ts';
// eslint-disable-next-line @nx/enforce-module-boundaries -- la configuración de Vite se carga en Node antes de que existan los alias del espacio de trabajo.
import { THEME_COLOR } from '../../libs/ui-tokens/src/theme-color.generated.ts';

const raizWorkspace = resolve(import.meta.dirname, '../..');

/**
 * Las etiquetas `theme-color` (barra del navegador móvil) las emite el generador de tokens, no se
 * escriben a mano en `index.html` (anexo A1 §9.3, ADR-0110 P-UX-04: origen único). Van al inicio del
 * <head>, antes del script de arranque del tema, que las lee.
 */
function themeColor(): Plugin {
  return {
    name: 'mdm-theme-color',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { name: 'theme-color', content: THEME_COLOR.light, media: '(prefers-color-scheme: light)' }, injectTo: 'head-prepend' },
      { tag: 'meta', attrs: { name: 'theme-color', content: THEME_COLOR.dark, media: '(prefers-color-scheme: dark)' }, injectTo: 'head-prepend' },
    ],
  };
}

/**
 * La CSP viaja dentro del build (`<meta http-equiv>` al inicio del <head>): rige en cualquier alojamiento del
 * estático, emita o no la cabecera (MDM-SEC-08, G-674). Solo en `build`: el servidor de desarrollo inyecta scripts
 * en línea para la recarga en caliente. `scripts/build-seguro.mjs` comprueba el resultado en `dist/`.
 */
function contentSecurityPolicy(): Plugin {
  return {
    name: 'mdm-csp-meta',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP_META }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig({
  root: import.meta.dirname,
  // Bajo `/mdm/` cuando MDM se sirve en el origen de la suite, detrás del borde (PI-SSM-SSO-001 PT 1.9a); `/` por omisión.
  base: process.env.MDM_WEB_BASE ?? '/',
  plugins: [react(), tailwindcss(), themeColor(), contentSecurityPolicy()],
  resolve: {
    alias: {
      // Las entradas estrechas (`/testing`, `/locale`) van antes que su librería: el alias se resuelve por prefijo.
      '@mdm/app/testing': resolve(raizWorkspace, 'libs/mdm-app/src/testing/index.ts'),
      '@mdm/app': resolve(raizWorkspace, 'libs/mdm-app/src/index.ts'),
      '@mdm/contracts': resolve(raizWorkspace, 'libs/mdm-contracts/src/index.ts'),
      '@mdm/mock': resolve(raizWorkspace, 'libs/mdm-mock/src/index.ts'),
      '@sil/ui-tokens': resolve(raizWorkspace, 'libs/ui-tokens/src/index.ts'),
      '@suite/ui/locale': resolve(raizWorkspace, 'libs/ui-suite/src/i18n.tsx'),
      '@suite/ui/testing': resolve(raizWorkspace, 'libs/ui-suite/src/testing/index.ts'),
      '@suite/ui': resolve(raizWorkspace, 'libs/ui-suite/src/index.ts'),
      '@suite/http': resolve(raizWorkspace, 'libs/suite-http/src/index.ts'),
      '@suite/zip': resolve(raizWorkspace, 'libs/suite-zip/src/index.ts'),
      '@suite/studio': resolve(raizWorkspace, 'libs/suite-studio/src/index.ts'),
      '@suite/locale': resolve(raizWorkspace, 'libs/suite-locale/src/index.ts'),
      '@suite/contracts': resolve(raizWorkspace, 'libs/suite-contracts/src/index.ts'),
      '@suite/header': resolve(raizWorkspace, 'libs/suite-header/src/index.ts'),
    },
  },
  server: { host: '127.0.0.1', port: 4200, strictPort: true, fs: { allow: [raizWorkspace] } },
  // El preview sirve el build con las cabeceras de ADR-0165 §2.2: es donde se comprueba la CSP real (G-150).
  preview: { host: '127.0.0.1', port: 4300, strictPort: true, headers: { ...SECURITY_HEADERS } },
  // Sin mapas de fuente en producción: no se publica el código original (ADR-0165 P-SEC-05).
  build: { outDir: 'dist', emptyOutDir: true, sourcemap: false, target: 'es2023' },
});
