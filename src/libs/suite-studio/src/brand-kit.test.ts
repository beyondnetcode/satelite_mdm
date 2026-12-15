import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_BRAND_KIT,
  brandKitBranding,
  brandKitTheme,
  defaultBrandKit,
  parseBrandKit,
  parseBrandingRecord,
  restoreDefaults,
  validateBrandKit,
  type BrandKit,
} from './brand-kit.ts';
import { createBrandingPort, readBrandingRecord } from './branding-port.ts';
import { brandingKey, createStudioStore, generalKey } from './store.ts';
import { defaultStudioConfig } from './studio.ts';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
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

const ACME = { code: 'ACME', name: 'Acme Corporación' };
const PNG = 'data:image/png;base64,AAAA';
const ACME_KIT: BrandKit = {
  ...defaultBrandKit(ACME.name),
  identity: { companyName: 'Acme', productName: 'Acme MDM', instanceName: 'Producción', tagline: 'Logística sin fronteras', footerText: null },
  assets: { ...DEFAULT_BRAND_KIT.assets, logo: PNG },
  palette: { ...DEFAULT_BRAND_KIT.palette, primary: '#b3261e', brand: '#7a0019' },
  elements: { corners: 'soft', buttonShape: 'rounded' },
};

function port(storage = memoryStorage(), previewing = false) {
  const store = createStudioStore(storage);
  const onChange = vi.fn();
  const setPreviewing = vi.fn();
  const now = () => new Date('2026-12-14T15:00:00.000Z');
  return { storage, store, onChange, setPreviewing, port: createBrandingPort({ store, tenant: ACME, previewing, setPreviewing, onChange, now }) };
}

describe('kit de marca (white labeling, D-054)', () => {
  it('la marca por omisión de un tenant es la de la plataforma con su nombre, y es válida', () => {
    const kit = defaultBrandKit('Acme Corporación');
    expect(kit.identity.companyName).toBe('Acme Corporación');
    expect(kit.palette.primary).toBeNull();
    expect(validateBrandKit(kit)).toEqual([]);
  });

  it('valida nombres, recursos por tipo y tamaño, colores y la fuente propia', () => {
    const problems = validateBrandKit({
      ...DEFAULT_BRAND_KIT,
      identity: { ...DEFAULT_BRAND_KIT.identity, companyName: ' ', tagline: 'x'.repeat(241) },
      assets: { ...DEFAULT_BRAND_KIT.assets, favicon: 'data:image/jpeg;base64,AAAA', logo: 'javascript:alert(1)', institutionalImage: `data:image/png;base64,${'A'.repeat(400_001)}` },
      palette: { ...DEFAULT_BRAND_KIT.palette, secondary: 'rojo' },
      typography: { typeface: 'custom', customFont: null },
    });
    expect(problems.map((problem) => problem.field)).toEqual([
      'identity.companyName',
      'identity.tagline',
      'assets.logo',
      'assets.favicon',
      'assets.institutionalImage',
      'palette.secondary',
      'typography.customFont',
    ]);
    expect(problems.find((problem) => problem.field === 'assets.favicon')?.message).toMatch(/PNG, SVG, ICO de hasta 43 KB/u);
  });

  it('una fuente o imagen `data:` con algo que no sea base64 no pasa (la fuente se escribe dentro de una hoja de estilos)', () => {
    const font = (dataUrl: string) =>
      validateBrandKit({ ...DEFAULT_BRAND_KIT, typography: { typeface: 'custom', customFont: { family: 'Corporativa', dataUrl } } });
    expect(font('data:font/woff2;base64,d09GMgABAAA=')).toEqual([]);
    expect(font("data:font/woff2;base64,AAAA'); } body { display: none; } x{y:url('")).toHaveLength(1);
    expect(validateBrandKit({ ...DEFAULT_BRAND_KIT, assets: { ...DEFAULT_BRAND_KIT.assets, logo: 'data:image/png;base64,AA"onerror="x' } })).toHaveLength(1);
    expect(validateBrandKit({ ...DEFAULT_BRAND_KIT, typography: { typeface: 'custom', customFont: { family: "x'}", dataUrl: 'data:font/woff2;base64,AAAA' } } })[0]?.field).toBe('typography.family');
  });

  it('lee lo guardado campo a campo: lo que falta o no vale toma el valor de la plataforma (evolución sin migraciones)', () => {
    const parsed = parseBrandKit({
      schema: 1,
      identity: { companyName: 'Acme', productName: 42 },
      assets: { logo: PNG, favicon: 'ftp://x' },
      palette: { primary: '#B3261E', contrast: 'altísimo' },
      typography: { typeface: 'custom' },
      // Un atributo que este código aún no conoce: se ignora.
      motion: { speed: 'fast' },
    });
    expect(parsed?.identity).toMatchObject({ companyName: 'Acme', productName: 'Suite' });
    expect(parsed?.assets).toMatchObject({ logo: PNG, favicon: null });
    expect(parsed?.palette).toMatchObject({ primary: '#b3261e', contrast: 'standard' });
    expect(parsed?.typography.typeface).toBe('brand');
    expect(parsed?.elements).toEqual(DEFAULT_BRAND_KIT.elements);
    expect(parseBrandKit({ schema: 2 })).toBeNull();
  });

  it('restaurar los valores predeterminados devuelve lo visual a la plataforma y conserva los nombres', () => {
    const restored = restoreDefaults(ACME_KIT);
    expect(restored.identity).toMatchObject({ companyName: 'Acme', productName: 'Acme MDM', instanceName: null });
    expect(restored.assets).toEqual(DEFAULT_BRAND_KIT.assets);
    expect(restored.palette).toEqual(DEFAULT_BRAND_KIT.palette);
    expect(restored.elements).toEqual(DEFAULT_BRAND_KIT.elements);
  });

  it('entrega a cada sistema el tema y la marca que pinta @suite/ui', () => {
    expect(brandKitTheme(ACME_KIT)).toMatchObject({ seeds: { primary: '#b3261e', brand: '#7a0019' }, corners: 'soft', buttonShape: 'rounded', typeface: 'brand' });
    expect(brandKitBranding(ACME_KIT)).toEqual({
      companyName: 'Acme',
      productName: 'Acme MDM',
      instanceName: 'Producción',
      logoUrl: PNG,
      isotypeUrl: null,
      brandColor: '#7a0019',
    });
  });
});

