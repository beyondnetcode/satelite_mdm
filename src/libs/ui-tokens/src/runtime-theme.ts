import {
  DynamicScheme,
  Hct,
  MaterialDynamicColors,
  SchemeTonalSpot,
  SchemeVibrant,
  TonalPalette,
  Variant,
  argbFromHex,
  hexFromArgb,
} from '@material/material-color-utilities';

/**
 * Tema EN TIEMPO DE EJECUCIÓN para la marca de cada tenant (white labeling, D-054). Los componentes no cambian: siguen leyendo
 * los alias `--md-sys-*` y `--md-comp-*`; aquí se calculan los valores que el tenant redefine y se entregan como variables CSS.
 *
 * Los roles de color NO se escriben a mano: salen de las semillas con el mismo algoritmo de M3 que genera la hoja de estilos
 * (`scripts/build-tokens.mjs`, D-023). Así cada par «color / sobre-color» conserva el contraste de la plataforma (WCAG 1.4.3)
 * aunque el tenant elija colores propios. Una semilla `null` no redefine nada: rige la de la hoja de estilos.
 *
 * Es el ÚNICO lugar fuera de los generados donde viven valores crudos de color y forma (higiene de tokens, UI-16).
 */

/** La semilla de la plataforma: el acento de la guía Doukast Code (D-055), en la variante Vibrant de M3. */
export const PLATFORM_SEED = '#185edf';

/** Colores semilla del tenant (`#rrggbb`). `null`: el de la plataforma. */
export interface ThemeSeeds {
  /** Acciones principales, enlaces, selección. Si las demás son `null`, se derivan de esta. */
  readonly primary: string | null;
  /** Acciones de apoyo, chips, anillo de foco. */
  readonly secondary: string | null;
  /** Acento (`tertiary`): reservado en los componentes (UI-SIL-001 §3.2); se publica para usos futuros. */
  readonly tertiary: string | null;
  /** Fondos, superficies y textos. */
  readonly neutral: string | null;
  /** Bordes, variantes de superficie y textos secundarios. */
  readonly neutralVariant: string | null;
  readonly error: string | null;
  readonly success: string | null;
  readonly warning: string | null;
  /** Color de marca fijo (barra de la marca, iniciales), igual en claro y oscuro (anexo A1 §11.4). */
  readonly brand: string | null;
}

/** `tonal`: la variante suave de M3 (TonalSpot) para las semillas del tenant; la plataforma usa Vibrant con la paleta Doukast (D-055). `fidelity`: respeta el croma de cada semilla (colores corporativos). */
export type PaletteStyle = 'tonal' | 'fidelity';
/** Nivel de contraste de M3: estándar, medio o alto (accesibilidad reforzada). */
export type ContrastLevel = 'standard' | 'medium' | 'high';
/** Escala de esquinas de los contenedores. `standard`: la de la plataforma. */
export type CornerScale = 'square' | 'soft' | 'standard' | 'rounded';
/** Forma de los botones. `pill`: la de la plataforma. */
export type ButtonShape = 'pill' | 'rounded' | 'square';
/** Familia tipográfica. Ninguna se descarga de un CDN (ADR-0165 §2.8): la de marca va autoalojada, las demás son del sistema. */
export type TypefaceId = 'brand' | 'system-sans' | 'humanist' | 'serif' | 'custom';

export interface ThemeInput {
  readonly seeds: ThemeSeeds;
  readonly style: PaletteStyle;
  readonly contrast: ContrastLevel;
  readonly typeface: TypefaceId;
  /** Nombre de la familia propia (`@font-face`) cuando `typeface` es `custom`. */
  readonly customFamily: string | null;
  readonly corners: CornerScale;
  readonly buttonShape: ButtonShape;
}

export type CssVariables = Readonly<Record<`--${string}`, string>>;

/** Variables redefinidas: las comunes a ambos esquemas y las de cada esquema. Vacías: rige la hoja de estilos. */
export interface CompiledTheme {
  readonly common: CssVariables;
  readonly light: CssVariables;
  readonly dark: CssVariables;
}

export const NO_SEEDS: ThemeSeeds = {
  primary: null,
  secondary: null,
  tertiary: null,
  neutral: null,
  neutralVariant: null,
  error: null,
  success: null,
  warning: null,
  brand: null,
};

