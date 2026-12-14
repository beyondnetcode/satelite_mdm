import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  HOST_BUILD_FILE,
  ManifestError,
  RemoteContractError,
  SUITE_CONTRACT_MIN_MAJOR,
  SUITE_CONTRACT_VERSION,
  hostBuildProblem,
  isContractCompatible,
  missingSharedExports,
  parseRemoteManifest,
  parseSharedUsage,
  satisfiesRange,
  validateFederatedModule,
  type ManifestSystem,
} from './federation.ts';

const SIL: ManifestSystem = {
  id: 'SIL',
  name: 'SIL',
  remoteName: 'sil',
  entry: '/remotes/sil/1.0.0/remoteEntry.js',
  remoteVersion: '1.0.0',
  contractRange: '^2.0.0',
  integrity: 'sha384-AbC+/1=',
  routeRoots: ['service-requests', 'scheduled-services'],
  bffBase: '/api/sil',
  roleLabels: { JEFATURA: 'Jefatura' },
};

const manifest = (systems: unknown[] = [SIL], extra: Record<string, unknown> = {}) => ({ schemaVersion: 1, environment: 'local', loadTimeoutMs: 8000, systems, ...extra });

describe('manifiesto de remotes (ADR-0246 D9)', () => {
  it('acepta un manifiesto válido y conserva sus datos', () => {
    expect(parseRemoteManifest(manifest()).systems).toEqual([SIL]);
  });

  it('falla cerrado ante lo que no conoce', () => {
    expect(() => parseRemoteManifest(null)).toThrow(ManifestError);
    expect(() => parseRemoteManifest(manifest([], { schemaVersion: 2 }))).toThrow(ManifestError);
    expect(() => parseRemoteManifest(manifest([], { loadTimeoutMs: 0 }))).toThrow(ManifestError);
    expect(() => parseRemoteManifest(manifest([{ ...SIL, id: 'XYZ' }]))).toThrow(ManifestError);
    expect(() => parseRemoteManifest(manifest([{ ...SIL, integrity: 'md5-abc' }]))).toThrow(ManifestError);
    expect(() => parseRemoteManifest(manifest([{ ...SIL, routeRoots: ['../acceso'] }]))).toThrow(ManifestError);
    expect(() => parseRemoteManifest(manifest([SIL, { ...SIL, id: 'DT' }]))).toThrow(ManifestError);
  });

  it('exige un `bffBase` de ruta del mismo origen (D4)', () => {
    for (const bffBase of [undefined, '', 'api/sil', '//evil.example/api', 'https://evil.example/api', '/api/../sil', '/api/sil/', '/API/sil', '/api/sil?x=1']) {
      expect(() => parseRemoteManifest(manifest([{ ...SIL, bffBase }])), String(bffBase)).toThrow(ManifestError);
    }
    expect(parseRemoteManifest(manifest([{ ...SIL, bffBase: '/api/mdm' }])).systems[0]?.bffBase).toBe('/api/mdm');
  });

  it('el punto de entrada es del mismo origen salvo un origen declarado (D5.1, D9 seguridad 1)', () => {
    expect(() => parseRemoteManifest(manifest([{ ...SIL, entry: '//cdn.example.com/remoteEntry.js' }]))).toThrow(ManifestError);
    expect(() => parseRemoteManifest(manifest([{ ...SIL, entry: '/remotes/../x/remoteEntry.js' }]))).toThrow(ManifestError);
    const remote = { ...SIL, entry: 'http://127.0.0.1:4201/remoteEntry.js' };
    expect(() => parseRemoteManifest(manifest([remote]))).toThrow(ManifestError);
    expect(parseRemoteManifest(manifest([remote]), { allowedOrigins: ['http://127.0.0.1:4201'] }).systems[0]?.entry).toBe(remote.entry);
  });
});

describe('versiones del contrato (D2, D8)', () => {
  it('la constante coincide con el package.json del contrato', () => {
    const packageJson = JSON.parse(readFileSync(resolve(import.meta.dirname, '../package.json'), 'utf8')) as { version: string };
    expect(SUITE_CONTRACT_VERSION).toBe(packageJson.version);
  });

  it('rango caret y versión exacta', () => {
    expect(satisfiesRange('1.2.0', '^1.0.0')).toBe(true);
    expect(satisfiesRange('1.0.0', '^1.2.0')).toBe(false);
    expect(satisfiesRange('2.0.0', '^1.0.0')).toBe(false);
    expect(satisfiesRange('1.0.0', '1.0.0')).toBe(true);
    expect(satisfiesRange('1.0.0', '>=1')).toBe(false);
  });

  it('N, N-1 y N+1 frente a un anfitrión 3.1.0 (D8.2): N+1 se rechaza', () => {
    expect(isContractCompatible('3.1.0', '3.1.0')).toBe(true);
    expect(isContractCompatible('3.1.0', '2.0.0')).toBe(true);
    expect(isContractCompatible('3.1.0', '4.0.0')).toBe(false);
  });

  it('ventana N/N-1 y nunca una menor posterior a la del anfitrión', () => {
    expect(isContractCompatible('3.1.0', '3.0.0')).toBe(true);
    expect(isContractCompatible('3.1.0', '2.9.0')).toBe(true);
    expect(isContractCompatible('3.1.0', '3.2.0')).toBe(false);
    expect(isContractCompatible('3.1.0', '1.9.0')).toBe(false);
    expect(isContractCompatible('2.0.0', '3.0.0')).toBe(false);
  });

  it('la 1.x no se monta nunca: la 2.0.0 cambió el significado de site (D-952), ventana N-1 cerrada', () => {
    expect(SUITE_CONTRACT_MIN_MAJOR).toBe(2);
    expect(isContractCompatible('2.0.0', '1.0.0')).toBe(false);
    expect(isContractCompatible('2.1.0', '1.9.0')).toBe(false);
    expect(isContractCompatible(SUITE_CONTRACT_VERSION, '2.0.0')).toBe(true);
  });

  it('la 2.1.0 (navegación agrupada) no se monta sobre un anfitrión 2.0.0; un remote 2.0.0 sí sobre uno 2.1.0', () => {
    expect(SUITE_CONTRACT_VERSION).toBe('2.1.0');
    expect(isContractCompatible('2.0.0', '2.1.0')).toBe(false);
    expect(satisfiesRange('2.0.0', `^${SUITE_CONTRACT_VERSION}`)).toBe(false);
    expect(isContractCompatible(SUITE_CONTRACT_VERSION, '2.0.0')).toBe(true);
  });
});

