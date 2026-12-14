import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUITE_CONTRACT_VERSION } from './federation.ts';
import * as contracts from './index.ts';
import record from './runtime-exports.json';

/*
 * GUARDIÁN DE EXPORTS EN EJECUCIÓN de `@suite/contracts`. Es un compartido `singleton` de la composición (ADR-0246 D2 y D3): el
 * remote usa en ejecución la copia del ANFITRIÓN, y la versión que se negocia es `SUITE_CONTRACT_VERSION` (el remote declara
 * `^<mayor>.<menor>.0`). Si un export de VALOR nuevo entrara sin subir la versión, un remote que lo use se montaría sobre un
 * anfitrión con la misma versión que no lo tiene y fallaría al usarlo, no al montarse. Los tipos no cuentan: se borran al compilar.
 *
 * `runtime-exports.json` registra cada export en ejecución con la primera versión del contrato en que ya existía:
 * - un export nuevo se registra con la MENOR siguiente y se suben, en el mismo cambio, `SUITE_CONTRACT_VERSION`, `package.json`
 *   (y quien la fije: las `peerDependencies` y el rango de los manifiestos) y `version` del registro;
 * - quitar o renombrar uno es una versión MAYOR: los remotes compilados con la anterior lo piden;
 * - `hostOnly`: exports que entraron después de publicarse la 2.1.0 sin subirla y que solo usa código del anfitrión (build,
 *   `suite-shell`, `suite-header`). Ningún remote puede importarlos hasta que la versión suba y dejen de ser `hostOnly`.
 */

interface RuntimeExportsRecord {
  readonly package: string;
  readonly version: string;
  readonly exports: Readonly<Record<string, string>>;
  readonly hostOnly: Readonly<Record<string, string>>;
}

const registry: RuntimeExportsRecord = record;
const WORKSPACE = resolve(import.meta.dirname, '../../..');
const packageJson = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')) as { readonly name: string; readonly version: string };

/** Lo que la versión ACTUAL añadió, cerrado: un export nuevo con esta versión ya publicada no cabe, exige subirla. */
const ADDED_IN_CURRENT_VERSION = [
  'ACCOUNT_PASSWORD_PATH',
  'FORGOT_PASSWORD_PATH',
  'HOST_BUILD_FILE',
  'NOTIFICATIONS_PATH',
  'NOTIFICATIONS_TYPE_PARAM',
  'NOTIFICATIONS_UNREAD_PARAM',
  'NOTIFICATION_TYPE_SLUG',
  'RETURN_TO_PARAM',
  'SIGN_IN_PATH',
  'SIGN_IN_REASON_PARAM',
  'SIMULATION_PARAM',
  'SUITE_GATEWAY_PROTOCOL',
  'hostBuildProblem',
  'notificationTypeOfSlug',
  'signInPath',
];

/** Código que corre en un REMOTE (se monta sobre la copia del contrato del anfitrión). */
const REMOTE_SOURCES = ['libs/mdm-app/src', 'apps/mdm-web/src'];

function semver(version: string): readonly [number, number, number] {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (parts === null) throw new Error(`«${version}» no es una versión x.y.z`);
  return [Number(parts[1]), Number(parts[2]), Number(parts[3])];
}

const compare = (a: string, b: string): number => {
  const [x, y] = [semver(a), semver(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

/** Nombres de VALOR que importa de `@suite/contracts` un archivo (`import { a, type B }`; los `import type` no cuentan). */
function valueImports(source: string): string[] {
  return [...source.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+['"]@suite\/contracts['"]/g)].flatMap((match) =>
    match[1] !== undefined
      ? []
      : (match[2] ?? '')
          .split(',')
          .map((name) => name.trim())
          .filter((name) => name !== '' && !name.startsWith('type '))
          .map((name) => name.split(/\s+as\s+/)[0]?.trim() ?? ''),
  );
}

function remoteImports(): ReadonlyMap<string, string[]> {
  const found = new Map<string, string[]>();
  for (const root of REMOTE_SOURCES) {
    for (const entry of readdirSync(resolve(WORKSPACE, root), { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(entry) || /\.test\.tsx?$|[\\/]testing[\\/]|node_modules|[\\/]dist/.test(entry)) continue;
      const file = `${root}/${entry.replaceAll('\\', '/')}`;
      for (const name of valueImports(readFileSync(resolve(WORKSPACE, file), 'utf8'))) found.set(name, [...(found.get(name) ?? []), file]);
    }
  }
  return found;
}

describe('exports en ejecución de @suite/contracts (guardián del compartido)', () => {
  it('el registro es de este paquete y de la versión del contrato que se negocia', () => {
    expect(registry.package).toBe(packageJson.name);
    expect(registry.version, 'al subir el contrato, sube también `version` en runtime-exports.json').toBe(SUITE_CONTRACT_VERSION);
    expect(packageJson.version, 'package.json de @suite/contracts sigue a SUITE_CONTRACT_VERSION').toBe(SUITE_CONTRACT_VERSION);
  });

  it('los exports en ejecución son exactamente los registrados: uno nuevo es una menor, uno retirado una mayor', () => {
    expect(
      Object.keys(contracts).toSorted(),
      'Registra el export nuevo en runtime-exports.json con la menor siguiente y sube SUITE_CONTRACT_VERSION; retirar uno exige una mayor',
    ).toEqual(Object.keys(registry.exports).toSorted());
  });

  it('ningún export es de una versión posterior a la del contrato', () => {
    expect(Object.entries(registry.exports).filter(([, since]) => compare(since, registry.version) > 0)).toEqual([]);
  });

  it(`la versión actual (${SUITE_CONTRACT_VERSION}) está cerrada: un export de valor nuevo exige subirla`, () => {
    const current = Object.entries(registry.exports)
      .filter(([, since]) => since === registry.version)
      .map(([name]) => name)
      .toSorted();
    expect(current, `${SUITE_CONTRACT_VERSION} ya está publicada: un export nuevo va con la menor siguiente`).toEqual(ADDED_IN_CURRENT_VERSION.toSorted());
  });

  it('los `hostOnly` existen, son de la versión actual y ningún remote los importa en ejecución', () => {
    for (const name of Object.keys(registry.hostOnly)) expect(registry.exports[name], name).toBe(registry.version);
    const imported = remoteImports();
    const offending = Object.keys(registry.hostOnly).flatMap((name) => (imported.get(name) ?? []).map((file) => `${name} en ${file}`));
    expect(offending, 'un remote no puede usar un export que un anfitrión con esta misma versión puede no tener').toEqual([]);
    // El análisis lee de verdad los remotes: SIL importa `SUITE_CONTRACT_VERSION`.
    expect(imported.has('SUITE_CONTRACT_VERSION')).toBe(true);
  });
});
