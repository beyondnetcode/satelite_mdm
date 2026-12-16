import { describe, expect, it } from 'vitest';
import { createStudioStore, generalKey } from './store.ts';
import {
  DEFAULT_BRANDING,
  DEFAULT_NETWORK,
  defaultAppConfig,
  defaultNode,
  defaultStudioConfig,
  isBaseUrl,
  parseStudioConfig,
  resolveAppSettings,
  validateBranding,
  validateNode,
  type StudioConfig,
} from './studio.ts';

const FALLBACK = defaultNode('MDM', '/api/mdm');
const GENERAL: StudioConfig = {
  version: 1,
  branding: { companyName: 'Acme S.A.', productName: 'Acme Suite', logoUrl: null, brandColor: '#aa0000' },
  nodes: [{ ...FALLBACK, dataSource: 'http', baseUrl: '/api/acme/mdm' }],
  network: { profile: 'slow', latencyMs: 2500 },
};

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (key) => data.get(key) ?? null,
    key: (index) => [...data.keys()][index] ?? null,
    removeItem: (key) => {
      data.delete(key);
    },
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

describe('resolveAppSettings: aplicación → general → omisión', () => {
  it('sin nada configurado usa los valores por omisión y el nodo de fábrica del módulo', () => {
    const resolved = resolveAppSettings(defaultAppConfig('MDM'), null, FALLBACK);
    expect(resolved).toEqual({
      node: FALLBACK,
      network: DEFAULT_NETWORK,
      origin: { node: 'default', network: 'default' },
    });
  });

  it('hereda de la general lo que la aplicación no fija, y el nodo es el de su módulo', () => {
    const resolved = resolveAppSettings(defaultAppConfig('MDM'), GENERAL, FALLBACK);
    expect(resolved.node.baseUrl).toBe('/api/acme/mdm');
    expect(resolved.origin).toEqual({ node: 'general', network: 'general' });
  });

  it('lo propio de la aplicación gana a la general', () => {
    const app = { ...defaultAppConfig('MDM'), network: { profile: 'normal', latencyMs: 0 } as const };
    const resolved = resolveAppSettings(app, GENERAL, FALLBACK);
    expect(resolved.network).toEqual({ profile: 'normal', latencyMs: 0 });
    expect(resolved.origin.network).toBe('app');
    expect(resolved.origin.node).toBe('general');
  });
});

describe('validación', () => {
  it('marca: nombres obligatorios, color #rrggbb y logotipo de imagen o https', () => {
    expect(validateBranding(DEFAULT_BRANDING)).toEqual([]);
    const problems = validateBranding({ companyName: ' ', productName: 'x'.repeat(81), logoUrl: 'javascript:alert(1)', brandColor: 'red' });
    expect(problems.map((problem) => problem.field)).toEqual(['companyName', 'productName', 'brandColor', 'logoUrl']);
    expect(validateBranding({ ...DEFAULT_BRANDING, logoUrl: 'data:image/png;base64,AAAA' })).toEqual([]);
    expect(validateBranding({ ...DEFAULT_BRANDING, logoUrl: 'data:text/html;base64,AAAA' })).toHaveLength(1);
  });

  it.each([
    ['/api/mdm', true],
    ['http://localhost:5080', true],
    ['https://127.0.0.1:5443/mdm', true],
    // Otro origen, aunque sea https, desviaría escrituras y el token antiforgery (MDM-SEC-14, G-681).
    ['https://api.example.com/mdm', false],
    ['https://localhost.evil.example/mdm', false],
    ['https://u:p@localhost/mdm', false],
    ['http://api.example.com', false],
    ['//evil.example', false],
    ['ftp://x', false],
  ])('base del nodo %s → %s', (url, valid) => {
    expect(isBaseUrl(url)).toBe(valid);
  });

  it('nodo: tope de 1 000 a 120 000 ms', () => {
    expect(validateNode({ ...FALLBACK, timeoutMs: 500 }).map((problem) => problem.field)).toEqual(['timeoutMs']);
  });
});

describe('almacén por tenant', () => {
  it('cada tenant guarda y lee lo suyo, sin ver lo de otro', () => {
    const store = createStudioStore(memoryStorage());
    store.writeGeneral('ACME', GENERAL);
    store.writeApp('ACME', { ...defaultAppConfig('MDM'), network: DEFAULT_NETWORK });
    expect(store.readGeneral('ACME')).toEqual(GENERAL);
    expect(store.readGeneral('ORG')).toBeNull();
    expect(store.readApp('ACME', 'MDM')?.network).toEqual(DEFAULT_NETWORK);
    expect(store.readApp('ORG', 'MDM')).toBeNull();
    store.clearApp('ACME', 'MDM');
    expect(store.readApp('ACME', 'MDM')).toBeNull();
  });

  it('una clave dañada o manipulada se ignora en vez de romper la aplicación', () => {
    const storage = memoryStorage();
    const store = createStudioStore(storage);
    storage.setItem(generalKey('ACME'), '{no es json');
    expect(store.readGeneral('ACME')).toBeNull();
    storage.setItem(generalKey('ACME'), JSON.stringify({ ...GENERAL, branding: { ...GENERAL.branding, logoUrl: 'javascript:x' } }));
    expect(store.readGeneral('ACME')).toBeNull();
    expect(parseStudioConfig(defaultStudioConfig())).toEqual(defaultStudioConfig());
  });
});
