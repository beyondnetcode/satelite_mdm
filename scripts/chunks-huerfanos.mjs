/**
 * Chunks de JavaScript de un build de Vite que nadie alcanza desde `index.html` (G-696).
 *
 * Rolldown emite el chunk de un `lazy(() => import(...))` aunque la condición que lo guarda sea una constante importada
 * que vale `false` en producción: elimina la llamada a `import()` pero deja el chunk en `dist/`, con todo lo que lleva
 * dentro. Un chunk así es inalcanzable, pero se sirve. Esta función recorre el grafo desde `index.html` (sus `<script
 * src>` y `<link href>`) siguiendo cada nombre de fichero de `dist/` que aparece en un fichero ya alcanzado (imports
 * estáticos, `import()` y la tabla `__vite__mapDeps`), y devuelve los `.js` a los que no se llega.
 *
 * Los nombres llevan hash, así que buscarlos como texto no da falsos positivos; un chunk citado solo desde código
 * muerto que sí se conservó cuenta como alcanzado (no lo resuelve esta comprobación, sino las marcas de build-seguro).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join, relative } from 'node:path';

const listFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? listFiles(path) : [path];
});

/** @param {string} dist directorio del build; @returns {string[]} rutas relativas a `dist` de los chunks huérfanos */
export function orphanChunks(dist) {
  const all = listFiles(dist);
  const byName = new Map(all.map((path) => [basename(path), path]));
  const textual = (path) => /\.(js|mjs|html|css)$/.test(path);
  const reached = new Set([join(dist, 'index.html')]);
  const pending = [join(dist, 'index.html')];
  while (pending.length > 0) {
    const text = readFileSync(pending.pop(), 'utf8');
    for (const [name, path] of byName) {
      if (reached.has(path) || !text.includes(name)) continue;
      reached.add(path);
      if (textual(path)) pending.push(path);
    }
  }
  return all.filter((path) => /\.m?js$/.test(path) && !reached.has(path)).map((path) => relative(dist, path)).sort();
}
