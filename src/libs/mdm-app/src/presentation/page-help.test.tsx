import type { MdmRole } from '@mdm/contracts';
import { screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { installDialogPolyfill } from '../testing/dialog-polyfill.ts';
import { renderMdm } from '../testing/mdm-harness.tsx';
import { MDM_PAGE_HELP, type MdmHelpScreen } from './page-help-texts.ts';

let polyfill: ReturnType<typeof installDialogPolyfill>;
beforeAll(() => {
  polyfill = installDialogPolyfill();
});
afterAll(() => {
  polyfill.uninstall();
});

const OWNER: MdmRole = 'RESPONSABLE_MDM';

/** Cada pantalla de primer nivel de MDM: su ruta en `MdmRoutes`, una dirección real, su título y su ayuda. */
const SCREENS: ReadonlyArray<readonly [route: string, path: string, title: string, help: MdmHelpScreen]> = [
  ['socios-de-negocio', '/mdm/socios-de-negocio', 'Socios de negocio', 'organizations'],
  ['sitios', '/mdm/sitios', 'Sitios', 'siteLocations'],
  ['tipos-de-rol', '/mdm/tipos-de-rol', 'Tipos de rol', 'roleTypes'],
  ['sistemas-externos', '/mdm/sistemas-externos', 'Sistemas', 'externalSystems'],
  ['tipos-de-documento', '/mdm/tipos-de-documento', 'Tipos de documento', 'identifierSchemes'],
  ['tipos-de-relacion', '/mdm/tipos-de-relacion', 'Tipos de relación', 'relationshipKinds'],
  ['tipos-de-contacto', '/mdm/tipos-de-contacto', 'Tipos de contacto', 'contactTypes'],
  ['unidades-de-negocio', '/mdm/unidades-de-negocio', 'Unidades de negocio', 'businessUnits'],
  ['servicios', '/mdm/servicios', 'Servicios', 'services'],
  ['categorias-de-servicio', '/mdm/categorias-de-servicio', 'Categorías de servicio', 'serviceCategories'],
  ['unidades-de-medida', '/mdm/unidades-de-medida', 'Unidades de medida', 'unitsOfMeasure'],
  ['configuracion-regional', '/mdm/configuracion-regional', 'Configuración regional', 'countrySettings'],
  ['monedas', '/mdm/monedas', 'Monedas', 'currencies'],
  ['afectaciones-igv', '/mdm/afectaciones-igv', 'Afectaciones tributarias', 'taxAffectationTypes'],
  ['detracciones', '/mdm/detracciones', 'Detracciones', 'detractionCodes'],
  ['tipos-de-operacion/:tab?', '/mdm/tipos-de-operacion', 'Tipos de operación', 'operationTypes'],
  ['contenedores/:tab?', '/mdm/contenedores', 'Contenedores', 'containers'],
  ['clases-imo/:tab?', '/mdm/clases-imo', 'Clases IMO', 'dangerousGoods'],
  ['tipos-de-carga/:tab?', '/mdm/tipos-de-carga', 'Tipos de carga', 'cargoTypes'],
  ['naves', '/mdm/naves', 'Naves', 'vessels'],
  ['productos', '/mdm/productos', 'Productos', 'products'],
  ['geografia', '/mdm/geografia', 'Geografía', 'geography'],
  ['geografia/sucesiones', '/mdm/geografia/sucesiones', 'Sucesiones', 'successions'],
  ['geografia/zonas-postales', '/mdm/geografia/zonas-postales', 'Zonas postales', 'postalZones'],
  ['geografia/esquemas-de-codigo', '/mdm/geografia/esquemas-de-codigo', 'Esquemas de código', 'codeSchemes'],
  ['geografia/fuentes', '/mdm/geografia/fuentes', 'Fuentes y licencias', 'geoSources'],
  ['puertos', '/mdm/puertos', 'Puertos', 'ports'],
  ['puertos/importaciones', '/mdm/puertos/importaciones', 'Importaciones de UN/LOCODE', 'portImports'],
  ['puertos-instituciones', '/mdm/puertos-instituciones', 'Puertos e instituciones', 'portInstitutions'],
  ['configuracion/comunicacion', '/mdm/configuracion/comunicacion', 'Comunicación y red', 'configuration'],
  ['configuracion/conexiones', '/mdm/configuracion/conexiones', 'Conexiones', 'connections'],
];

/**
 * Rutas sin ayuda de pantalla, cada una con su porqué: fichas y formularios de un elemento cuyo listado ya la tiene
 * (las fichas con pestañas explican cada sección con `SectionHelp`), redirecciones y el 404.
 */
const WITHOUT_HELP: Readonly<Record<string, string>> = {
  'organizaciones/*': 'dirección anterior; redirige a Socios de negocio',
  'socios-de-negocio/nuevo': 'formulario de alta; la ayuda está en Socios de negocio',
  'socios-de-negocio/:partyId': 'ficha; cada sección lleva su SectionHelp',
  'socios-de-negocio/:partyId/:section': 'redirección a la sección de la ficha',
  configuracion: 'redirección a la primera sección de la configuración',
  'servicios/nuevo': 'formulario de alta; la ayuda está en Servicios',
  'servicios/:serviceId': 'ficha; cada pestaña lleva su SectionHelp',
  'servicios/:serviceId/:tab': 'ficha; cada pestaña lleva su SectionHelp',
  'geografia/paises/:countryCode': 'ficha del país; la ayuda está en Geografía',
  'geografia/lugares/:placeId': 'ficha del lugar; la ayuda está en Geografía',
  'geografia/sucesiones/:successionId': 'revisión de una sucesión; la ayuda está en Sucesiones',
  'geografia/esquemas-de-codigo/:schemeCode': 'ficha del esquema; la ayuda está en Esquemas de código',
  'geografia/fuentes/:sourceCode': 'ficha de la fuente; la ayuda está en Fuentes y licencias',
  'puertos/importaciones/:importId': 'revisión de una importación; la ayuda está en Importaciones',
  'puertos/:unLocode': 'ficha del puerto; la ayuda está en Puertos',
  inquilinos: 'solo existe con mdm-api (D-084); su ayuda va en SUITE_TENANT_TEXTS',
  'inquilinos/:tenantId': 'ficha del inquilino; la ayuda está en Inquilinos',
  '*': '404 de MDM',
};

/** Las rutas declaradas en `MdmRoutes.tsx` (`path="…"`), leídas del fuente: una ruta nueva sin ayuda hace fallar la prueba. */
function declaredRoutes(): string[] {
  const source = readFileSync(resolve(import.meta.dirname, 'MdmRoutes.tsx'), 'utf8');
  return [...source.matchAll(/<Route\s+path="([^"]+)"/g)].map((match) => match[1] ?? '');
}

describe('Ayuda de pantalla en MDM (PageHelp, D-1061)', () => {
  it('toda ruta de MDM tiene su ayuda o está exenta con un motivo; no sobra ninguna ayuda', () => {
    const routes = declaredRoutes();
    expect(routes.length).toBeGreaterThan(20);
    const covered = new Set(SCREENS.map(([route]) => route));
    const missing = routes.filter((route) => !covered.has(route) && !(route in WITHOUT_HELP));
    expect(missing, 'Añade la ayuda de la pantalla nueva a MDM_PAGE_HELP y a SCREENS, o exímela con su motivo').toEqual([]);
    expect(SCREENS.map(([, , , help]) => help).toSorted()).toEqual(Object.keys(MDM_PAGE_HELP).toSorted());
  });

  it('cada ayuda es breve: de una a tres frases', () => {
    for (const [screenName, help] of Object.entries(MDM_PAGE_HELP)) {
      const sentences = help.summary.split(/(?<=[.:;])\s+(?=[A-ZÁÉÍÓÚÑ«(])/u).length;
      expect(sentences, screenName).toBeLessThanOrEqual(3);
      expect(help.summary.length, screenName).toBeLessThanOrEqual(360);
    }
  });

  it.each(SCREENS)('%s: bajo el título, el ⓘ empieza cerrado y muestra su ayuda', async (_route, path, title, help) => {
    const { user } = renderMdm({ path, role: OWNER });
    await screen.findByRole('heading', { level: 1, name: title });
    const trigger = screen.getByRole('button', { name: 'Qué es esta pantalla' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText(MDM_PAGE_HELP[help].summary)).not.toBeVisible();
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(MDM_PAGE_HELP[help].summary)).toBeVisible();
  });
});
