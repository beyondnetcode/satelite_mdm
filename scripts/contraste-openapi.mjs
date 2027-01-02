// Compara lo que mdm-api respondió en las pruebas extremo a extremo con sus contratos OpenAPI (D-094, G-712).
//
// Uso: node scripts/contraste-openapi.mjs <carpeta>
//   <carpeta> la escribe TrafficRecorder.cs cuando MDM_GRABAR_TRAFICO la indica:
//     rutas.txt           «MÉTODO /ruta/{}» por línea: las que la API sirve
//     intercambios.jsonl  una petición y su respuesta por línea
// Lo invoca scripts/verify-local.sh; sale con 1 si hay alguna diferencia.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const RAIZ = resolve(import.meta.dirname, '..');
const require = createRequire(join(RAIZ, 'src/package.json'));
const { default: Ajv2020 } = require('ajv/dist/2020');
const { default: addFormats } = require('ajv-formats');
const { parse } = require('yaml');

/** Contratos que la API aún no cumple, con el gap que lo corrige. Se contrastan igual, pero sus diferencias no bloquean. Hoy, ninguno. */
export const EXCEPCIONES = {};

/** Rutas que no son del negocio y ningún contrato describe. */
const FUERA_DE_CONTRATO = new Set(['GET /health', 'GET /health/outbox', 'GET /health/tenant-erasures']);

/** Extensión que ASP.NET añade a todo Problem Details; ningún contrato la nombra. */
const EXTENSIONES = new Set(['traceId']);

const METODOS = ['get', 'put', 'post', 'delete', 'patch'];
const PREFIJO = '/api/v1';
const JSON_TYPE = /^application\/(?:[\w.-]+\+)?json$/;

const escapar = (clave) => encodeURIComponent(clave.replaceAll('~', '~0').replaceAll('/', '~1'));
const desescapar = (clave) => decodeURIComponent(clave).replaceAll('~1', '/').replaceAll('~0', '~');
const plantilla = (ruta) => ruta.replace(/\{[^}]*\}/g, '{}').replace(/(.)\/$/, '$1');
const parametros = (ruta) => ruta.split('{}').length - 1;

function expresion(ruta) {
  return new RegExp(`^${ruta.split('{}').map((literal) => literal.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')).join('[^/]+')}/?$`);
}

/** Un documento OpenAPI: resuelve sus referencias y compila sus esquemas. */
class Contrato {
  constructor(nombre, documento) {
    this.nombre = nombre;
    this.documento = documento;
    this.id = `http://contratos/${nombre}`;
    this.ajv = new Ajv2020({ strict: false, allErrors: true });
    addFormats(this.ajv);
    this.ajv.addSchema(documento, this.id);
    this.compilados = new Map();
  }

  /** El nodo al que lleva la cadena de `$ref`, con su puntero. */
  resolver(nodo, puntero = '') {
    let actual = nodo;
    let donde = puntero;
    while (actual?.$ref !== undefined) {
      donde = actual.$ref;
      actual = donde.slice(2).split('/').reduce((valor, clave) => valor[desescapar(clave)], this.documento);
    }
    return { nodo: actual, puntero: donde };
  }

  errores(puntero, valor) {
    if (!this.compilados.has(puntero)) this.compilados.set(puntero, this.ajv.compile({ $ref: this.id + puntero }));
    const validar = this.compilados.get(puntero);
    if (validar(valor)) return [];
    // Un oneOf o anyOf que falla repite lo que ya dice el error de su rama.
    const propios = validar.errors.filter((error) => !['allOf', 'anyOf', 'oneOf', 'if'].includes(error.keyword));
    return (propios.length > 0 ? propios : validar.errors).map((error) => {
      const detalle = error.params.additionalProperty ?? '';
      return `${error.instancePath.replace(/\/\d+(?=\/|$)/g, '/#') || '/'} ${error.message}${detalle && ` (${detalle})`}`;
    });
  }

  /** Propiedades que declara un esquema, juntando sus ramas; `abierto` si admite otras a propósito. */
  propiedades(esquema, vistos = new Set()) {
    const { nodo } = this.resolver(esquema);
    const resultado = { campos: new Map(), abierto: false, elementos: [] };
    if (nodo === undefined || vistos.has(nodo)) return resultado;
    vistos.add(nodo);
    for (const [campo, valor] of Object.entries(nodo.properties ?? {})) resultado.campos.set(campo, [valor]);
    resultado.abierto = Boolean(nodo.additionalProperties);
    if (nodo.items) resultado.elementos.push(nodo.items);
    for (const rama of [...(nodo.allOf ?? []), ...(nodo.oneOf ?? []), ...(nodo.anyOf ?? [])]) {
      const parte = this.propiedades(rama, vistos);
      for (const [campo, valores] of parte.campos) resultado.campos.set(campo, [...(resultado.campos.get(campo) ?? []), ...valores]);
      resultado.abierto ||= parte.abierto;
      resultado.elementos.push(...parte.elementos);
    }
    return resultado;
  }