describe('frontera del remote (D2 regla 2)', () => {
  const Entry = () => null;
  const module = { code: 'SIL', routeRoots: ['service-requests', 'scheduled-services'], roleLabel: (role: string) => (role === 'JEFATURA' ? 'Jefatura' : null), Entry, contractVersion: '2.0.0', bffBase: '/api/sil' };

  it('acepta el módulo por defecto y no confía en lo que devuelve `roleLabel`', () => {
    const validated = validateFederatedModule({ default: { ...module, roleLabel: () => 42 } }, SIL, '2.0.0');
    expect(validated.Entry).toBe(Entry);
    expect(validated.bffBase).toBe('/api/sil');
    expect(validated.contractVersion).toBe('2.0.0');
    expect(validated.roleLabel('JEFATURA')).toBeNull();
  });

  it('rechaza otro sistema, otras raíces, un contrato incompatible o un módulo incompleto', () => {
    expect(() => validateFederatedModule({ ...module, code: 'DT' }, SIL, '2.0.0')).toThrow(RemoteContractError);
    expect(() => validateFederatedModule({ ...module, routeRoots: ['service-requests'] }, SIL, '2.0.0')).toThrow(RemoteContractError);
    expect(() => validateFederatedModule({ ...module, contractVersion: '3.0.0' }, SIL, '2.0.0')).toThrow(RemoteContractError);
    expect(() => validateFederatedModule({ ...module, contractVersion: '1.0.0' }, SIL, '2.0.0')).toThrow(RemoteContractError);
    expect(() => validateFederatedModule({ ...module, bffBase: '/api/otro' }, SIL, '2.0.0')).toThrow(RemoteContractError);
    expect(() => validateFederatedModule({ ...module, bffBase: undefined }, SIL, '2.0.0')).toThrow(RemoteContractError);
    expect(() => validateFederatedModule({ ...module, contractVersion: undefined }, SIL, '2.0.0')).toThrow(RemoteContractError);
    expect(() => validateFederatedModule({ ...module, Entry: 'no' }, SIL, '2.0.0')).toThrow(RemoteContractError);
    expect(() => validateFederatedModule(undefined, SIL, '2.0.0')).toThrow(RemoteContractError);
  });
});

describe('exports compartidos podados (D10.5 R1)', () => {
  const provided = { 'react-router': ['Link', 'Route', 'Routes'], '@tanstack/react-query': '*' } as const;

  it('el manifiesto conserva los exports declarados y rechaza los que no son nombres de export', () => {
    const declared = { ...SIL, sharedExports: { 'react-router': ['Link'], '@tanstack/react-query': '*' } };
    expect(parseRemoteManifest(manifest([declared])).systems[0]?.sharedExports).toEqual(declared.sharedExports);
    expect(() => parseRemoteManifest(manifest([{ ...SIL, sharedExports: { 'react-router': ['a b'] } }]))).toThrow(ManifestError);
    expect(() => parseRemoteManifest(manifest([{ ...SIL, sharedExports: { '../x': ['Link'] } }]))).toThrow(ManifestError);
    expect(() => parseSharedUsage(['Link'])).toThrow(ManifestError);
  });

  it('nada falta si el remote pide un subconjunto, si el paquete se publica entero o si el anfitrión no poda', () => {
    expect(missingSharedExports({ 'react-router': ['Link', 'Routes'] }, provided)).toEqual([]);
    expect(missingSharedExports({ '@tanstack/react-query': ['useQuery'] }, provided)).toEqual([]);
    expect(missingSharedExports({ 'react-router': '*' }, undefined)).toEqual([]);
  });

  it('enumera lo que falta: un export fuera de la unión o el paquete entero', () => {
    expect(missingSharedExports({ 'react-router': ['Link', 'useHref'] }, provided)).toEqual(['react-router#useHref']);
    expect(missingSharedExports({ 'react-router': '*' }, provided)).toEqual(['react-router#*']);
  });
});

describe('hostBuildProblem: solo un anfitrión de despliegue compone un entorno', () => {
  it('el de despliegue compone', () => {
    expect(hostBuildProblem({ mode: 'deploy' })).toBeNull();
  });

  it('sin el archivo, con otro modo o sin modo legible, se rechaza con el motivo', () => {
    expect(hostBuildProblem(undefined)).toContain(HOST_BUILD_FILE);
    expect(hostBuildProblem({ mode: 'artifact' })).toContain(HOST_BUILD_FILE);
    expect(hostBuildProblem({})).toContain(HOST_BUILD_FILE);
    expect(hostBuildProblem(null)).toContain(HOST_BUILD_FILE);
  });
});
