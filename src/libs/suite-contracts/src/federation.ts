import type { ComponentType } from 'react';
import { isBffBase, type SystemEntryProps, type SystemModule } from './system-module.ts';
import { isSystemCode, type SystemCode } from './systems.ts';

/**
 * Composición en tiempo de ejecución (ADR-0246, `Borrador`; spike de D10): el manifiesto de remotes por entorno
 * (D9 «Descubrimiento») y la compatibilidad del contrato de la suite (D2, D8). Todo lo que llega por red se valida
 * aquí antes de tiparse (ADR-0109 P-FE-06): el manifiesto y el módulo que exporta cada remote.
 */

/**
 * Versión del contrato de la suite que implementa ESTE paquete. Debe coincidir con su `package.json` (lo vigila
 * una prueba). Ojo: `@suite/contracts` es `singleton` en la federación, así que un remote que leyera esta
 * constante en ejecución obtendría la del ANFITRIÓN; por eso el remote incrusta la suya al compilar.
 */
export const SUITE_CONTRACT_VERSION = '2.1.0';

/*
 * Menores de la 2.x (ADR-0246 D2 regla 1: lo aditivo sube la menor). La 2.1.0 añade a la navegación local
 * (`navigation.ts`) los grupos con `collapsedAs` y `defaultCollapsed` y el icono opcional en `NavGroupItem`: un remote
 * 2.1.0 que los use sobre un anfitrión 2.0.0 pintaría el riel sin iconos ni agrupación, así que la ventana N/N-1
 * (`isContractCompatible`) no lo monta y el rango de su manifiesto (`^2.1.0`) tampoco admite ese anfitrión. También añade, opcional,
 * la base del gateway del manifiesto en el contexto de montaje (`SystemContext.bffBase`, G-1372): un anfitrión 2.0.0 no la entrega
 * y el remote usa la suya compilada; un remote 2.0.0 la ignora.
 */

/**
 * Mayor mínima del contrato que el anfitrión monta. La 2.0.0 (D-952, paso 3 de G-427) cambió el SIGNIFICADO de `site`: un
 * perfil o la sede de trabajo pueden traer `site: null` con `siteRef` (una sede fuera de `SITES`), y `GrantedProfile.site`
 * puede ser `null`. Para un remote compilado con la 1.x eso es «sin sede» o un `null` que no esperaba: es incompatible para el
 * lector (ADR-0246 D2 regla 1: cambio de significado = mayor). Por eso la ventana N-1 de D8.2 queda cerrada para la 1.x y se
 * falla cerrado (D2 regla 2): un remote 1.x no se monta. Ya lo impedían, por otras vías, el rango de contrato del manifiesto
 * (`^1.x` no admite el anfitrión 2.0.0) y el `singleton` estricto de `@suite/contracts`; esta constante lo hace explícito en
 * la validación del módulo. La ventana N-1 vuelve a abrirse con la 3.0.0 (admite la 2.x).
 */
export const SUITE_CONTRACT_MIN_MAJOR = 2;

/** Lo que exporta por defecto el módulo `./Entry` de un remote: un `SystemModule` (con su `contractVersion` y `bffBase`). */
export type FederatedSystemModule = SystemModule;

/** Una entrada del manifiesto: lo que el anfitrión sabe de un sistema SIN cargar su código. */
export interface ManifestSystem {
  readonly id: SystemCode;
  /** Nombre visible en el respaldo («SIL no está disponible en este momento»). */
  readonly name: string;
  /** Nombre del contenedor de Module Federation (`sil`). */
  readonly remoteName: string;
  /** Punto de entrada: ruta del mismo origen (`/remotes/sil/1.0.0/remoteEntry.js`, D5.1) o, solo en desarrollo, una URL de un origen permitido. */
  readonly entry: string;
  readonly remoteVersion: string;
  /** Rango del contrato de la suite que cumple el remote (`^1.0.0`). */
  readonly contractRange: string;
  /** Huella SRI del punto de entrada (`sha384-…`); obligatoria fuera de desarrollo (D9 seguridad 2). */
  readonly integrity?: string;
  readonly routeRoots: readonly string[];
  /** Base del BFF del sistema (D4): el remote debe declarar la misma; si no, el anfitrión no lo monta. */
  readonly bffBase: string;
  /** Etiqueta visible de cada rol del sistema: el anfitrión nombra perfiles sin cargar el remote. */
  readonly roleLabels: Readonly<Record<string, string>>;
  /**
   * Exports de los compartidos podados que usa el remote (D10.5 R1): el anfitrión publica solo la unión de los de
   * todos los remotes y no monta uno que pida algo fuera de ella. `'*'`: el paquete entero.
   */
  readonly sharedExports?: SharedUsage;
}

