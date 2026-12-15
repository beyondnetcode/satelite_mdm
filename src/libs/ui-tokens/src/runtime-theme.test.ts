import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONTRAST_PAIRS,
  PLATFORM_SEED,
  PLATFORM_THEME,
  WCAG_AA_TEXT,
  compileTheme,
  contrastRatio,
  platformColors,
  scopedVariables,
  themeStyleSheet,
  type ThemeInput,
} from './runtime-theme.ts';

const generated = readFileSync(resolve(import.meta.dirname, 'colors.generated.css'), 'utf8');
/** Los valores del primer bloque (claro) de la hoja generada. */
const block = (text: string) => new Map([...text.matchAll(/(--md-sys-color-[a-z-]+): (#[0-9a-f]{6});/g)].map(([, name, value]) => [name, value]));
const lightBlock = block(generated.split('@media')[0] ?? '');
const darkBlock = block(generated.split(":root[data-theme='dark']")[1] ?? '');

const withSeeds = (seeds: Partial<ThemeInput['seeds']>, rest: Partial<ThemeInput> = {}): ThemeInput => ({
  ...PLATFORM_THEME,
  ...rest,
  seeds: { ...PLATFORM_THEME.seeds, ...seeds },
});

describe('tema en tiempo de ejecución (white labeling, D-054)', () => {
  it('con el tema de la plataforma no redefine nada: rige la hoja de estilos', () => {
    const theme = compileTheme(PLATFORM_THEME);
    expect(theme).toEqual({ common: {}, light: {}, dark: {} });
    expect(themeStyleSheet(theme)).toBe('');
  });

  it('con la semilla de la plataforma calcula exactamente los roles de la hoja generada (mismo algoritmo)', () => {
    const { light } = compileTheme(withSeeds({ primary: PLATFORM_SEED }));
    for (const [name, value] of Object.entries(light)) expect(value, name).toBe(lightBlock.get(name));
    expect(Object.keys(light)).toHaveLength(35);
    expect(platformColors().light['--md-sys-color-primary']).toBe(lightBlock.get('--md-sys-color-primary'));
  });

  it('los colores de la plataforma de cada esquema son exactamente los de la hoja generada (para la vista previa)', () => {
    const platform = platformColors();
    expect(Object.fromEntries(lightBlock)).toEqual(platform.light);
    expect(Object.fromEntries(darkBlock)).toEqual(platform.dark);
  });

  it('una semilla propia cambia los roles en claro y oscuro y conserva el contraste AA de cada par', () => {
    const theme = compileTheme(withSeeds({ primary: '#b3261e', neutral: '#5d5f5f', brand: '#ffd400' }));
    expect(theme.light['--md-sys-color-primary']).not.toBe(lightBlock.get('--md-sys-color-primary'));
    for (const scheme of ['light', 'dark'] as const) {
      const vars = scopedVariables(theme, scheme, platformColors());
      for (const [background, foreground] of CONTRAST_PAIRS) {
        const ratio = contrastRatio(vars[`--md-sys-color-${background}`] ?? '', vars[`--md-sys-color-${foreground}`] ?? '');
        expect(ratio, `${scheme}: ${background}/${foreground}`).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
      }
    }
  });

  it('una semilla a medio escribir no rompe nada: se ignora', () => {
    expect(compileTheme(withSeeds({ primary: '#b32', brand: '' }))).toEqual({ common: {}, light: {}, dark: {} });
  });

  it('la marca clara lleva texto oscuro; la oscura, blanco', () => {
    expect(compileTheme(withSeeds({ brand: '#ffd400' })).common['--md-sys-color-on-brand']).not.toBe('#ffffff');
    expect(compileTheme(withSeeds({ brand: '#0b2545' })).common['--md-sys-color-on-brand']).toBe('#ffffff');
  });

  it('el estilo fiel respeta el croma de la semilla; el tonal lo suaviza', () => {
    const vivid = '#e4002b';
    const tonal = compileTheme(withSeeds({ primary: vivid })).light['--md-sys-color-primary'] ?? '';
    const fidelity = compileTheme(withSeeds({ primary: vivid }, { style: 'fidelity' })).light['--md-sys-color-primary'] ?? '';
    const saturation = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
      return Math.max(r ?? 0, g ?? 0, b ?? 0) - Math.min(r ?? 0, g ?? 0, b ?? 0);
    };
    expect(saturation(fidelity)).toBeGreaterThan(saturation(tonal));
  });

  it('el contraste alto separa más el texto del fondo', () => {
    const ratio = (input: ThemeInput) => {
      const { light } = compileTheme(input);
      return contrastRatio(light['--md-sys-color-surface'] ?? '', light['--md-sys-color-on-surface-variant'] ?? '');
    };
    expect(ratio(withSeeds({}, { contrast: 'high' }))).toBeGreaterThan(ratio(withSeeds({ primary: PLATFORM_SEED })));
  });

  it('esquinas, forma de botón y tipografía se redefinen como variables, sin tocar los componentes', () => {
    const theme = compileTheme({ ...PLATFORM_THEME, corners: 'square', buttonShape: 'rounded', typeface: 'serif' });
    expect(theme.common).toMatchObject({
      '--md-sys-shape-corner-md': '0.125rem',
      '--md-comp-button-shape': 'var(--md-sys-shape-corner-md)',
    });
    expect(theme.common['--md-sys-typeface-plain']).toMatch(/serif$/u);
    expect(compileTheme({ ...PLATFORM_THEME, typeface: 'custom', customFamily: 'Corporativa' }).common['--md-sys-typeface-plain']).toMatch(/^'Corporativa', /u);
  });

  it('la hoja usa los selectores de la plataforma y repite lo común en cada esquema', () => {
    const css = themeStyleSheet(compileTheme(withSeeds({ brand: '#0b2545' }, { corners: 'rounded' })));
    expect(css).toContain(":root,\n:root[data-theme='light'] {");
    expect(css).toContain(":root:not([data-theme='light'])");
    expect(css).toContain(":root[data-theme='dark'] {");
    expect(css.match(/--md-sys-color-brand: #0b2545;/g)).toHaveLength(3);
  });

  it('calcula la relación de contraste de WCAG', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
  });
});