export const PLATFORM_THEME: ThemeInput = {
  seeds: NO_SEEDS,
  style: 'tonal',
  contrast: 'standard',
  typeface: 'brand',
  customFamily: null,
  corners: 'standard',
  buttonShape: 'pill',
};

const CONTRAST: Readonly<Record<ContrastLevel, number>> = { standard: 0, medium: 0.5, high: 1 };

/** Pilas tipográficas. `brand` es la autoalojada de la plataforma; las demás no descargan nada. */
export const TYPEFACE_STACKS: Readonly<Record<Exclude<TypefaceId, 'custom'>, string>> = {
  brand: "'Inter Variable', ui-sans-serif, system-ui, sans-serif",
  'system-sans': "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
  humanist: "Seravek, 'Gill Sans Nova', Ubuntu, Calibri, 'DejaVu Sans', source-sans-pro, sans-serif",
  serif: "Charter, 'Bitstream Charter', 'Sitka Text', Cambria, Georgia, serif",
};

const CORNERS: Readonly<Record<CornerScale, readonly [string, string, string, string, string, string]>> = {
  // xs, sm, md, lg, xl, y el de los contenedores grandes; `full` no cambia (avatares, chips e indicadores son círculos).
  square: ['0', '0', '0.125rem', '0.25rem', '0.25rem', '0.25rem'],
  soft: ['0.125rem', '0.25rem', '0.375rem', '0.5rem', '0.75rem', '0.75rem'],
  standard: ['0.25rem', '0.5rem', '0.75rem', '1rem', '1.75rem', '1.75rem'],
  rounded: ['0.5rem', '0.75rem', '1rem', '1.5rem', '2rem', '2rem'],
};

const BUTTON_SHAPE: Readonly<Record<ButtonShape, string>> = {
  pill: 'var(--md-sys-shape-corner-full)',
  rounded: 'var(--md-sys-shape-corner-md)',
  square: 'var(--md-sys-shape-corner-xs)',
};

/** Roles de M3 que la hoja de estilos declara (los mismos que verifica `build-tokens.mjs`). */
const ROLES = [
  'primary', 'onPrimary', 'primaryContainer', 'onPrimaryContainer',
  'secondary', 'onSecondary', 'secondaryContainer', 'onSecondaryContainer',
  'tertiary', 'onTertiary', 'tertiaryContainer', 'onTertiaryContainer',
  'error', 'onError', 'errorContainer', 'onErrorContainer',
  'surface', 'onSurface', 'surfaceVariant', 'onSurfaceVariant', 'surfaceDim', 'surfaceBright',
  'surfaceContainerLowest', 'surfaceContainerLow', 'surfaceContainer', 'surfaceContainerHigh', 'surfaceContainerHighest',
  'outline', 'outlineVariant', 'inverseSurface', 'inverseOnSurface', 'inversePrimary', 'scrim', 'shadow', 'surfaceTint',
] as const;

const HEX = /^#[0-9a-f]{6}$/iu;
export const isHexColor = (value: string): boolean => HEX.test(value);

const kebab = (name: string) => name.replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);
const colorVar = (role: string): `--${string}` => `--md-sys-color-${kebab(role)}`;

function paletteOf(seed: string, style: PaletteStyle, role: 'primary' | 'secondary' | 'tertiary' | 'neutral' | 'neutralVariant'): TonalPalette {
  const hct = Hct.fromInt(argbFromHex(seed));
  if (style === 'fidelity') return TonalPalette.fromInt(argbFromHex(seed));
  // Croma de la variante TonalSpot de M3 para cada paleta: conserva el tono de la semilla y suaviza su intensidad.
  const chroma = { primary: 36, secondary: 16, tertiary: 24, neutral: 6, neutralVariant: 8 }[role];
  return TonalPalette.fromHueAndChroma(hct.hue, chroma);
}

