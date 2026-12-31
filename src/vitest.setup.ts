import '@testing-library/jest-dom/vitest';
import { cleanup, configure, getConfig } from '@testing-library/react';
import { afterEach } from 'vitest';

// Bajo la puerta en paralelo (lint, build y pruebas a la vez) un `findBy` de 1 s no alcanza a ver el
// resultado de una acción del formulario: se espera hasta 5 s. Un archivo que necesite más lo declara él mismo.
configure({ asyncUtilTimeout: 5000 });

// G-1217: tras cada interacción de user-event (y en cada `waitFor`/`findBy`), Testing Library espera solo un
// `setTimeout(0)`, pero React programa su trabajo con `setImmediate`. Node no garantiza el orden entre los dos fuera
// de la fase de E/S: depende de la carga del proceso. Con la máquina libre React pintaba antes y la aserción
// síncrona que sigue al clic veía la pantalla nueva; con carga ganaba el temporizador y la prueba caía en 1-2 s sin
// agotar ningún tope. Se deja correr la cola de `setImmediate` antes de devolver el control: el orden ya no
// depende de la carga. `configure` reemplaza el objeto de configuración, así que el de ahora conserva la espera
// original de Testing Library.
const testingLibraryConfig = getConfig();
const reactTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
configure({
  asyncWrapper: (callback) =>
    testingLibraryConfig.asyncWrapper(async () => {
      const result: unknown = await callback();
      await reactTurn();
      return result;
    }),
});

// jsdom construye `CSSStyleSheet` pero no implementa `document.adoptedStyleSheets`, por donde se aplica el tema del
// tenant (CSSOM, compatible con la CSP: G-674). Se suple con una lista en memoria con la misma forma.
// Una prueba con `@vitest-environment node` no tiene documento.
if (typeof Document !== 'undefined' && !('adoptedStyleSheets' in Document.prototype)) {
  const adopted = new WeakMap<Document, CSSStyleSheet[]>();
  Object.defineProperty(Document.prototype, 'adoptedStyleSheets', {
    configurable: true,
    get(this: Document): CSSStyleSheet[] {
      return adopted.get(this) ?? [];
    },
    set(this: Document, sheets: CSSStyleSheet[]) {
      adopted.set(this, [...sheets]);
    },
  });
}

// La región del navegador de las pruebas (jsdom dice `en-US`): decide cómo se escriben las fechas (D-061 de `satelite_ssm`).
if (typeof navigator !== 'undefined') Object.defineProperty(navigator, 'languages', { configurable: true, get: () => ['es-PE'] });

afterEach(() => {
  cleanup();
});
