import {
  NO_SEEDS,
  isHexColor,
  type ButtonShape,
  type ContrastLevel,
  type CornerScale,
  type PaletteStyle,
  type ThemeInput,
  type ThemeSeeds,
  type TypefaceId,
} from '@sil/ui-tokens';
import type { FieldProblem, TenantBranding } from './studio.ts';

/**
 * KIT DE MARCA del tenant (white labeling, D-054): la identidad visual con la que el sistema se presenta a cada cliente. Lo
 * administra el tenant en Studio, sin código ni despliegues, y lo consume cada sistema de la suite (MDM el primero).
 *
 * Es un documento por secciones. Para añadir un atributo nuevo basta con sumarlo a su sección, a `DEFAULT_BRAND_KIT` y a su
 * lector: la lectura es TOLERANTE, campo a campo, así que un kit guardado antes del cambio sigue valiendo (el atributo nuevo
 * toma su valor por omisión) y un campo dañado no tira el resto.
 */

export interface BrandIdentity {
  /** Razón comercial del tenant: nombre accesible del logotipo y origen de las iniciales. */
  readonly companyName: string;
  /** Nombre comercial del producto: cabecera y título de la pestaña. */
  readonly productName: string;
  /** Nombre de la instancia (p. ej. «Producción Lima»), junto al producto; `null`: ninguno. */
  readonly instanceName: string | null;
  /** Lema o texto institucional de la pantalla de acceso; `null`: ninguno. */
  readonly tagline: string | null;
  /** Texto del pie (aviso legal, contacto); `null`: ninguno. */
  readonly footerText: string | null;
}

export type AssetSlot = 'logo' | 'logoSecondary' | 'isotype' | 'favicon' | 'institutionalImage';
export const ASSET_SLOTS: readonly AssetSlot[] = ['logo', 'logoSecondary', 'isotype', 'favicon', 'institutionalImage'];
/** Cada recurso como `data:image/…;base64,` o `https://…`; `null`: el de la plataforma (iniciales, icono por defecto, nada). */
export type BrandAssets = Readonly<Record<AssetSlot, string | null>>;

export interface BrandPalette extends ThemeSeeds {
  readonly style: PaletteStyle;
  readonly contrast: ContrastLevel;
}
export type SeedName = keyof ThemeSeeds;
export const SEED_NAMES: readonly SeedName[] = ['primary', 'secondary', 'tertiary', 'neutral', 'neutralVariant', 'error', 'success', 'warning', 'brand'];

export interface CustomFont {
  /** Nombre de la familia en `@font-face`. */
  readonly family: string;
  /** `data:font/woff2;base64,…` (autoalojada: nada de CDN, ADR-0165 §2.8). */
  readonly dataUrl: string;
}

export interface BrandTypography {
  readonly typeface: TypefaceId;
  readonly customFont: CustomFont | null;
}

export interface BrandElements {
  readonly corners: CornerScale;
  readonly buttonShape: ButtonShape;
}

export interface BrandKit {
  readonly schema: 1;
  readonly identity: BrandIdentity;
  readonly assets: BrandAssets;
  readonly palette: BrandPalette;
  readonly typography: BrandTypography;
  readonly elements: BrandElements;
}

const NO_ASSETS: BrandAssets = { logo: null, logoSecondary: null, isotype: null, favicon: null, institutionalImage: null };

/** La marca de la PLATAFORMA (Default Branding): la base de todo tenant que aún no definió la suya. */
export const DEFAULT_BRAND_KIT: BrandKit = {
  schema: 1,
  identity: { companyName: 'Mi empresa', productName: 'Suite', instanceName: null, tagline: null, footerText: null },
  assets: NO_ASSETS,
  palette: { ...NO_SEEDS, style: 'tonal', contrast: 'standard' },
  typography: { typeface: 'brand', customFont: null },
  elements: { corners: 'standard', buttonShape: 'pill' },
};

/** La marca por omisión de un tenant: la de la plataforma con su nombre. */
export function defaultBrandKit(tenantName: string): BrandKit {
  return { ...DEFAULT_BRAND_KIT, identity: { ...DEFAULT_BRAND_KIT.identity, companyName: tenantName } };
}

