#!/usr/bin/env node
/**
 * Comprueba en el build de producción de mdm-web dos controles de seguridad que solo se ven en `dist/`:
 *
 * 1. CSP servida (MDM-SEC-08, G-674): `dist/index.html` lleva la CSP en un `<meta http-equiv>` igual a la de
 *    `security-headers.ts`, sin `unsafe-inline` ni `unsafe-eval`, y no trae ningún `<script>` ni `<style>` en línea
 *    que esa política bloquearía.
 * 2. Sin acceso de prueba (MDM-SEC-03, G-669). Lee las personas ficticias de `src/session/mdm-test-users.ts` (la fuente,
 *    para no desfasarse) y busca el nombre completo de cada una, y el texto de la pantalla de acceso mock, en todo
 *    `dist/`. Se busca el nombre y no el usuario: los datos del origen mock (`@mdm/mock`) citan usuarios como autores
 *    de registros, y ese origen es otro asunto (`VITE_MDM_DATA_SOURCE`). Encontrar uno es fallar: el build
 * empaqueta personas que dejan entrar sin clave. Si existe el prototipo de niveles de acceso (`src/access-prototype/`,
 *    solo con el acceso simulado), busca también sus personas (`access-data.ts`) y el título de su panel.
 * 3. Sin chunks huérfanos (G-696): ningún `.js` de `dist/` queda sin alcanzar desde `index.html`. Es lo que deja un
 *    `lazy(() => import(...))` guardado por una constante importada que vale `false`: Rolldown quita la llamada pero
 *    emite el chunk, y así un acceso de prueba nuevo se colaría sin tocar ninguna de las marcas del punto 2.
 *
 * Uso: node scripts/build-seguro.mjs [directorio-de-la-app]   (por defecto src/apps/mdm-web)
 * Un build de demo hecho a propósito con VITE_MDM_MOCK_ACCESS=true se omite (lo dice y sale con 0).
 * Salida: 0 sin rastro; 1 si queda alguno o falta el build.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { orphanChunks } from './chunks-huerfanos.mjs';

const app = resolve(process.argv[2] ?? resolve(import.meta.dirname, '../src/apps/mdm-web'));
const dist = resolve(app, 'dist');
if (!existsSync(resolve(dist, 'index.html'))) {
  console.error(`No hay build en ${dist}: ejecuta antes el build de mdm-web.`);
  process.exit(1);
}

const html = readFileSync(resolve(dist, 'index.html'), 'utf8');
const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1]?.replaceAll('&#39;', "'").replaceAll('&quot;', '"');
const cspProblems = [];
if (csp === undefined) cspProblems.push('falta el <meta http-equiv="Content-Security-Policy">');
else {
  if (/unsafe-(inline|eval)/.test(csp)) cspProblems.push(`la CSP relaja la política: ${csp}`);
  if (!/script-src 'self'/.test(csp) || !/style-src 'self'/.test(csp)) cspProblems.push(`la CSP no fija script-src/style-src 'self': ${csp}`);
}
if (/<script(?![^>]*\bsrc=)[^>]*>/.test(html)) cspProblems.push('hay un <script> en línea en index.html');
if (/<style[\s>]/.test(html)) cspProblems.push('hay un <style> en línea en index.html');
if (cspProblems.length > 0) {
  console.error('El build de producción no sirve la CSP de ADR-0165 §2.2 (G-674):');
  for (const problem of cspProblems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log('OK  CSP en dist/index.html, sin unsafe-inline y sin script ni estilo en línea.');

const orphans = orphanChunks(dist);
if (orphans.length > 0) {
  console.error('El build de producción emite chunks que nadie alcanza desde index.html (G-696): un import() guardado por una');
  console.error('constante importada deja su chunk en dist/. Repite la condición con import.meta.env en el mismo sitio.');
  for (const orphan of orphans) console.error(`  ${orphan}`);
  process.exit(1);
}
console.log('OK  todos los chunks de dist/ se alcanzan desde index.html.');

if (process.env.VITE_MDM_MOCK_ACCESS === 'true') {
  console.log('VITE_MDM_MOCK_ACCESS=true: build de demo con acceso de prueba; se omite esa comprobación.');
  process.exit(0);
}

const source = readFileSync(resolve(app, 'src/session/mdm-test-users.ts'), 'utf8');
const users = [...source.matchAll(/person\('[^']+', '([^']+)'/g)].map((match) => match[1]);
if (users.length === 0) {
  console.error('No se encontraron personas de prueba en mdm-test-users.ts: la comprobación quedaría vacía.');
  process.exit(1);
}
const prototypeData = resolve(app, 'src/access-prototype/access-data.ts');
const prototypePeople = existsSync(prototypeData)
  ? [...readFileSync(prototypeData, 'utf8').matchAll(/fullName: '([^']+)'/g)].map((match) => match[1])
  : [];
if (existsSync(prototypeData) && prototypePeople.length === 0) {
  console.error('No se encontraron personas del prototipo en access-data.ts: la comprobación quedaría vacía.');
  process.exit(1);
}
const markers = [...users, ...prototypePeople, 'Usuarios de prueba', ...(prototypePeople.length > 0 ? ['Mi acceso en MDM'] : [])];

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  return entry.isDirectory() ? files(path) : [path];
});

const leaks = [];
for (const file of files(dist).filter((path) => /\.(js|mjs|html|css|json|map)$/.test(path))) {
  const text = readFileSync(file, 'utf8');
  for (const marker of markers) if (text.includes(marker)) leaks.push(`${relative(app, file)}: «${marker}»`);
}
if (leaks.length > 0) {
  console.error('El build de producción incluye el acceso de prueba (G-669):');
  for (const leak of leaks) console.error(`  ${leak}`);
  process.exit(1);
}
const prototypeNote = prototypePeople.length > 0 ? `, ${String(prototypePeople.length)} del prototipo de niveles de acceso` : '';
console.log(`OK  sin acceso de prueba en dist/ (${String(users.length)} personas${prototypeNote} y la pantalla mock buscadas).`);
