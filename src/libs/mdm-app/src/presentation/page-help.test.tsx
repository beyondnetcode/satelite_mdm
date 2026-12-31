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
  ['business-partners', '/mdm/business-partners', 'Socios de negocio', 'organizations'],
  ['sites', '/mdm/sites', 'Sitios', 'siteLocations'],
  ['role-types', '/mdm/role-types', 'Tipos de rol', 'roleTypes'],
  ['external-systems', '/mdm/external-systems', 'Sistemas', 'externalSystems'],
  ['document-types', '/mdm/document-types', 'Tipos de documento', 'identifierSchemes'],
  ['relationship-types', '/mdm/relationship-types', 'Tipos de relación', 'relationshipKinds'],
  ['contact-types', '/mdm/contact-types', 'Tipos de contacto', 'contactTypes'],
  ['business-units', '/mdm/business-units', 'Unidades de negocio', 'businessUnits'],
  ['services', '/mdm/services', 'Servicios', 'services'],
  ['service-categories', '/mdm/service-categories', 'Categorías de servicio', 'serviceCategories'],
  ['units-of-measure', '/mdm/units-of-measure', 'Unidades de medida', 'unitsOfMeasure'],
  ['regional-settings', '/mdm/regional-settings', 'Configuración regional', 'countrySettings'],
  ['currencies', '/mdm/currencies', 'Monedas', 'currencies'],
  ['tax-affectation-types', '/mdm/tax-affectation-types', 'Afectaciones tributarias', 'taxAffectationTypes'],
  ['detraction-codes', '/mdm/detraction-codes', 'Detracciones', 'detractionCodes'],
  ['operation-types/:tab?', '/mdm/operation-types', 'Tipos de operación', 'operationTypes'],
  ['containers/:tab?', '/mdm/containers', 'Contenedores', 'containers'],
  ['dangerous-goods/:tab?', '/mdm/dangerous-goods', 'Clases IMO', 'dangerousGoods'],
  ['cargo-types/:tab?', '/mdm/cargo-types', 'Tipos de carga', 'cargoTypes'],
  ['vessels', '/mdm/vessels', 'Naves', 'vessels'],
  ['products', '/mdm/products', 'Productos', 'products'],
  ['geography', '/mdm/geography', 'Geografía', 'geography'],
  ['geography/successions', '/mdm/geography/successions', 'Sucesiones', 'successions'],
  ['geography/postal-zones', '/mdm/geography/postal-zones', 'Zonas postales', 'postalZones'],
  ['geography/code-schemes', '/mdm/geography/code-schemes', 'Esquemas de código', 'codeSchemes'],
  ['geography/sources', '/mdm/geography/sources', 'Fuentes y licencias', 'geoSources'],
  ['ports', '/mdm/ports', 'Puertos', 'ports'],
  ['ports/imports', '/mdm/ports/imports', 'Importaciones de UN/LOCODE', 'portImports'],
  ['port-institutions', '/mdm/port-institutions', 'Puertos e instituciones', 'portInstitutions'],
  ['settings/communication', '/mdm/settings/communication', 'Comunicación y red', 'configuration'],
  ['settings/connections', '/mdm/settings/connections', 'Conexiones', 'connections'],
];

/**
 * Rutas sin ayuda de pantalla, cada una con su porqué: fichas y formularios de un elemento cuyo listado ya la tiene
 * (las fichas con pestañas explican cada sección con `SectionHelp`), redirecciones y el 404.
 */
const WITHOUT_HELP: Readonly<Record<string, string>> = {
  'business-partners/new': 'formulario de alta; la ayuda está en Socios de negocio',
  'business-partners/:partyId': 'ficha; cada sección lleva su SectionHelp',
  'business-partners/:partyId/:section': 'redirección a la sección de la ficha',
  settings: 'redirección a la primera sección de la configuración',
  'services/new': 'formulario de alta; la ayuda está en Servicios',
  'services/:serviceId': 'ficha; cada pestaña lleva su SectionHelp',
  'services/:serviceId/:tab': 'ficha; cada pestaña lleva su SectionHelp',
  'geography/countries/:countryCode': 'ficha del país; la ayuda está en Geografía',
  'geography/places/:placeId': 'ficha del lugar; la ayuda está en Geografía',
  'geography/successions/:successionId': 'revisión de una sucesión; la ayuda está en Sucesiones',
  'geography/code-schemes/:schemeCode': 'ficha del esquema; la ayuda está en Esquemas de código',
  'geography/sources/:sourceCode': 'ficha de la fuente; la ayuda está en Fuentes y licencias',
  'ports/imports/:importId': 'revisión de una importación; la ayuda está en Importaciones',
  'ports/:unLocode': 'ficha del puerto; la ayuda está en Puertos',
  tenants: 'solo existe con mdm-api (D-084); su ayuda va en SUITE_TENANT_TEXTS',
  'tenants/:tenantId': 'ficha del inquilino; la ayuda está en Inquilinos',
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
