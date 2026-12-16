/**
 * Modelo de configuración de Studio (D-053). Las soluciones son SaaS multi-tenant: todo se guarda y se resuelve POR TENANT.
 * Hay dos niveles: la configuración GENERAL del tenant (Studio, en la Shell) y la PROPIA de cada aplicación, cuyas secciones
 * pueden heredar de la general. La marca del tenant vive aparte, en su kit de marca (`brand-kit.ts`, D-054). Sin React.
 */

/**
 * Marca de la versión anterior (D-053), aún dentro de la configuración general que escribe la Shell. La marca vigente es el
 * KIT DE MARCA del tenant (`brand-kit.ts`, D-054), con borrador y publicación; esta solo sirve para migrar.
 */
export interface TenantBranding {
  readonly companyName: string;
  readonly productName: string;
  /** `data:image/…` o `https://…`; `null`: se dibujan las iniciales de `companyName`. */
  readonly logoUrl: string | null;
  /** `#rrggbb`; `null`: el color de marca de la hoja de estilos. */
  readonly brandColor: string | null;
}

/** Origen de los datos de un módulo: el simulador del prototipo o la API real por su gateway. */
export type DataSource = 'mock' | 'http';

/** Nodo de comunicación de un módulo: por dónde habla con su backend. */
export interface CommunicationNode {
  /** Código del módulo (`MDM`). */
  readonly moduleCode: string;
  readonly dataSource: DataSource;
  /** Base del gateway: una ruta del mismo origen (`/api/mdm`) o una URL `https://`. */
  readonly baseUrl: string;
  /** Tope de cada petición, en milisegundos (1 000 a 120 000). */
  readonly timeoutMs: number;
  /** Si las lecturas fallidas se reintentan con la política común. */
  readonly retryReads: boolean;
}

export type NetworkProfile = 'normal' | 'slow' | 'offline';

/** Simulación de red del prototipo: la latencia añadida y el modo. La URL (`?simulation=`) la sigue pudiendo forzar. */
export interface NetworkSimulation {
  readonly profile: NetworkProfile;
  /** Latencia añadida, 0 a 10 000 ms. */
  readonly latencyMs: number;
}

/** Configuración general del tenant (Studio). */
export interface StudioConfig {
  readonly version: 1;
  readonly branding: TenantBranding;
  readonly nodes: readonly CommunicationNode[];
  readonly network: NetworkSimulation;
}

/**
 * Configuración propia de una aplicación. `null` en una sección: hereda de la general. La marca no está aquí: es del TENANT,
 * igual en todos sus sistemas (kit de marca, D-054).
 */
export interface AppConfig {
  readonly version: 1;
  readonly moduleCode: string;
  readonly node: CommunicationNode | null;
  readonly network: NetworkSimulation | null;
}

/** Lo que una aplicación usa de verdad, ya resuelto, con el origen de cada sección para poder explicarlo en pantalla. */
export interface ResolvedAppSettings {
  readonly node: CommunicationNode;
  readonly network: NetworkSimulation;
  readonly origin: { readonly node: SettingOrigin; readonly network: SettingOrigin };
}

export type SettingOrigin = 'app' | 'general' | 'default';

export const DEFAULT_BRANDING: TenantBranding = { companyName: 'Mi empresa', productName: 'Suite', logoUrl: null, brandColor: null };
export const DEFAULT_NETWORK: NetworkSimulation = { profile: 'normal', latencyMs: 250 };
export const TIMEOUT_RANGE = { min: 1_000, max: 120_000 } as const;
export const LATENCY_RANGE = { min: 0, max: 10_000 } as const;
export const NAME_MAX = 80;
/** Tope del logotipo en `data:` (≈ 200 KB): `localStorage` no admite mucho más por clave. */
export const LOGO_DATA_URL_MAX = 270_000;

export function defaultNode(moduleCode: string, baseUrl: string): CommunicationNode {
  return { moduleCode, dataSource: 'mock', baseUrl, timeoutMs: 15_000, retryReads: true };
}

export function defaultStudioConfig(): StudioConfig {
  return { version: 1, branding: DEFAULT_BRANDING, nodes: [], network: DEFAULT_NETWORK };
}

export function defaultAppConfig(moduleCode: string): AppConfig {
  return { version: 1, moduleCode, node: null, network: null };
}

/** Combina aplicación → general → omisión. `fallbackNode` es el nodo de fábrica del módulo. */
export function resolveAppSettings(app: AppConfig, general: StudioConfig | null, fallbackNode: CommunicationNode): ResolvedAppSettings {
  const generalNode = general?.nodes.find((node) => node.moduleCode === app.moduleCode) ?? null;
  const pick = <T>(own: T | null, inherited: T | null, fallback: T): readonly [T, SettingOrigin] =>
    own !== null ? [own, 'app'] : inherited !== null ? [inherited, 'general'] : [fallback, 'default'];
  const [node, nodeOrigin] = pick(app.node, generalNode, fallbackNode);
  const [network, networkOrigin] = pick(app.network, general?.network ?? null, DEFAULT_NETWORK);
  return { node, network, origin: { node: nodeOrigin, network: networkOrigin } };
}

// ——— Validación ———————————————————————————————————————————————————————————————————————————————————————————————