function schemeOf(input: ThemeInput, isDark: boolean): DynamicScheme {
  const { seeds, style } = input;
  const contrastLevel = CONTRAST[input.contrast];
  const source = Hct.fromInt(argbFromHex(seeds.primary ?? PLATFORM_SEED));
  const base = new SchemeTonalSpot(source, isDark, contrastLevel);
  const own = (seed: string | null, role: Parameters<typeof paletteOf>[2], fallback: TonalPalette) =>
    seed === null ? fallback : paletteOf(seed, style, role);
  return new DynamicScheme({
    sourceColorHct: source,
    variant: Variant.TONAL_SPOT,
    contrastLevel,
    isDark,
    primaryPalette: style === 'fidelity' && seeds.primary !== null ? paletteOf(seeds.primary, style, 'primary') : base.primaryPalette,
    secondaryPalette: own(seeds.secondary, 'secondary', base.secondaryPalette),
    tertiaryPalette: own(seeds.tertiary, 'tertiary', base.tertiaryPalette),
    neutralPalette: own(seeds.neutral, 'neutral', base.neutralPalette),
    neutralVariantPalette: own(seeds.neutralVariant, 'neutralVariant', base.neutralVariantPalette),
    errorPalette: seeds.error === null ? base.errorPalette : TonalPalette.fromInt(argbFromHex(seeds.error)),
  });
}

/** Si el tenant redefine algún rol de M3 (semilla o estilo o contraste): entonces se emite el esquema completo. */
const M3_SEEDS = ['primary', 'secondary', 'tertiary', 'neutral', 'neutralVariant', 'error'] as const;
function changesScheme({ seeds, style, contrast }: ThemeInput): boolean {
  return M3_SEEDS.some((seed) => seeds[seed] !== null) || style !== 'tonal' || contrast !== 'standard';
}

/** Color personalizado (success, warning): tonos 40/100/90/10 en claro y 80/20/30/90 en oscuro, como en la hoja de estilos. */
function customColor(name: 'success' | 'warning', seed: string, isDark: boolean): Record<`--${string}`, string> {
  const palette = TonalPalette.fromInt(argbFromHex(seed));
  const [main, on, container, onContainer] = isDark ? [80, 20, 30, 90] : [40, 100, 90, 10];
  return {
    [`--md-sys-color-${name}`]: hexFromArgb(palette.tone(main)),
    [`--md-sys-color-on-${name}`]: hexFromArgb(palette.tone(on)),
    [`--md-sys-color-${name}-container`]: hexFromArgb(palette.tone(container)),
    [`--md-sys-color-on-${name}-container`]: hexFromArgb(palette.tone(onContainer)),
  };
}

function schemeColors(input: ThemeInput, isDark: boolean): CssVariables {
  const colors: Record<`--${string}`, string> = {};
  if (changesScheme(input)) {
    const scheme = schemeOf(input, isDark);
    for (const role of ROLES) colors[colorVar(role)] = hexFromArgb(MaterialDynamicColors[role].getArgb(scheme));
  }
  if (input.seeds.success !== null) Object.assign(colors, customColor('success', input.seeds.success, isDark));
  if (input.seeds.warning !== null) Object.assign(colors, customColor('warning', input.seeds.warning, isDark));
  return colors;
}

const WHITE = '#ffffff';

/** Marca fija: el sobre-color (blanco o casi negro) que más contraste dé, y la variante clara u oscura de la misma familia. */
function brandColors(brand: string): CssVariables {
  const palette = TonalPalette.fromInt(argbFromHex(brand));
  const dark = hexFromArgb(palette.tone(10));
  const onWhite = contrastRatio(brand, WHITE) >= contrastRatio(brand, dark);
  return {
    '--md-sys-color-brand': brand.toLowerCase(),
    '--md-sys-color-on-brand': onWhite ? WHITE : dark,
    '--md-sys-color-on-brand-variant': hexFromArgb(palette.tone(onWhite ? 90 : 30)),
  };
}

function shapeVariables(input: ThemeInput): CssVariables {
  const shapes: Record<`--${string}`, string> = {};
  if (input.corners !== 'standard') {
    const [xs, sm, md, lg, xl] = CORNERS[input.corners];
    Object.assign(shapes, {
      '--md-sys-shape-corner-xs': xs,
      '--md-sys-shape-corner-sm': sm,
      '--md-sys-shape-corner-md': md,
      '--md-sys-shape-corner-lg': lg,
      '--md-sys-shape-corner-xl': xl,
    });
  }
  if (input.buttonShape !== 'pill') shapes['--md-comp-button-shape'] = BUTTON_SHAPE[input.buttonShape];
  return shapes;
}

function typefaceVariables(input: ThemeInput): CssVariables {
  if (input.typeface === 'brand') return {};
  if (input.typeface === 'custom') {
    if (input.customFamily === null) return {};
    return { '--md-sys-typeface-plain': `'${input.customFamily}', ${TYPEFACE_STACKS['system-sans']}` };
  }
  return { '--md-sys-typeface-plain': TYPEFACE_STACKS[input.typeface] };
}

