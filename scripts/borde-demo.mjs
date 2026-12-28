#!/usr/bin/env node
// Borde de DEMOSTRACIÓN de MDM: deja que un sistema externo use una conexión creada en «Conexiones» mientras no existen el borde de
// API pública ni la credencial de sistema a sistema (G-721). Solo escucha en esta máquina; no es para ningún entorno desplegado.
//
//   node scripts/borde-demo.mjs [--puerto 4340]
//
// Recibe de la pantalla de MDM las conexiones y los datos que muestra, y los entrega por API, por webhook, por consulta de cambios o en
// un Kafka de esta máquina. Lo guarda en $TMPDIR/mdm-borde-demo.json, con la huella de la clave de cliente; la de firma, solo en memoria.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const src = path.resolve(import.meta.dirname, '../src');
const puerto = Number(process.argv[process.argv.indexOf('--puerto') + 1] || 4340) || 4340;
const archivo = process.env.MDM_BORDE_DEMO_ESTADO ?? path.join(tmpdir(), 'mdm-borde-demo.json');
// Las páginas de MDM en esta máquina: dentro de la suite y por su cuenta.
const origenes = (process.env.MDM_BORDE_DEMO_ORIGENES ?? 'http://suite.localhost:4210,http://127.0.0.1:4200,http://127.0.0.1:4220').split(',');

const { createServer: crearVite } = await import(pathToFileURL(createRequire(path.join(src, 'package.json')).resolve('vite')).href);
const vite = await crearVite({
  configFile: path.join(src, 'apps/mdm-web/vite.config.ts'),
  cacheDir: path.join(tmpdir(), 'mdm-borde-demo-vite'),
  appType: 'custom',
  logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const modulo = (nombre) => vite.ssrLoadModule(path.join(src, 'libs/mdm-app/src/infrastructure/demo-edge', nombre));
const { createDemoEdge } = await modulo('demo-edge.ts');

function guardado() {
  try {
    return JSON.parse(readFileSync(archivo, 'utf8'));
  } catch {
    return {};
  }
}

// El Kafka del cliente de la demostración. Se escribe con el productor que trae su propia imagen: así no hace falta ninguna dependencia.
const kafka = {
  contenedor: process.env.DEMO_KAFKA_CONTENEDOR ?? 'demo-cliente-kafka',
  servidor: process.env.DEMO_KAFKA_SERVIDOR ?? '127.0.0.1:59192',
};

function producir(topic, mensajes) {
  return new Promise((resolver, rechazar) => {
    const orden = ['exec', '-i', kafka.contenedor, '/opt/kafka/bin/kafka-console-producer.sh', '--bootstrap-server', 'localhost:9092', '--topic', topic, '--max-block-ms', '8000', '--property', 'parse.key=true', '--property', 'key.separator=\t'];
    const proceso = spawn('docker', orden, { stdio: ['pipe', 'ignore', 'pipe'] });
    let errores = '';
    proceso.stderr.setEncoding('utf8').on('data', (texto) => (errores += texto));
    proceso.on('error', rechazar);
    proceso.stdin.on('error', () => undefined); // Si el proceso murió, lo cuenta `close`.
    // El productor avisa de lo que no pudo entregar en su salida de errores, pero termina bien.
    proceso.on('close', (codigo) => (codigo === 0 && !/ERROR|Exception/.test(errores) ? resolver() : rechazar(new Error(errores.trim().split('\n').at(-1) || `docker terminó con ${codigo}`))));
    proceso.stdin.end(mensajes.map(({ key, value }) => `${key}\t${value}\n`).join(''));
  });
}

async function sendToKafka(servidores, mensajes) {
  if (servidores !== kafka.servidor) throw new Error(`La demostración solo entrega en ${kafka.servidor}`);
  for (const topic of new Set(mensajes.map((mensaje) => mensaje.topic))) await producir(topic, mensajes.filter((mensaje) => mensaje.topic === topic));
}

let pendiente;
const borde = await createDemoEdge({
  origins: origenes,
  state: guardado(),
  sendToKafka,
  // Al entregar cambia a cada momento: se guarda como mucho unas veces por segundo.
  onChange: (estado) => {
    clearTimeout(pendiente);
    pendiente = setTimeout(() => writeFileSync(archivo, JSON.stringify(estado), { mode: 0o600 }), 200);
  },
});

const TOPE_CUERPO = 30_000_000;
async function cuerpoDe(peticion) {
  const partes = [];
  let total = 0;
  for await (const parte of peticion) {
    total += parte.length;
    if (total > TOPE_CUERPO) throw new Error('Cuerpo demasiado grande');
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

createServer(async (peticion, respuesta) => {
  try {
    const conCuerpo = !['GET', 'HEAD', 'OPTIONS'].includes(peticion.method);
    const salida = await borde.handle(
      new Request(`http://127.0.0.1:${puerto}${peticion.url}`, { method: peticion.method, headers: peticion.headers, ...(conCuerpo ? { body: await cuerpoDe(peticion) } : {}) }),
    );
    respuesta.writeHead(salida.status, Object.fromEntries(salida.headers)).end(Buffer.from(await salida.arrayBuffer()));
    // Sin claves, tokens ni datos: solo qué se pidió y cómo acabó.
    if (!peticion.url.startsWith('/demo/')) console.log(`${peticion.method} ${peticion.url.split('?')[0]} ${salida.status}`);
  } catch (error) {
    console.error(error.message);
    if (!respuesta.headersSent) respuesta.writeHead(400);
    respuesta.end();
  }
}).listen(puerto, '127.0.0.1', () => {
  console.log(`Borde de demostración de MDM en http://127.0.0.1:${puerto} (token en /oauth/token, API en /mdm/v1). Los datos llegan de la pantalla «Conexiones» de MDM.`);
});
