import '@testing-library/jest-dom/vitest';
import { cleanup, configure, getConfig } from '@testing-library/react';
import { createRequire } from 'node:module';
import { afterEach } from 'vitest';

// Los datos de ejemplo del simulador tienen fechas fijas: unas vigentes, otras ya vencidas y otras por empezar. Con el reloj real,
// las que empezaban en 2027 dejaron de ser futuras al cambiar el año y las pruebas que las leen fallaron sin que nada cambiara.
// Aquí el reloj arranca siempre en esta fecha y avanza con normalidad. Una prueba que fije su hora con `vi.setSystemTime` la conserva.
const TEST_CLOCK_START = Date.parse('2026-12-31T12:00:00-05:00');
const realNow = Date.now.bind(Date);
const clockOffset = TEST_CLOCK_START - realNow();
const testNow = (): number => realNow() + clockOffset;
Date.now = testNow;
globalThis.Date = new Proxy(Date, {
  construct: (target, args: unknown[], newTarget) => Reflect.construct(target, args.length === 0 ? [testNow()] : args, newTarget) as Date,
  apply: (target) => new target(testNow()).toString(),
});

// Bajo la puerta en paralelo (lint, build y pruebas a la vez) un `findBy` de 1 s no alcanza a ver el
// resultado de una acción del formulario: se espera hasta 5 s. Un archivo que necesite más lo declara él mismo.
configure({ asyncUtilTimeout: 5000 });

// G-1217, G-722: tras cada interacción de user-event (y en cada `waitFor`/`findBy`), Testing Library espera solo un
// `setTimeout(0)`, pero React pinta en tramos de unos 5 ms y cede el turno entre uno y otro. Con la máquina libre todo cabía
// en un tramo; con carga necesita varios, y la aserción síncrona que sigue al clic veía la pantalla a medio pintar. Se deja una
// tarea de prioridad ociosa en el planificador de React: corre cuando ya no queda ninguna otra, tarde lo que tarde cada tramo.
// Dos veces, porque al terminar una acción React programa su último pintado en una microtarea.
// Es la copia de `scheduler` que usa `react-dom`; otra tendría su propia cola. `configure` reemplaza el objeto de
// configuración, así que el de ahora conserva la espera original de Testing Library.
interface ReactScheduler {
  readonly unstable_IdlePriority: number;
  readonly unstable_scheduleCallback: (priority: number, callback: () => void) => unknown;
}
const reactDom = createRequire(import.meta.url).resolve('react-dom');
// Aserción justificada: `scheduler` no publica tipos y solo se usan estas dos piezas.
const scheduler = createRequire(reactDom)('scheduler') as ReactScheduler;
const reactIdle = (): Promise<void> => new Promise((resolve) => void scheduler.unstable_scheduleCallback(scheduler.unstable_IdlePriority, () => resolve()));
const testingLibraryConfig = getConfig();
const reactTurn = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
configure({
  asyncWrapper: (callback) =>
    testingLibraryConfig.asyncWrapper(async () => {
      const result: unknown = await callback();
      for (let turn = 0; turn < 2; turn += 1) {
        await reactTurn();
        await reactIdle();
      }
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
