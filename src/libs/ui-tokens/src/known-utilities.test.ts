import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { __unstable__loadDesignSystem } from 'tailwindcss';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Ninguna utilidad de Tailwind que no exista (G-360). Tailwind v4 ignora sin avisar una clase que su tema no genera:
 * `shadow-nivel-2` (el token es `shadow-level-2`) dejó un menú sin elevación, `rounded-small` dejó cajas sin redondeo
 * (G-661) y `sm:` no existe porque `theme-reset.css` borra los puntos de corte de Tailwind (los de M3 son `medium:`,
 * `expanded:`…). Ni el lint, ni el typecheck, ni axe lo ven. Esta prueba carga el sistema de diseño de Tailwind con la
 * hoja real de `mdm-web` (que importa `theme.css`) y le pide el CSS de cada clase escrita en los componentes: si una
 * clase con forma de utilidad no produce CSS, falla.
 *
 * Qué cuenta como clase: los tokens de un literal de texto que va tras `className=`, o de un literal con dos tokens o
 * más donde al menos uno es una utilidad válida (las listas de clases de `joinClasses`, de las variantes de `Button` o
 * de `TABLE_STYLES`). Qué cuenta como «forma de utilidad»: un token cuya base (sin variantes) empieza por la raíz de una
 * utilidad del tema seguida de `-`, o un token cuya base es válida pero su variante no. Así los textos de la interfaz,
 * los identificadores y los nombres de eventos no se confunden con clases.
 */
const SRC = resolve(import.meta.dirname, '../../..');
const ROOTS = ['libs', 'apps/mdm-web/src'];
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist']);
const STYLESHEET = join(SRC, 'apps/mdm-web/src/styles.css');
const require = createRequire(join(SRC, 'package.json'));

function sources(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_FOLDERS.has(entry.name)) found.push(...sources(join(folder, entry.name)));
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|d)\.tsx?$/.test(entry.name)) {
      found.push(join(folder, entry.name));
    }
  }
  return found;
}

/** El código sin comentarios: un comentario puede citar una clase errónea para explicar por qué no se usa. */
function code(file: string): string {
  return readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n');
}

/** Resuelve los `@import` de la hoja como lo hace `@tailwindcss/vite`: rutas relativas o paquetes de `node_modules`. */
function loadStylesheet(id: string, base: string): Promise<{ path: string; base: string; content: string }> {
  const path = id.startsWith('.') ? resolve(base, id) : require.resolve(id === 'tailwindcss' ? 'tailwindcss/index.css' : id);
  return Promise.resolve({ path, base: dirname(path), content: readFileSync(path, 'utf8') });
}

interface Detector {
  /** Los tokens con forma de utilidad que Tailwind no genera, dentro de un fragmento de código. */
  unknownIn(source: string): string[];
  /** El CSS que Tailwind genera para una clase, o `null` si no la genera. */
  cssOf(token: string): string | null;
}

async function loadDetector(): Promise<Detector> {
  const base = dirname(STYLESHEET);
  const system = await __unstable__loadDesignSystem(readFileSync(STYLESHEET, 'utf8'), { base, loadStylesheet });
  const roots = new Set(system.getClassList().map(([name]) => name.replace(/^-/, '').split('-')[0]));
  const cache = new Map<string, boolean>();
  const known = (token: string): boolean => {
    let value = cache.get(token);
    if (value === undefined) {
      value = system.candidatesToCss([token])[0] !== null;
      cache.set(token, value);
    }
    return value;
  };
  /** La utilidad sin variantes: lo que sigue al último `:` fuera de corchetes y paréntesis, sin `!` ni `-` inicial. */
  const utilityOf = (token: string): string => {
    let depth = 0;
    let cut = 0;
    for (let index = 0; index < token.length; index++) {
      const char = token[index];
      if (char === '[' || char === '(') depth++;
      else if (char === ']' || char === ')') depth--;
      else if (char === ':' && depth === 0) cut = index + 1;
    }
    return token.slice(cut);
  };
  const looksLikeUtility = (token: string): boolean => {
    const utility = utilityOf(token);
    if (utility !== token && known(utility)) return true;
    const bare = utility.replace(/^!|!$/g, '').replace(/^-/, '');
    return bare.includes('-') && roots.has(bare.split('-')[0] ?? '');
  };
  return {
    cssOf: (token) => system.candidatesToCss([token])[0] ?? null,
    unknownIn(source) {
      const found: string[] = [];
      for (const match of source.matchAll(/(className=)?(?:'([^'\\\n]*)'|"([^"\\\n]*)"|`([^`\\]*)`)/g)) {
        const text = (match[2] ?? match[3] ?? match[4] ?? '').replace(/\$\{[^}]*\}/g, ' ');
        const tokens = text.split(/\s+/).filter(Boolean);
        const isClassList = match[1] !== undefined || (tokens.length >= 2 && tokens.some(known));
        if (isClassList) found.push(...tokens.filter((token) => !known(token) && looksLikeUtility(token)));
      }
      return found;
    },
  };
}