/** Una semilla que no es `#rrggbb` (p. ej. mientras se escribe) no redefine nada: rige la de la plataforma. */
function sanitized(input: ThemeInput): ThemeInput {
  const valid = (seed: string | null) => (seed !== null && isHexColor(seed) ? seed : null);
  const { primary, secondary, tertiary, neutral, neutralVariant, error, success, warning, brand } = input.seeds;
  return {
    ...input,
    seeds: {
      primary: valid(primary),
      secondary: valid(secondary),
      tertiary: valid(tertiary),
      neutral: valid(neutral),
      neutralVariant: valid(neutralVariant),
      error: valid(error),
      success: valid(success),
      warning: valid(warning),
      brand: valid(brand),
    },
  };
}

/** Las variables que el tenant redefine. Con el tema de la plataforma, todas vacías. */
export function compileTheme(raw: ThemeInput): CompiledTheme {
  const input = sanitized(raw);
  const common = {
    ...(input.seeds.brand === null ? {} : brandColors(input.seeds.brand)),
    ...shapeVariables(input),
    ...typefaceVariables(input),
  };
  return { common, light: schemeColors(input, false), dark: schemeColors(input, true) };
}

const declarations = (variables: CssVariables, indent: string) =>
  Object.entries(variables)
    .map(([name, value]) => `${indent}${name}: ${value};`)
    .join('\n');

/**
 * La hoja que redefine el tema en el documento, con los mismos selectores que `colors.generated.css` (claro, oscuro por el
 * sistema y oscuro explícito). Va después de la hoja de la plataforma: a igual especificidad, gana.
 */
export function themeStyleSheet(theme: CompiledTheme): string {
  // Lo común va en cada bloque: `:root[data-theme='light']` pesa más que `:root` y, si no, la marca de la plataforma ganaría.
  const light = { ...theme.common, ...theme.light };
  const dark = { ...theme.common, ...theme.dark };
  if (Object.keys(light).length === 0) return '';
  return [
    `:root,\n:root[data-theme='light'] {\n${declarations(light, '  ')}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme='light']) {\n${declarations(dark, '    ')}\n  }\n}`,
    `:root[data-theme='dark'] {\n${declarations(dark, '  ')}\n}`,
  ].join('\n\n');
}

/**
 * Las variables de un esquema para un contenedor (la vista previa de Studio): las variables CSS se heredan, así que los
 * componentes reales de dentro se pintan con la marca del borrador sin tocar el resto de la página.
 */
export function scopedVariables(theme: CompiledTheme, scheme: 'light' | 'dark', platform: { readonly light: CssVariables; readonly dark: CssVariables }): CssVariables {
  return { ...platform[scheme], ...theme.common, ...theme[scheme] };
}

/**
 * Los roles de color de la plataforma en cada esquema, calculados con el mismo algoritmo que la hoja de estilos: la vista
 * previa los necesita para mostrar un esquema distinto del de la página (oscuro dentro de una página clara).
 */
export function platformColors(): { readonly light: CssVariables; readonly dark: CssVariables } {
  const full = (isDark: boolean): CssVariables => {
    const scheme = new SchemeVibrant(Hct.fromInt(argbFromHex(PLATFORM_SEED)), isDark, 0);
    return {
      ...Object.fromEntries(ROLES.map((role) => [colorVar(role), hexFromArgb(MaterialDynamicColors[role].getArgb(scheme))])),
      ...DOUKAST_ROLES[isDark ? 'dark' : 'light'],
      ...platformCustomColors(isDark),
    };
  };
  return { light: full(false), dark: full(true) };
}

/**
 * Roles que la guía Doukast Code fija con un valor literal (D-055), como los declara `tokens/alias/color.*.json`: mandan
 * sobre la rampa de M3 en la hoja de la plataforma. Una prueba los compara con la hoja generada. Cuando el tenant
 * redefine el esquema, sus roles salen de sus semillas y estos dejan de aplicarse.
 */
