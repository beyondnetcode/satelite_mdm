import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as publicApi from './index.ts';
import record from './public-api.json';

/*
 * GUARDIÁN DE EXPORTS de `@suite/ui`. Es un compartido `singleton` de la composición (ADR-0246 D3): el anfitrión publica su
 * versión y un remote exige `^<mayor>.<menor>.0` con `strictVersion` (`tools/federation/shared-dependencies.ts`). Si un export
 * nuevo entrara sin subir la menor, un remote que lo use se montaría sobre un anfitrión que no lo tiene y fallaría al usarlo,
 * no al montarse. Por eso la API pública (lo que existe en ejecución; los tipos no viajan) está registrada en
 * `public-api.json` con la versión que trajo cada nombre:
 *
 * - un export nuevo se registra con la versión MENOR siguiente y se sube `package.json` (y las `peerDependencies` de quien lo
 *   use) en el mismo cambio;
 * - quitar o renombrar uno es una versión MAYOR: los remotes compilados con la anterior lo piden.
 */

interface PublicApiRecord {
  readonly package: string;
  readonly version: string;
  readonly exports: Readonly<Record<string, string>>;
}

const api: PublicApiRecord = record;
const packageJson = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')) as { readonly name: string; readonly version: string };

function semver(version: string): readonly [number, number, number] {
  const parts = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (parts === null) throw new Error(`«${version}» no es una versión x.y.z`);
  return [Number(parts[1]), Number(parts[2]), Number(parts[3])];
}

const compare = (a: string, b: string): number => {
  const [x, y] = [semver(a), semver(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

describe('API pública de @suite/ui (guardián de exports del compartido)', () => {
  it('el registro es de este paquete y de su versión', () => {
    expect(api.package).toBe(packageJson.name);
    expect(api.version, 'al subir @suite/ui, sube también `version` en public-api.json').toBe(packageJson.version);
  });

  it('los exports en ejecución son exactamente los registrados: uno nuevo es una menor, uno retirado una mayor', () => {
    const actual = Object.keys(publicApi).toSorted();
    const registered = Object.keys(api.exports).toSorted();
    expect(
      actual,
      'Registra el export nuevo en public-api.json con la menor siguiente y sube package.json; retirar uno exige una mayor (ADR-0246 D3)',
    ).toEqual(registered);
  });

  it('ningún export es de una versión posterior a la del paquete, y los de la versión actual la justifican', () => {
    const later = Object.entries(api.exports).filter(([, since]) => compare(since, api.version) > 0);
    expect(later, 'un export registrado con una versión que el paquete aún no tiene: sube package.json').toEqual([]);
    const [major] = semver(api.version);
    expect(Object.values(api.exports).every((since) => semver(since)[0] <= major)).toBe(true);
  });

  it('la 1.2.0 añade LIMA, usePointerOutside y la barra de las tablas de bandeja, con nombre (sin `export *`)', () => {
    const added = Object.entries(api.exports)
      .filter(([, since]) => since === '1.2.0')
      .map(([name]) => name)
      .toSorted();
    expect(added).toEqual(['LIMA', 'ResultLine', 'TableOptionsMenu', 'TableToolbar', 'usePointerOutside']);
  });
});