/** «Restaurar valores predeterminados»: vuelve todo lo visual al de la plataforma y conserva los nombres del tenant. */
export function restoreDefaults(kit: BrandKit): BrandKit {
  return { ...DEFAULT_BRAND_KIT, identity: { ...DEFAULT_BRAND_KIT.identity, companyName: kit.identity.companyName, productName: kit.identity.productName } };
}

// ——— Reglas ——————————————————————————————————————————————————————————————————————————————————————————————————————

export const NAME_LIMIT = 80;
export const TEXT_LIMIT = 240;
export const FONT_FAMILY_LIMIT = 40;

/** Tipos y tope (en caracteres del `data:`) de cada recurso. El almacén del navegador guarda borrador y publicado (G-656). */
export const ASSET_RULES: Readonly<Record<AssetSlot, { readonly max: number; readonly types: readonly string[] }>> = {
  logo: { max: 200_000, types: ['png', 'jpeg', 'svg+xml', 'webp'] },
  logoSecondary: { max: 200_000, types: ['png', 'jpeg', 'svg+xml', 'webp'] },
  isotype: { max: 120_000, types: ['png', 'svg+xml', 'webp'] },
  favicon: { max: 60_000, types: ['png', 'svg+xml', 'x-icon', 'vnd.microsoft.icon'] },
  institutionalImage: { max: 400_000, types: ['png', 'jpeg', 'webp'] },
};
export const FONT_DATA_URL_MAX = 300_000;

/** Tamaño aproximado en KB de un tope en caracteres de `data:` (base64: 4 caracteres por cada 3 bytes). */
export const kilobytesOf = (characters: number): number => Math.floor((characters * 3) / 4 / 1024);

