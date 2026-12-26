// Pruebas de chunks-huerfanos.mjs y de su uso en build-seguro.mjs (G-696). Se ejecutan con `node --test`.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { orphanChunks } from './chunks-huerfanos.mjs';

const roots = [];
after(() => { for (const root of roots) rmSync(root, { recursive: true, force: true }); });

const CSP = "default-src 'self'; script-src 'self'; style-src 'self'";

/** Crea `<app>/dist` con un index.html que carga la entrada y los ficheros de `assets` indicados. */
function fakeApp(assets) {
  const app = mkdtempSync(join(tmpdir(), 'g696-'));
  roots.push(app);
  mkdirSync(join(app, 'dist/assets'), { recursive: true });
  writeFileSync(join(app, 'dist/index.html'), [
    `<meta http-equiv="Content-Security-Policy" content="${CSP}">`,
    '<script type="module" crossorigin src="/assets/index-Aa11Bb22.js"></script>',
    '<link rel="modulepreload" crossorigin href="/assets/jsx-runtime-Cc33Dd44.js">',
    '<link rel="stylesheet" crossorigin href="/assets/index-Ee55Ff66.css">',
  ].join('\n'));
  for (const [name, content] of Object.entries(assets)) writeFileSync(join(app, 'dist/assets', name), content);
  return app;
}

const reachable = {
  'index-Aa11Bb22.js': 'import{j}from"./jsx-runtime-Cc33Dd44.js";const m=()=>import("./Page-Gg77Hh88.js");'
    + 'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/Lazy-Ii99Jj00.js"])))=>i.map(i=>d[i]);',
  'jsx-runtime-Cc33Dd44.js': 'export const j=1;',
  'Page-Gg77Hh88.js': 'import"./Shared-Kk11Ll22.js";export default 1;',
  'Lazy-Ii99Jj00.js': 'export default 2;',
  'Shared-Kk11Ll22.js': 'export const s=3;',
  'index-Ee55Ff66.css': '@font-face{src:url(/assets/inter-Mm33Nn44.woff2)}',
  'inter-Mm33Nn44.woff2': 'binario',
};

test('sin huérfanos cuando todo chunk se alcanza por import estático, import() o __vite__mapDeps', () => {
  assert.deepEqual(orphanChunks(join(fakeApp(reachable), 'dist')), []);
});

test('detecta el chunk de un import() eliminado y lo que solo él importa', () => {
  const app = fakeApp({
    ...reachable,
    // Lo que deja Rolldown con `MOCK_ACCESS_ENABLED ? lazy(() => import(...)) : null`: el chunk existe, nadie lo cita.
    'AccessPrototypeHost-Oo55Pp66.js': 'import{j}from"./jsx-runtime-Cc33Dd44.js";import"./access-data-Qq77Rr88.js";',
    'access-data-Qq77Rr88.js': 'export const people=[];',
  });
  assert.deepEqual(orphanChunks(join(app, 'dist')), ['assets/AccessPrototypeHost-Oo55Pp66.js', 'assets/access-data-Qq77Rr88.js']);
});

test('build-seguro.mjs falla con exit 1 y nombra el chunk huérfano', () => {
  const app = fakeApp({ ...reachable, 'Orphan-Ss99Tt00.js': 'export default 0;' });
  const run = spawnSync(process.execPath, [resolve(import.meta.dirname, 'build-seguro.mjs'), app], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(run.stderr, /G-696/);
  assert.match(run.stderr, /assets\/Orphan-Ss99Tt00\.js/);
});