/** Exports usados (o publicados) por paquete compartido podado; `'*'` = todos. */
export type SharedUsage = Readonly<Record<string, readonly string[] | '*'>>;

/**
 * Exports que `required` pide y `provided` no publica, como `paquete#export`. `provided` ausente: el anfitrión
 * publica los compartidos ENTEROS (sin poda) y no falta nada. Un paquete que el anfitrión no poda se publica
 * entero; uno que el remote no declara es uno que no usa (el análisis declara todo paquete podable que toca).
 */
export function missingSharedExports(required: SharedUsage, provided: SharedUsage | undefined): string[] {
  if (provided === undefined) return [];
  return Object.entries(required).flatMap(([pkg, need]) => {
    const have = provided[pkg];
    // Sin entrada o con `'*'`, el anfitrión publica ese paquete entero.
    if (have === undefined || have === '*') return [];
    if (need === '*') return [`${pkg}#*`];
    return need.filter((name) => !have.includes(name)).map((name) => `${pkg}#${name}`);
  });
}

/**
 * El archivo con el que cada build del anfitrión dice para qué se compiló (`apps/suite-web/vite.config.ts` lo emite): `deploy`, el
 * de los entornos. Lo leen las herramientas de despliegue antes de componer un entorno.
 */
export const HOST_BUILD_FILE = 'host-build.json';

/**
 * Por qué un anfitrión compilado no puede componer un entorno, o `null` si puede. `value` es el contenido de `HOST_BUILD_FILE`
 * (`undefined` sin él). Solo compone un anfitrión que declara `deploy`: sin el archivo, o con otro modo, falla cerrado.
 */
export function hostBuildProblem(value: unknown): string | null {
  if (value === undefined) return `falta ${HOST_BUILD_FILE}: compila el anfitrión con «vite build» antes de componer el entorno`;
  const mode = typeof value === 'object' && value !== null && 'mode' in value ? value.mode : undefined;
  if (mode === 'deploy') return null;
  return `${HOST_BUILD_FILE} no declara un anfitrión de despliegue: vuelve a compilarlo con «vite build»`;
}

export interface RemoteManifest {
  readonly schemaVersion: 1;
  readonly environment: string;
  /** Tiempo límite de carga de cada remote (D6.2). */
  readonly loadTimeoutMs: number;
  readonly systems: readonly ManifestSystem[];
}

export class ManifestError extends Error {
  override readonly name = 'ManifestError';
}

const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;
const REMOTE_NAME = /^[a-z][a-z0-9_]*$/;
const ROUTE_ROOT = /^[a-z0-9][a-z0-9-]*$/;
const ENTRY_PATH = /^\/[A-Za-z0-9._~/-]+\.js$/;
const INTEGRITY = /^sha(256|384|512)-[A-Za-z0-9+/]+={0,2}$/;
const PACKAGE_NAME = /^(@[a-z0-9-]+\/)?[a-z0-9][a-z0-9._-]*$/;
const EXPORT_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

interface Version {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
}

export function parseVersion(text: string): Version | null {
  const match = SEMVER.exec(text);
  if (match === null) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/** `version` cumple `^x.y.z` (o una versión exacta). Solo esas dos formas: el manifiesto no admite más. */
export function satisfiesRange(version: string, range: string): boolean {
  const actual = parseVersion(version);
  const caret = range.startsWith('^');
  const base = parseVersion(caret ? range.slice(1) : range);
  if (actual === null || base === null) return false;
  if (!caret) return actual.major === base.major && actual.minor === base.minor && actual.patch === base.patch;
  if (actual.major !== base.major) return false;
  if (actual.minor !== base.minor) return actual.minor > base.minor;
  return actual.patch >= base.patch;
}

/**
 * Ventana N/N-1 (D8.2): el anfitrión monta un remote compilado con la mayor vigente o la anterior, nunca por debajo de
 * `SUITE_CONTRACT_MIN_MAJOR`. Con la misma mayor, el remote no puede ser de una menor POSTERIOR a la del anfitrión: usaría
 * campos que este no entrega.
 */
export function isContractCompatible(hostVersion: string, remoteVersion: string): boolean {
  const host = parseVersion(hostVersion);
  const remote = parseVersion(remoteVersion);
  if (host === null || remote === null) return false;
  if (remote.major < SUITE_CONTRACT_MIN_MAJOR) return false;
  if (remote.major === host.major) return remote.minor <= host.minor;
  return remote.major === host.major - 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, field: string, pattern?: RegExp): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 300 || (pattern !== undefined && !pattern.test(value))) {
    throw new ManifestError(`Campo inválido en el manifiesto: ${field}`);
  }
  return value;
}

