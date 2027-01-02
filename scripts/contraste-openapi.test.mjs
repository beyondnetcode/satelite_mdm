// Pruebas de contraste-openapi.mjs (G-712): cada diferencia que debe detectar, y las que no son diferencias. Con `node --test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contrastar } from './contraste-openapi.mjs';

const problema = { content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problema' } } } };
const CONTRATO = {
  openapi: '3.1.0',
  paths: {
    '/sitios/{id}': {
      get: {
        responses: {
          200: {
            headers: { ETag: { required: true, schema: { type: 'string' } } },
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Sitio' } } },
          },
          404: problema,
        },
      },
    },
    '/sitios/buscar': { get: { responses: { 200: { content: { 'application/json': { schema: { type: 'object' } } } } } } },
    '/sitios': {
      post: {
        requestBody: { content: { 'application/json': { schema: { type: 'object', required: ['nombre'], properties: { nombre: { type: 'string' } } } } } },
        responses: { 204: { description: 'Hecho.' } },
      },
    },
  },
  components: {
    schemas: {
      Problema: { type: 'object', required: ['code'], properties: { code: { type: 'string', enum: ['sitio.no_existe'] } } },
      Sitio: {
        allOf: [
          { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } },
          { type: 'object', properties: { zonas: { type: 'array', items: { type: 'object', properties: { nombre: { type: 'string' } } } } } },
        ],
      },
    },
  },
};
const RUTAS = ['GET /health/', 'GET /api/v1/sitios/{}', 'GET /api/v1/sitios/buscar', 'POST /api/v1/sitios/'];

const leer = (cambios = {}) => ({
  test: 'prueba', method: 'GET', path: '/api/v1/sitios/7', request: null, status: 200, contentType: 'application/json', headers: ['etag'],
  response: '{"id":7,"zonas":[{"nombre":"A"}]}', ...cambios,
});
const crear = (cambios = {}) => leer({ method: 'POST', path: '/api/v1/sitios', request: '{"nombre":"A"}', status: 204, contentType: null, response: '', ...cambios });
const buscar = leer({ path: '/api/v1/sitios/buscar', response: '{"cualquiera":1}' });
const BIEN = [leer(), buscar, crear()];

const fallos = (intercambios, opciones = {}) =>
  contrastar({ documentos: { 'c.yaml': CONTRATO }, rutas: RUTAS, intercambios, excepciones: {}, ...opciones }).fallos.map(({ texto }) => texto);

test('una API que cumple no tiene diferencias', () => {
  const resultado = contrastar({ documentos: { 'c.yaml': CONTRATO }, rutas: RUTAS, intercambios: BIEN, excepciones: {} });
  assert.deepEqual(resultado.fallos, []);
  assert.equal(resultado.conformes, 3);
  assert.equal(resultado.rutas, 3);
});

test('lo que no tiene contrato se cuenta aparte y se nombra', () => {
  const salud = leer({ path: '/health', response: 'Healthy', contentType: 'text/plain' });
  const resultado = contrastar({ documentos: { 'c.yaml': CONTRATO }, rutas: RUTAS, intercambios: [...BIEN, salud], excepciones: {} });
  assert.equal(resultado.conformes, 3);
  assert.deepEqual(resultado.sinContrato, ['GET /health 200']);
});

test('traceId y una ruta que no existe no son diferencias', () => {
  const noExiste = leer({ status: 404, contentType: 'application/problem+json', response: '{"code":"sitio.no_existe","traceId":"x"}' });
  assert.deepEqual(fallos([...BIEN, noExiste, leer({ path: '/api/v1/otra', status: 404 })]), []);
});

for (const [nombre, intercambio, esperado] of [
  ['un tipo distinto', leer({ response: '{"id":"7"}' }), 'GET /api/v1/sitios/{}: 200: /id must be integer'],
  ['un campo obligatorio ausente', leer({ response: '{}' }), "GET /api/v1/sitios/{}: 200: / must have required property 'id'"],
  ['un campo sin declarar, también dentro de una lista', leer({ response: '{"id":7,"zonas":[{"otro":1}]}' }), 'GET /api/v1/sitios/{}: 200: /zonas/#/otro no está en el contrato'],
  ['un estado sin declarar', leer({ status: 409 }), 'GET /api/v1/sitios/{}: el estado 409 no está en el contrato'],
  ['una cabecera obligatoria ausente', leer({ headers: [] }), 'GET /api/v1/sitios/{}: 200: falta la cabecera ETag'],
  ['otro tipo de contenido', leer({ contentType: 'text/plain' }), 'GET /api/v1/sitios/{}: 200: el tipo es text/plain y no application/json'],
  ['un código de error sin declarar', leer({ status: 404, contentType: 'application/problem+json', response: '{"code":"otro"}' }), 'GET /api/v1/sitios/{}: 404: /code must be equal to one of the allowed values'],
  ['un cuerpo donde no lo hay', crear({ response: '{}' }), 'POST /api/v1/sitios: 204: trae un cuerpo que no está en el contrato'],
  ['una petición aceptada que el contrato rechaza', crear({ request: '{}' }), "POST /api/v1/sitios: acepta una petición que el contrato rechaza: / must have required property 'nombre'"],
]) {
  test(`detecta ${nombre}`, () => assert.deepEqual(fallos([...BIEN, intercambio]), [esperado]));
}

test('una ruta sin contrato o que ninguna prueba llama con éxito es un fallo', () => {
  assert.deepEqual(fallos(BIEN, { rutas: [...RUTAS, 'GET /api/v1/nueva'] }), ['GET /api/v1/nueva: la API la sirve y ningún contrato la describe']);
  assert.deepEqual(fallos([leer(), buscar]), ['POST /api/v1/sitios: ninguna prueba E2E la llama con éxito']);
});

test('una excepción tolera las diferencias, no las rutas sin probar, y sobra cuando el contrato ya se cumple', () => {
  const excepciones = { 'c.yaml': 'G-1' };
  assert.deepEqual(fallos([...BIEN, leer({ response: '{}' })], { excepciones }), []);
  assert.deepEqual(fallos([leer({ response: '{}' }), buscar], { excepciones }), ['POST /api/v1/sitios: ninguna prueba E2E la llama con éxito']);
  assert.deepEqual(fallos(BIEN, { excepciones }), ['c.yaml ya cumple su contrato: retira su excepción (G-1)']);
});