/** Un campo con su mensaje de error, para mostrarlo junto al control. */
export interface FieldProblem {
  readonly field: string;
  readonly message: string;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/iu;
const SAME_ORIGIN_PATH = /^\/[A-Za-z0-9._~\-/]*$/u;

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Base admitida para el nodo de datos: una ruta del mismo origen (`/api/…`) o, para desarrollo, el propio equipo
 * (`http(s)://localhost`). NO cualquier `https`: quien edite la configuración podría desviar a un origen suyo las
 * escrituras de sus colegas y el token antiforgery (MDM-SEC-14, G-681). Otro origen exigirá una lista blanca del servidor.
 */
export function isBaseUrl(value: string): boolean {
  if (SAME_ORIGIN_PATH.test(value) && !value.includes('//')) return true;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && LOOPBACK_HOSTS.has(url.hostname) && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

function isLogoUrl(value: string): boolean {
  if (value.startsWith('data:')) return /^data:image\/(png|jpeg|svg\+xml|webp|gif);base64,/u.test(value) && value.length <= LOGO_DATA_URL_MAX;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateBranding(branding: TenantBranding): readonly FieldProblem[] {
  const problems: FieldProblem[] = [];
  const name = (field: string, value: string, label: string) => {
    if (value.trim().length === 0) problems.push({ field, message: `Escribe ${label}.` });
    else if (value.length > NAME_MAX) problems.push({ field, message: `Usa como máximo ${String(NAME_MAX)} caracteres.` });
  };
  name('companyName', branding.companyName, 'el nombre de la empresa');
  name('productName', branding.productName, 'el nombre del producto');
  if (branding.brandColor !== null && !HEX_COLOR.test(branding.brandColor)) problems.push({ field: 'brandColor', message: 'Usa un color en formato #rrggbb.' });
  if (branding.logoUrl !== null && !isLogoUrl(branding.logoUrl)) {
    problems.push({ field: 'logoUrl', message: 'Usa una imagen PNG, JPG, SVG, WebP o GIF de hasta 200 KB, o una dirección https.' });
  }
  return problems;
}

export function validateNode(node: CommunicationNode): readonly FieldProblem[] {
  const problems: FieldProblem[] = [];
  if (!isBaseUrl(node.baseUrl)) problems.push({ field: 'baseUrl', message: 'Usa una ruta del mismo origen (/api/…); otro origen no se admite.' });
  if (!Number.isInteger(node.timeoutMs) || node.timeoutMs < TIMEOUT_RANGE.min || node.timeoutMs > TIMEOUT_RANGE.max) {
    problems.push({ field: 'timeoutMs', message: 'Usa entre 1 000 y 120 000 milisegundos.' });
  }
  return problems;
}

export function validateNetwork(network: NetworkSimulation): readonly FieldProblem[] {
  if (!Number.isInteger(network.latencyMs) || network.latencyMs < LATENCY_RANGE.min || network.latencyMs > LATENCY_RANGE.max) {
    return [{ field: 'latencyMs', message: 'Usa entre 0 y 10 000 milisegundos.' }];
  }
  return [];
}

// ——— Lectura defensiva de lo guardado ——————————————————————————————————————————————————————————————————————————————

type Raw = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);

function parseBranding(value: unknown): TenantBranding | null {
  if (!isRecord(value)) return null;
  const { companyName, productName, logoUrl, brandColor } = value;
  if (typeof companyName !== 'string' || typeof productName !== 'string') return null;
  if (logoUrl !== null && typeof logoUrl !== 'string') return null;
  if (brandColor !== null && typeof brandColor !== 'string') return null;
  const branding: TenantBranding = { companyName, productName, logoUrl, brandColor };
  return validateBranding(branding).length === 0 ? branding : null;
}

function parseNode(value: unknown): CommunicationNode | null {
  if (!isRecord(value)) return null;
  const { moduleCode, dataSource, baseUrl, timeoutMs, retryReads } = value;
  if (typeof moduleCode !== 'string' || (dataSource !== 'mock' && dataSource !== 'http')) return null;
  if (typeof baseUrl !== 'string' || typeof timeoutMs !== 'number' || typeof retryReads !== 'boolean') return null;
  const node: CommunicationNode = { moduleCode, dataSource, baseUrl, timeoutMs, retryReads };
  return validateNode(node).length === 0 ? node : null;
}

function parseNetwork(value: unknown): NetworkSimulation | null {
  if (!isRecord(value)) return null;
  const { profile, latencyMs } = value;
  if ((profile !== 'normal' && profile !== 'slow' && profile !== 'offline') || typeof latencyMs !== 'number') return null;
  const network: NetworkSimulation = { profile, latencyMs };
  return validateNetwork(network).length === 0 ? network : null;
}

/** Lo guardado como `StudioConfig`, o `null` si falta o no es válido (una clave dañada no rompe la aplicación). */
export function parseStudioConfig(value: unknown): StudioConfig | null {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.nodes)) return null;
  const branding = parseBranding(value.branding);
  const network = parseNetwork(value.network);
  if (branding === null || network === null) return null;
  const nodes = value.nodes.map(parseNode).filter((node): node is CommunicationNode => node !== null);
  return { version: 1, branding, nodes, network };
}

/** Lo guardado como `AppConfig` del módulo, o `null`. Una sección inválida se trata como heredada; la marca antigua se ignora. */
export function parseAppConfig(value: unknown, moduleCode: string): AppConfig | null {
  if (!isRecord(value) || value.version !== 1 || value.moduleCode !== moduleCode) return null;
  return {
    version: 1,
    moduleCode,
    node: value.node === null ? null : parseNode(value.node),
    network: value.network === null ? null : parseNetwork(value.network),
  };
}