function roleLabels(value: unknown, field: string): Record<string, string> {
  if (!isRecord(value)) throw new ManifestError(`Campo inválido en el manifiesto: ${field}`);
  return Object.fromEntries(Object.entries(value).map(([role, label]) => [text(role, field), text(label, `${field}.${role}`)]));
}

/** Valida un mapa de exports compartidos (del manifiesto o de un archivo de otro build): es una frontera. */
export function parseSharedUsage(value: unknown, field = 'sharedExports'): SharedUsage {
  if (!isRecord(value)) throw new ManifestError(`Campo inválido en el manifiesto: ${field}`);
  const usage: Record<string, readonly string[] | '*'> = {};
  for (const [pkg, names] of Object.entries(value)) {
    if (!PACKAGE_NAME.test(pkg)) throw new ManifestError(`Campo inválido en el manifiesto: ${field}`);
    if (names === '*') usage[pkg] = '*';
    else if (Array.isArray(names) && names.length <= 2000 && names.every((name) => typeof name === 'string' && EXPORT_NAME.test(name))) usage[pkg] = names as string[];
    else throw new ManifestError(`Campo inválido en el manifiesto: ${field}.${pkg}`);
  }
  return usage;
}

export interface ManifestOptions {
  /**
   * Orígenes desde los que se admite un punto de entrada ABSOLUTO. Por defecto ninguno: todo remote se sirve bajo
   * el mismo origen (D5.1). Solo el servidor de desarrollo declara los suyos (lista explícita, D9 seguridad 1).
   */
  readonly allowedOrigins?: readonly string[];
}

function entryOf(value: unknown, field: string, allowedOrigins: readonly string[]): string {
  const entry = text(value, field);
  if (entry.startsWith('/') && !entry.startsWith('//')) {
    if (!ENTRY_PATH.test(entry) || entry.includes('..')) throw new ManifestError(`Campo inválido en el manifiesto: ${field}`);
    return entry;
  }
  let url: URL;
  try {
    url = new URL(entry);
  } catch {
    throw new ManifestError(`Campo inválido en el manifiesto: ${field}`);
  }
  if (!allowedOrigins.includes(url.origin) || !ENTRY_PATH.test(url.pathname)) throw new ManifestError(`Origen no permitido en el manifiesto: ${field}`);
  return url.href;
}

function bffBaseOf(value: unknown, field: string): string {
  if (!isBffBase(value)) throw new ManifestError(`Campo inválido en el manifiesto: ${field}`);
  return value;
}

function parseSystem(value: unknown, index: number, allowedOrigins: readonly string[]): ManifestSystem {
  const at = `systems[${index}]`;
  if (!isRecord(value)) throw new ManifestError(`Campo inválido en el manifiesto: ${at}`);
  if (!isSystemCode(value.id)) throw new ManifestError(`Campo inválido en el manifiesto: ${at}.id`);
  if (!Array.isArray(value.routeRoots) || value.routeRoots.length === 0) throw new ManifestError(`Campo inválido en el manifiesto: ${at}.routeRoots`);
  const entry = entryOf(value.entry, `${at}.entry`, allowedOrigins);
  const contractRange = text(value.contractRange, `${at}.contractRange`);
  if (parseVersion(contractRange.replace(/^\^/, '')) === null) throw new ManifestError(`Campo inválido en el manifiesto: ${at}.contractRange`);
  return {
    id: value.id,
    name: text(value.name, `${at}.name`),
    remoteName: text(value.remoteName, `${at}.remoteName`, REMOTE_NAME),
    entry,
    remoteVersion: text(value.remoteVersion, `${at}.remoteVersion`, SEMVER),
    contractRange,
    ...(value.integrity === undefined ? {} : { integrity: text(value.integrity, `${at}.integrity`, INTEGRITY) }),
    routeRoots: value.routeRoots.map((root, i) => text(root, `${at}.routeRoots[${i}]`, ROUTE_ROOT)),
    bffBase: bffBaseOf(value.bffBase, `${at}.bffBase`),
    roleLabels: roleLabels(value.roleLabels, `${at}.roleLabels`),
    ...(value.sharedExports === undefined ? {} : { sharedExports: parseSharedUsage(value.sharedExports, `${at}.sharedExports`) }),
  };
}