  /** Campos de la respuesta que el contrato no declara: JSON Schema los admite, pero el cliente no sabe que existen. */
  sinDeclarar(esquema, valor, ruta = '') {
    if (valor === null || typeof valor !== 'object') return [];
    const { campos, abierto, elementos } = this.propiedades(esquema);
    if (Array.isArray(valor)) {
      return elementos.length === 0 ? [] : valor.flatMap((elemento) => this.sinDeclarar({ anyOf: elementos }, elemento, `${ruta}/#`));
    }
    if (campos.size === 0 || abierto) return [];
    return Object.entries(valor).flatMap(([campo, contenido]) => {
      if (EXTENSIONES.has(campo)) return [];
      return campos.has(campo) ? this.sinDeclarar({ anyOf: campos.get(campo) }, contenido, `${ruta}/${campo}`) : [`${ruta}/${campo} no está en el contrato`];
    });
  }
}

function operaciones(contratos) {
  return contratos.flatMap((contrato) => Object.entries(contrato.documento.paths).flatMap(([ruta, elemento]) =>
    METODOS.filter((metodo) => elemento[metodo]).map((metodo) => ({
      contrato,
      clave: `${metodo.toUpperCase()} ${plantilla(PREFIJO + ruta)}`,
      operacion: elemento[metodo],
      puntero: `#/paths/${escapar(ruta)}/${metodo}`,
    }))));
}

function leerJson(texto) {
  try {
    return { valor: JSON.parse(texto) };
  } catch {
    return null;
  }
}

function contrastarRespuesta({ contrato, operacion, puntero }, intercambio) {
  const estado = String(intercambio.status);
  if (!operacion.responses[estado]) return [`el estado ${estado} no está en el contrato`];
  const respuesta = contrato.resolver(operacion.responses[estado], `${puntero}/responses/${estado}`);
  const recibidas = new Set(intercambio.headers.map((cabecera) => cabecera.toLowerCase()));
  const faltan = Object.entries(respuesta.nodo.headers ?? {})
    .filter(([nombre, cabecera]) => contrato.resolver(cabecera).nodo.required && !recibidas.has(nombre.toLowerCase()))
    .map(([nombre]) => `${estado}: falta la cabecera ${nombre}`);
  const contenido = respuesta.nodo.content;
  if (contenido === undefined) return intercambio.response === '' ? faltan : [...faltan, `${estado}: trae un cuerpo que no está en el contrato`];
  const medio = contenido[intercambio.contentType];
  if (medio === undefined) return [...faltan, `${estado}: el tipo es ${intercambio.contentType} y no ${Object.keys(contenido).join(' ni ')}`];
  if (medio.schema === undefined || !JSON_TYPE.test(intercambio.contentType)) return faltan;
  const cuerpo = leerJson(intercambio.response);
  if (cuerpo === null) return [...faltan, `${estado}: el cuerpo no es JSON`];
  const esquema = `${respuesta.puntero}/content/${escapar(intercambio.contentType)}/schema`;
  return [...faltan, ...[...contrato.errores(esquema, cuerpo.valor), ...contrato.sinDeclarar(medio.schema, cuerpo.valor)].map((error) => `${estado}: ${error}`)];
}

/** Lo que la API acepta y el contrato rechaza. Al revés no se mira: una petición errónea a propósito es parte de las pruebas. */
function contrastarPeticion({ contrato, operacion, puntero }, intercambio) {
  if (intercambio.status >= 300 || intercambio.request === null) return [];
  if (operacion.requestBody === undefined) return ['acepta un cuerpo que no está en el contrato'];
  const cuerpo = contrato.resolver(operacion.requestBody, `${puntero}/requestBody`);
  if (cuerpo.nodo.content['application/json'] === undefined) return ['acepta un cuerpo JSON que no está en el contrato'];
  return contrato.errores(`${cuerpo.puntero}/content/${escapar('application/json')}/schema`, JSON.parse(intercambio.request))
    .map((error) => `acepta una petición que el contrato rechaza: ${error}`);
}

/**
 * @param documentos  nombre de archivo → OpenAPI ya leído
 * @param rutas       «MÉTODO /ruta/{}» que la API sirve
 * @param intercambios  peticiones con su respuesta
 * @returns `fallos` bloquea; `toleradas` son las diferencias de los contratos con excepción; `sinContrato`, lo que no se compara
 */