let detector: Detector;

beforeAll(async () => {
  detector = await loadDetector();
});

describe('el detector de utilidades inexistentes', () => {
  it('reconoce los errores que llegaron a pantalla sin que nadie los viera', () => {
    expect(detector.unknownIn(`<div className="absolute z-10 rounded-md shadow-nivel-2" />`)).toEqual(['shadow-nivel-2']);
    expect(detector.unknownIn(`const box = 'flex gap-2 rounded-small';`)).toEqual(['rounded-small']);
    expect(detector.unknownIn(`<dl className="grid gap-4 sm:grid-cols-2" />`)).toEqual(['sm:grid-cols-2']);
    expect(detector.unknownIn(`<p className="hover:bg-surface-nope" />`)).toEqual(['hover:bg-surface-nope']);
  });

  it('acepta las utilidades del tema, las propias de `theme.css`, los modificadores y las variables', () => {
    const valid = `<div className="grid gap-4 medium:grid-cols-2 shadow-level-2 rounded-md bg-primary/8 state-layer target-48 w-(--mdm-establishment-list-width) group" />`;
    expect(detector.unknownIn(valid)).toEqual([]);
  });

  it('`state-layer-indicator` pinta en el indicador los estados y el anillo de foco del enlace que lo contiene (G-601)', () => {
    // Tailwind devuelve la regla anidada (`&` es el indicador); el anidamiento lo aplana Lightning CSS al compilar.
    const css = (detector.cssOf('state-layer-indicator') ?? '').replace(/\s+/g, ' ');
    expect(css).toContain(':where(a, button):has(> &):focus-visible { outline: none; }');
    expect(css).toContain(':where(a, button):focus-visible > & { outline: var(--md-comp-focus-ring-width) solid var(--md-sys-color-secondary); outline-offset: var(--md-comp-focus-ring-offset); }');
    expect(css).toContain(':where(a, button):hover > &::before { opacity: var(--md-sys-state-hover-state-layer-opacity); }');
    expect(css).toContain(':where(a, button):focus-visible > &::before { opacity: var(--md-sys-state-focus-state-layer-opacity); }');
    expect(css).toContain(':where(a, button):active > &::before { opacity: var(--md-sys-state-pressed-state-layer-opacity); }');
  });

  it('no confunde textos, identificadores ni nombres de eventos con clases', () => {
    expect(detector.unknownIn(`const titulo = 'Tipos de contenedor'; const id = 'container-type'; emit('sil:field-edited');`)).toEqual([]);
  });
});

describe('utilidades de Tailwind en los componentes (G-360)', () => {
  const files = ROOTS.flatMap((root) => sources(join(SRC, root)));

  it('hay código que revisar', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('toda clase con forma de utilidad existe en el tema de Tailwind de mdm-web', () => {
    const offenders = files.flatMap((file) =>
      detector.unknownIn(code(file)).map((token) => `${relative(SRC, file).split(sep).join('/')}: ${token}`),
    );
    expect(offenders).toEqual([]);
  });
});