/** Valida el manifiesto recibido por red; ante cualquier duda, lanza `ManifestError` (falla cerrado). */
function loadTimeout(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 100 || value > 60_000) {
    throw new ManifestError('Campo inválido en el manifiesto: loadTimeoutMs');
  }
  return value;
}

export function parseRemoteManifest(value: unknown, options: ManifestOptions = {}): RemoteManifest {
  if (!isRecord(value) || value.schemaVersion !== 1) throw new ManifestError('Manifiesto con un esquema desconocido');
  const timeout = loadTimeout(value.loadTimeoutMs);
  if (!Array.isArray(value.systems)) throw new ManifestError('Campo inválido en el manifiesto: systems');
  const allowedOrigins = options.allowedOrigins ?? [];
  const systems = value.systems.map((system, index) => parseSystem(system, index, allowedOrigins));
  const ids = new Set(systems.map((system) => system.id));
  const roots = systems.flatMap((system) => system.routeRoots);
  if (ids.size !== systems.length || new Set(roots).size !== roots.length) throw new ManifestError('Sistemas o raíces de ruta repetidos en el manifiesto');
  return { schemaVersion: 1, environment: text(value.environment, 'environment'), loadTimeoutMs: timeout, systems };
}

export class RemoteContractError extends Error {
  override readonly name = 'RemoteContractError';
}

function isComponent(value: unknown): value is ComponentType<SystemEntryProps> {
  // Un componente es una función o un objeto exótico de React (`lazy`, `memo`) con `$$typeof`.
  return typeof value === 'function' || (typeof value === 'object' && value !== null && '$$typeof' in value);
}

/**
 * Frontera del remote (D2 regla 2): valida la FORMA del `SystemModule` que exporta `./Entry` y que coincida con lo
 * que el manifiesto anunció; si no, el anfitrión no monta y muestra el respaldo.
 */
function exportedModule(value: unknown, expected: ManifestSystem): Record<string, unknown> {
  const candidate = isRecord(value) && isRecord(value.default) ? value.default : value;
  if (!isRecord(candidate)) throw new RemoteContractError(`El remote ${expected.id} no exporta un SystemModule`);
  return candidate;
}

export function validateFederatedModule(value: unknown, expected: ManifestSystem, hostContractVersion: string): FederatedSystemModule {
  const { code, routeRoots, roleLabel, Entry, contractVersion, bffBase } = exportedModule(value, expected);
  if (code !== expected.id) throw new RemoteContractError(`El remote no es ${expected.id}`);
  if (typeof contractVersion !== 'string' || !isContractCompatible(hostContractVersion, contractVersion)) {
    throw new RemoteContractError(`Contrato incompatible en ${expected.id}`);
  }
  if (!Array.isArray(routeRoots) || routeRoots.join('|') !== expected.routeRoots.join('|')) {
    throw new RemoteContractError(`Raíces de ruta distintas de las del manifiesto en ${expected.id}`);
  }
  if (bffBase !== expected.bffBase) throw new RemoteContractError(`BFF distinto del del manifiesto en ${expected.id}`);
  if (typeof roleLabel !== 'function' || !isComponent(Entry)) throw new RemoteContractError(`SystemModule incompleto en ${expected.id}`);
  return {
    code: expected.id,
    routeRoots: expected.routeRoots,
    roleLabel: (role: string) => {
      // `roleLabel` es una función del remote: su resultado se vuelve a comprobar antes de usarlo.
      const label: unknown = Reflect.apply(roleLabel, undefined, [role]);
      return typeof label === 'string' ? label : null;
    },
    Entry,
    contractVersion,
    bffBase: expected.bffBase,
  };
}