export function isAssetValue(slot: AssetSlot, value: string): boolean {
  const rule = ASSET_RULES[slot];
  if (value.startsWith('data:')) {
    if (value.length > rule.max) return false;
    const match = /^data:image\/([a-z0-9.+-]+);base64,[A-Za-z0-9+/]+={0,2}$/u.exec(value);
    return match !== null && rule.types.includes(match[1] ?? '');
  }
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

const FONT_FAMILY = /^[\p{L}\p{N} _-]+$/u;
// El cuerpo entero debe ser base64: la fuente se escribe dentro de una hoja de estilos (`url('…')`) y una comilla la rompería.
const isFontDataUrl = (value: string) =>
  value.length <= FONT_DATA_URL_MAX && /^data:(font\/woff2|font\/woff|application\/font-woff2?);base64,[A-Za-z0-9+/]+={0,2}$/u.test(value);

export function validateBrandKit(kit: BrandKit): readonly FieldProblem[] {
  const problems: FieldProblem[] = [];
  const required = (field: keyof BrandIdentity, label: string) => {
    const value = kit.identity[field] ?? '';
    if (value.trim().length === 0) problems.push({ field: `identity.${field}`, message: `Escribe ${label}.` });
    else if (value.length > NAME_LIMIT) problems.push({ field: `identity.${field}`, message: `Usa como máximo ${String(NAME_LIMIT)} caracteres.` });
  };
  const optional = (field: keyof BrandIdentity, limit: number) => {
    const value = kit.identity[field];
    if (value !== null && value.length > limit) problems.push({ field: `identity.${field}`, message: `Usa como máximo ${String(limit)} caracteres.` });
  };
  required('companyName', 'el nombre de la empresa');
  required('productName', 'el nombre del producto');
  optional('instanceName', NAME_LIMIT);
  optional('tagline', TEXT_LIMIT);
  optional('footerText', TEXT_LIMIT);
  for (const slot of ASSET_SLOTS) {
    const value = kit.assets[slot];
    if (value !== null && !isAssetValue(slot, value)) problems.push({ field: `assets.${slot}`, message: assetMessage(slot) });
  }
  for (const seed of SEED_NAMES) {
    const value = kit.palette[seed];
    if (value !== null && !isHexColor(value)) problems.push({ field: `palette.${seed}`, message: 'Usa un color en formato #rrggbb.' });
  }
  problems.push(...validateTypography(kit.typography));
  return problems;
}

function validateTypography({ typeface, customFont }: BrandTypography): readonly FieldProblem[] {
  if (typeface !== 'custom') return [];
  if (customFont === null) return [{ field: 'typography.customFont', message: 'Sube el archivo de la fuente (WOFF2 o WOFF).' }];
  const problems: FieldProblem[] = [];
  if (!FONT_FAMILY.test(customFont.family) || customFont.family.length > FONT_FAMILY_LIMIT) {
    problems.push({ field: 'typography.family', message: `Usa letras, números, espacios o guiones (hasta ${String(FONT_FAMILY_LIMIT)}).` });
  }
  if (!isFontDataUrl(customFont.dataUrl)) {
    problems.push({ field: 'typography.customFont', message: `Usa una fuente WOFF2 o WOFF de hasta ${String(kilobytesOf(FONT_DATA_URL_MAX))} KB.` });
  }
  return problems;
}

export function assetMessage(slot: AssetSlot): string {
  const { max, types } = ASSET_RULES[slot];
  const names = types.map((type) => ({ 'svg+xml': 'SVG', jpeg: 'JPG', 'x-icon': 'ICO', 'vnd.microsoft.icon': 'ICO' })[type] ?? type.toUpperCase());
  return `Usa una imagen ${[...new Set(names)].join(', ')} de hasta ${String(kilobytesOf(max))} KB, o una dirección https.`;
}

// ——— Lo que consume cada sistema ————————————————————————————————————————————————————————————————————————————————

/** La entrada del tema en tiempo de ejecución (`@sil/ui-tokens`). */
export function brandKitTheme(kit: BrandKit): ThemeInput {
  const { style, contrast, ...seeds } = kit.palette;
  const custom = kit.typography.typeface === 'custom' ? kit.typography.customFont : null;
  return {
    seeds,
    style,
    contrast,
    typeface: kit.typography.typeface,
    customFamily: custom?.family ?? null,
    corners: kit.elements.corners,
    buttonShape: kit.elements.buttonShape,
  };
}

/** Lo que pinta `@suite/ui` (`Branding`): nombres, logotipos y color de marca. */
export function brandKitBranding(kit: BrandKit) {
  const { identity, assets } = kit;
  return {
    companyName: identity.companyName,
    productName: identity.productName,
    instanceName: identity.instanceName,
    logoUrl: assets.logo,
    isotypeUrl: assets.isotype,
    brandColor: kit.palette.brand,
  };
}

/** Un kit a partir de la marca de la versión anterior (D-053): nombres, logotipo y color de marca. */
export function fromLegacyBranding(legacy: TenantBranding): BrandKit {
  return {
    ...DEFAULT_BRAND_KIT,
    identity: { ...DEFAULT_BRAND_KIT.identity, companyName: legacy.companyName, productName: legacy.productName },
    assets: { ...NO_ASSETS, logo: legacy.logoUrl !== null && isAssetValue('logo', legacy.logoUrl) ? legacy.logoUrl : null },
    palette: { ...DEFAULT_BRAND_KIT.palette, brand: legacy.brandColor },
  };
}

// ——— Lectura tolerante ——————————————————————————————————————————————————————————————————————————————————————————

type Raw = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const section = (value: unknown, key: string): Raw => (isRecord(value) && isRecord(value[key]) ? value[key] : {});
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  typeof value === 'string' && (options as readonly string[]).includes(value) ? (value as T) : fallback;
const text = (value: unknown, fallback: string, limit: number) =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= limit ? value : fallback;
const optionalText = (value: unknown, limit: number) => (typeof value === 'string' && value.trim().length > 0 && value.length <= limit ? value : null);

function readIdentity(raw: Raw): BrandIdentity {
  const base = DEFAULT_BRAND_KIT.identity;
  return {
    companyName: text(raw.companyName, base.companyName, NAME_LIMIT),
    productName: text(raw.productName, base.productName, NAME_LIMIT),
    instanceName: optionalText(raw.instanceName, NAME_LIMIT),
    tagline: optionalText(raw.tagline, TEXT_LIMIT),
    footerText: optionalText(raw.footerText, TEXT_LIMIT),
  };
}

function readAssets(raw: Raw): BrandAssets {
  const read = (slot: AssetSlot) => {
    const value = raw[slot];
    return typeof value === 'string' && isAssetValue(slot, value) ? value : null;
  };
  return Object.fromEntries(ASSET_SLOTS.map((slot) => [slot, read(slot)])) as Record<AssetSlot, string | null>;
}

function readPalette(raw: Raw): BrandPalette {
  const seeds = Object.fromEntries(
    SEED_NAMES.map((seed) => {
      const value = raw[seed];
      return [seed, typeof value === 'string' && isHexColor(value) ? value.toLowerCase() : null];
    }),
  ) as Record<SeedName, string | null>;
  return {
    ...seeds,
    style: oneOf(raw.style, ['tonal', 'fidelity'], 'tonal'),
    contrast: oneOf(raw.contrast, ['standard', 'medium', 'high'], 'standard'),
  };
}

function readTypography(raw: Raw): BrandTypography {
  const font = isRecord(raw.customFont) ? raw.customFont : null;
  const customFont =
    font !== null && typeof font.family === 'string' && typeof font.dataUrl === 'string' && FONT_FAMILY.test(font.family) && isFontDataUrl(font.dataUrl)
      ? { family: font.family, dataUrl: font.dataUrl }
      : null;
  const typeface = oneOf<TypefaceId>(raw.typeface, ['brand', 'system-sans', 'humanist', 'serif', 'custom'], 'brand');
  return { typeface: typeface === 'custom' && customFont === null ? 'brand' : typeface, customFont };
}

function readElements(raw: Raw): BrandElements {
  return {
    corners: oneOf(raw.corners, ['square', 'soft', 'standard', 'rounded'], 'standard'),
    buttonShape: oneOf(raw.buttonShape, ['pill', 'rounded', 'square'], 'pill'),
  };
}

/** Un kit guardado, campo a campo: lo que falte o no valga toma el valor de la plataforma. `null` si no es un kit. */
export function parseBrandKit(value: unknown): BrandKit | null {
  if (!isRecord(value) || value.schema !== 1) return null;
  return {
    schema: 1,
    identity: readIdentity(section(value, 'identity')),
    assets: readAssets(section(value, 'assets')),
    palette: readPalette(section(value, 'palette')),
    typography: readTypography(section(value, 'typography')),
    elements: readElements(section(value, 'elements')),
  };
}

// ——— Borrador y publicación ————————————————————————————————————————————————————————————————————————————————————

/**
 * La marca del tenant con su ciclo de vida: lo que ven los usuarios (`published`) y lo que el administrador prepara
 * (`draft`). Publicar copia el borrador a lo publicado y sube la revisión.
 */
export interface BrandingRecord {
  readonly schema: 1;
  readonly draft: BrandKit | null;
  readonly published: BrandKit | null;
  readonly revision: number;
  readonly publishedAt: string | null;
  readonly draftSavedAt: string | null;
}

export const EMPTY_BRANDING_RECORD: BrandingRecord = { schema: 1, draft: null, published: null, revision: 0, publishedAt: null, draftSavedAt: null };

/** Lo que ven los usuarios del tenant: lo publicado o, si nunca publicó, la marca por omisión del tenant. */
export function publishedKit(record: BrandingRecord, tenantName: string): BrandKit {
  return record.published ?? defaultBrandKit(tenantName);
}

/** Lo que edita el administrador: el borrador o, si no hay, lo publicado. */
export function draftKit(record: BrandingRecord, tenantName: string): BrandKit {
  return record.draft ?? publishedKit(record, tenantName);
}

export function withDraft(record: BrandingRecord, kit: BrandKit, now: Date): BrandingRecord {
  return { ...record, draft: kit, draftSavedAt: now.toISOString() };
}

export function withPublished(record: BrandingRecord, kit: BrandKit, now: Date): BrandingRecord {
  return { ...record, draft: null, draftSavedAt: null, published: kit, revision: record.revision + 1, publishedAt: now.toISOString() };
}

export function withoutDraft(record: BrandingRecord): BrandingRecord {
  return { ...record, draft: null, draftSavedAt: null };
}

const isoOrNull = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);

export function parseBrandingRecord(value: unknown): BrandingRecord | null {
  if (!isRecord(value) || value.schema !== 1) return null;
  const revision = typeof value.revision === 'number' && Number.isInteger(value.revision) && value.revision >= 0 ? value.revision : 0;
  return {
    schema: 1,
    draft: parseBrandKit(value.draft),
    published: parseBrandKit(value.published),
    revision,
    publishedAt: isoOrNull(value.publishedAt),
    draftSavedAt: isoOrNull(value.draftSavedAt),
  };
}