export function contrastar({ documentos, rutas, intercambios, excepciones = EXCEPCIONES }) {
  const contratos = Object.entries(documentos).map(([nombre, documento]) => new Contrato(nombre, documento));
  const porClave = new Map(operaciones(contratos).map((entrada) => [entrada.clave, entrada]));
  const servidas = rutas
    .map((linea) => {
      const [metodo, ruta] = linea.split(' ');
      const clave = `${metodo} ${plantilla(ruta)}`;
      return { metodo, ruta: plantilla(ruta), clave, contrato: porClave.get(clave), exito: false };
    })
    .filter(({ clave }) => !FUERA_DE_CONTRATO.has(clave))
    .map((servida) => ({ ...servida, patron: expresion(servida.ruta) }))
    // La ruta más literal gana, como en ASP.NET: /places/resolve antes que /places/{}.
    .sort((a, b) => parametros(a.ruta) - parametros(b.ruta));

  const fallos = new Map();
  const toleradas = new Map();
  let conformes = 0;
  const sinContrato = [];
  const anotar = (archivo, texto, prueba) => {
    const destino = Object.hasOwn(excepciones, archivo) ? toleradas : fallos;
    const previo = destino.get(texto);
    destino.set(texto, { archivo, texto, prueba, veces: (previo?.veces ?? 0) + 1 });
  };

  for (const servida of servidas) {
    if (servida.contrato === undefined) anotar('', `${servida.clave}: la API la sirve y ningún contrato la describe`);
  }
  for (const intercambio of intercambios) {
    const servida = servidas.find(({ metodo, patron }) => metodo === intercambio.method && patron.test(intercambio.path));
    // Sin contrato: la sonda de salud y las pruebas de 401, 404 y 405 sobre rutas que no existen. No hay con qué compararlas.
    if (servida?.contrato === undefined) {
      sinContrato.push(`${intercambio.method} ${intercambio.path} ${intercambio.status}`);
      continue;
    }
    servida.exito ||= intercambio.status < 300 || intercambio.status === 304;
    const errores = [...contrastarRespuesta(servida.contrato, intercambio), ...contrastarPeticion(servida.contrato, intercambio)];
    if (errores.length === 0) conformes += 1;
    for (const error of errores) anotar(servida.contrato.contrato.nombre, `${servida.clave}: ${error}`, intercambio.test);
  }
  for (const { clave, contrato, exito } of servidas) {
    // Sin excepción posible: una ruta que ninguna prueba ejerce no se ha contrastado.
    if (contrato !== undefined && !exito) fallos.set(clave, { archivo: contrato.contrato.nombre, texto: `${clave}: ninguna prueba E2E la llama con éxito`, veces: 1 });
  }
  const conDiferencias = new Set([...toleradas.values()].map(({ archivo }) => archivo));
  for (const [archivo, gap] of Object.entries(excepciones)) {
    if (Object.hasOwn(documentos, archivo) && !conDiferencias.has(archivo)) {
      fallos.set(archivo, { archivo, texto: `${archivo} ya cumple su contrato: retira su excepción (${gap})`, veces: 1 });
    }
  }
  return { fallos: [...fallos.values()], toleradas: [...toleradas.values()], rutas: servidas.length, intercambios: intercambios.length, conformes, sinContrato };
}

function lineas(archivo) {
  return readFileSync(archivo, 'utf8').split('\n').filter((linea) => linea !== '');
}

function principal(carpeta) {
  const contratos = join(RAIZ, 'docs/02-diseno');
  const documentos = Object.fromEntries(readdirSync(contratos).filter((archivo) => /^openapi-.*\.yaml$/.test(archivo))
    .map((archivo) => [archivo, parse(readFileSync(join(contratos, archivo), 'utf8'), { maxAliasCount: -1 })]));
  const resultado = contrastar({
    documentos,
    rutas: lineas(join(carpeta, 'rutas.txt')),
    intercambios: lineas(join(carpeta, 'intercambios.jsonl')).map((linea) => JSON.parse(linea)),
  });
  const comparadas = resultado.intercambios - resultado.sinContrato.length;
  console.log(`  ${resultado.rutas} rutas servidas, ${comparadas} respuestas comparadas, ${resultado.conformes} conformes.`);
  console.log(`  Sin contrato con que compararlas: ${resultado.sinContrato.length}${resultado.sinContrato.map((linea) => `\n      ${linea}`).join('')}`);
  for (const [archivo, gap] of Object.entries(EXCEPCIONES)) {
    const cuantas = resultado.toleradas.filter((diferencia) => diferencia.archivo === archivo).length;
    console.log(`  Excepción: ${archivo} tiene ${cuantas} diferencias que no bloquean hasta ${gap}.`);
  }
  for (const { texto, veces, prueba } of resultado.fallos.toSorted((a, b) => a.texto.localeCompare(b.texto))) {
    console.error(`  ✘ ${texto} [${veces}]${prueba ? `\n      p. ej. en ${prueba}` : ''}`);
  }
  return resultado.fallos.length === 0 ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (process.argv[2] === undefined) {
    console.error('Uso: node scripts/contraste-openapi.mjs <carpeta con rutas.txt e intercambios.jsonl>');
    process.exit(2);
  }
  process.exit(principal(resolve(process.argv[2])));
}
