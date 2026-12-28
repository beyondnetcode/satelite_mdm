import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { MdmMockStore, MockMdmGateway } from './index.ts';

/** Las respuestas del simulador cumplen los esquemas de API-MDM-007, el contrato que implementa mdm-api (G-578). */
const FILE = resolve(import.meta.dirname, '../../../../docs/02-diseno/openapi-ubicaciones-mdm-007.yaml');
const ID = 'https://organizacion.local/openapi-ubicaciones-mdm-007';
const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, strictTypes: false, allowUnionTypes: true });
addFormats(ajv);
ajv.addKeyword('example');
for (const format of ['int32', 'int64']) ajv.addFormat(format, { type: 'number', validate: (value: number) => Number.isInteger(value) });
ajv.addVocabulary(['openapi', 'info', 'servers', 'security', 'tags', 'paths', 'components']);
ajv.addSchema({ ...(parse(readFileSync(FILE, 'utf8')) as object), $id: ID });

function expectSchema(name: string, body: unknown): void {
  const validate = ajv.compile({ $ref: `${ID}#/components/schemas/${name}` });
  validate(JSON.parse(JSON.stringify(body)));
  expect(validate.errors ?? [], name).toEqual([]);
}

describe('Conformidad con API-MDM-007', () => {
  it('lista, ficha, usos, parecidas y tipos', async () => {
    const gateway = new MockMdmGateway({ store: new MdmMockStore(), latencyMs: 0 });
    const page = await gateway.listSiteLocations({ search: null, locationTypeCode: null, countryCode: 'PE', geoPlaceId: null, status: null, identifier: null, limit: 50, cursor: null });
    expect(page.items.length).toBeGreaterThan(1);
    expectSchema('LocationPage', page);
    for (const { id } of page.items) {
      expectSchema('Location', await gateway.getSiteLocation(id));
      expectSchema('LocationUseList', await gateway.listSiteLocationUses(id));
    }
    expectSchema('SimilarLocationList', await gateway.findSimilarSiteLocations({ countryCode: 'PE', name: 'Almacén Lurín', geoPlaceId: null, line1: null, point: null, excludeId: null }));
    expectSchema('LocationTypeList', await gateway.listSiteLocationTypes());
    expectSchema('PointProposals', await gateway.proposeSiteLocationPoints({ countryCode: 'PE', geoPlaceId: null, address: { line1: 'Av. Argentina 100', localityText: null, administrativeAreaText: null, postalCode: null } }));
  });
});