const DOUKAST_ROLES: Readonly<Record<'light' | 'dark', CssVariables>> = {
  light: {
    '--md-sys-color-primary': '#185edf',
    '--md-sys-color-surface-container-lowest': '#ffffff',
    '--md-sys-color-on-primary': '#ffffff',
    '--md-sys-color-surface-tint': '#185edf',
    '--md-sys-color-surface': '#f6f9fe',
    '--md-sys-color-surface-dim': '#e3eaf5',
    '--md-sys-color-surface-bright': '#ffffff',
    '--md-sys-color-surface-container-low': '#ffffff',
    '--md-sys-color-surface-container': '#f0f5ff',
    '--md-sys-color-surface-container-high': '#e8effb',
    '--md-sys-color-surface-container-highest': '#dce6f4',
    '--md-sys-color-on-surface': '#13223d',
    '--md-sys-color-on-surface-variant': '#536683',
    '--md-sys-color-outline-variant': '#dce6f4',
    '--md-sys-color-inverse-surface': '#13223d',
    '--md-sys-color-inverse-on-surface': '#f0f5ff',
    '--md-sys-color-inverse-primary': '#7daeff',
  },
  dark: {
    '--md-sys-color-primary': '#7daeff',
    '--md-sys-color-on-primary': '#0d1628',
    '--md-sys-color-primary-container': '#144fbf',
    '--md-sys-color-on-primary-container': '#ffffff',
    '--md-sys-color-surface-tint': '#7daeff',
    '--md-sys-color-surface': '#0d1628',
    '--md-sys-color-surface-dim': '#0d1628',
    '--md-sys-color-surface-bright': '#1b3050',
    '--md-sys-color-surface-container-lowest': '#0a1222',
    '--md-sys-color-surface-container-low': '#15243c',
    '--md-sys-color-surface-container': '#1b3050',
    '--md-sys-color-surface-container-high': '#243b5a',
    '--md-sys-color-surface-container-highest': '#304562',
    '--md-sys-color-on-surface': '#f0f5ff',
    '--md-sys-color-on-surface-variant': '#b8cae6',
    '--md-sys-color-outline-variant': '#304562',
    '--md-sys-color-inverse-surface': '#f0f5ff',
    '--md-sys-color-inverse-on-surface': '#13223d',
    '--md-sys-color-inverse-primary': '#185edf',
  },
};

/**
 * Los colores que no son roles de M3, como los declara `tokens/alias/color.*.json`: `success` (tono 142, croma 36), `warning`
 * (provisional de ADR-0228 §2.6) y la marca fija. Una prueba los compara con la hoja generada.
 */
function platformCustomColors(isDark: boolean): CssVariables {
  const success = TonalPalette.fromHueAndChroma(142, 36);
  const [main, on, container, onContainer] = isDark ? [80, 20, 30, 90] : [40, 100, 90, 10];
  const warning = isDark ? ['#ffb94e', '#452b00', '#624000', '#ffddb2'] : ['#825500', '#ffffff', '#ffddb2', '#291800'];
  return {
    '--md-sys-color-success': hexFromArgb(success.tone(main)),
    '--md-sys-color-on-success': hexFromArgb(success.tone(on)),
    '--md-sys-color-success-container': hexFromArgb(success.tone(container)),
    '--md-sys-color-on-success-container': hexFromArgb(success.tone(onContainer)),
    '--md-sys-color-warning': warning[0] ?? '',
    '--md-sys-color-on-warning': warning[1] ?? '',
    '--md-sys-color-warning-container': warning[2] ?? '',
    '--md-sys-color-on-warning-container': warning[3] ?? '',
    // Panel de marca y dorado titular de la guía Doukast (D-055), iguales en claro y oscuro.
    '--md-sys-color-brand': '#14233d',
    '--md-sys-color-on-brand': '#ffffff',
    '--md-sys-color-on-brand-variant': '#b8cae6',
    '--md-sys-color-highlight': '#e2c58a',
  };
}

/** Pares que la vista previa comprueba (texto sobre fondo), con el mínimo de WCAG 1.4.3 para texto normal. */
export const CONTRAST_PAIRS = [
  ['primary', 'on-primary'],
  ['secondary-container', 'on-secondary-container'],
  ['surface', 'on-surface'],
  ['surface', 'on-surface-variant'],
  ['error', 'on-error'],
  ['brand', 'on-brand'],
] as const;
export const WCAG_AA_TEXT = 4.5;

function luminance(hex: string): number {
  const channel = (index: number) => {
    const value = Number.parseInt(hex.slice(index, index + 2), 16) / 255;
    return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** Relación de contraste WCAG entre dos `#rrggbb` (1 a 21). */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}