describe('borrador y publicación por tenant', () => {
  it('sin nada guardado, los usuarios ven la marca por omisión del tenant y no hay borrador', () => {
    const { port: brand } = port();
    expect(brand.published.identity.companyName).toBe(ACME.name);
    expect(brand.hasDraft).toBe(false);
    expect(brand.inUse).toBe(brand.published);
  });

  it('guardar el borrador no cambia lo publicado; publicar sí, sube la revisión y cierra la vista previa', () => {
    const { store, storage, onChange, setPreviewing, port: brand } = port();
    const now = () => new Date('2026-12-14T15:00:00.000Z');
    expect(brand.saveDraft(ACME_KIT)).toEqual({ ok: true });
    let record = readBrandingRecord(store, 'ACME');
    expect(record.draft).toEqual(ACME_KIT);
    expect(record.published).toBeNull();
    expect(record.draftSavedAt).toBe('2026-12-14T15:00:00.000Z');

    expect(createBrandingPort({ store, tenant: ACME, previewing: false, setPreviewing, onChange, now }).publish(ACME_KIT)).toEqual({ ok: true });
    record = readBrandingRecord(store, 'ACME');
    expect(record).toMatchObject({ draft: null, published: ACME_KIT, revision: 1, publishedAt: '2026-12-14T15:00:00.000Z' });
    expect(setPreviewing).toHaveBeenCalledWith(false);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(storage.getItem(brandingKey('ACME'))).not.toBeNull();
  });

  it('la vista previa pinta el borrador solo en esta pestaña; descartar vuelve a lo publicado', () => {
    const storage = memoryStorage();
    port(storage).port.saveDraft(ACME_KIT);
    const previewing = port(storage, true);
    expect(previewing.port.inUse).toEqual(ACME_KIT);
    previewing.port.discardDraft();
    expect(readBrandingRecord(previewing.store, 'ACME').draft).toBeNull();
    expect(previewing.setPreviewing).toHaveBeenCalledWith(false);
  });

  it('cada tenant tiene su marca aislada: publicar en ACME no toca a DEMO', () => {
    const storage = memoryStorage();
    port(storage).port.publish(ACME_KIT);
    const store = createStudioStore(storage);
    const demo = createBrandingPort({ store, tenant: { code: 'DEMO', name: 'Demo S.A.' }, previewing: false, setPreviewing: vi.fn(), onChange: vi.fn() });
    expect(demo.published.identity.companyName).toBe('Demo S.A.');
    expect(demo.published.palette.primary).toBeNull();
  });

  it('no guarda un kit inválido y avisa si el almacén está lleno', () => {
    const { port: brand, store } = port();
    expect(brand.saveDraft({ ...ACME_KIT, identity: { ...ACME_KIT.identity, productName: '' } })).toEqual({ ok: false, reason: 'invalid' });
    vi.spyOn(store, 'writeBranding').mockImplementation(() => {
      throw new DOMException('lleno', 'QuotaExceededError');
    });
    const full = createBrandingPort({ store, tenant: ACME, previewing: false, setPreviewing: vi.fn(), onChange: vi.fn() });
    expect(full.saveDraft(ACME_KIT)).toEqual({ ok: false, reason: 'quota' });
  });

  it('migra la marca de la versión anterior (D-053) como lo publicado', () => {
    const storage = memoryStorage();
    storage.setItem(
      generalKey('ACME'),
      JSON.stringify({ ...defaultStudioConfig(), branding: { companyName: 'Acme', productName: 'Acme Suite', logoUrl: PNG, brandColor: '#aa0000' } }),
    );
    const record = readBrandingRecord(createStudioStore(storage), 'ACME');
    expect(record.published?.identity).toMatchObject({ companyName: 'Acme', productName: 'Acme Suite' });
    expect(record.published?.assets.logo).toBe(PNG);
    expect(record.published?.palette.brand).toBe('#aa0000');
  });

  it('un registro dañado se descarta campo a campo', () => {
    expect(parseBrandingRecord({ schema: 1, draft: 'x', published: { schema: 1 }, revision: -3, publishedAt: 'ayer' })).toEqual({
      schema: 1,
      draft: null,
      published: DEFAULT_BRAND_KIT,
      revision: 0,
      publishedAt: null,
      draftSavedAt: null,
    });
  });
});
