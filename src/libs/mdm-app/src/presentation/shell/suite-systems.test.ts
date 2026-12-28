import { describe, expect, it } from 'vitest';
import { switchableSystems } from './suite-systems.ts';

describe('switchableSystems (D-037 de satelite_ssm)', () => {
  it('toma los sistemas disponibles con su entrada y la pista del tenant, como el lanzador', () => {
    const systems = switchableSystems(
      [
        { code: 'MDM', name: 'Datos maestros', entryUrl: 'http://suite.localhost:4210/mdm/socios-de-negocio', availability: 'AVAILABLE' },
        { code: 'UMS', name: 'Gestión de usuarios y accesos', entryUrl: 'http://ums.localhost:5173/', availability: 'AVAILABLE' },
        { code: 'SIL', name: 'Logística', entryUrl: 'http://sil.localhost/', availability: 'MAINTENANCE' },
      ],
      'DOUKAST',
    );
    expect(systems).toEqual([
      { code: 'MDM', name: 'Datos maestros', href: 'http://suite.localhost:4210/mdm/socios-de-negocio?tenant_hint=DOUKAST' },
      { code: 'UMS', name: 'Gestión de usuarios y accesos', href: 'http://ums.localhost:5173/?tenant_hint=DOUKAST' },
    ]);
  });

  it('una respuesta que no entiende deja el menú solo con el inicio', () => {
    expect(switchableSystems({ error: 'gw-no-session' }, 'DOUKAST')).toEqual([]);
    expect(switchableSystems([{ code: 7 }], 'DOUKAST')).toEqual([]);
  });
});
