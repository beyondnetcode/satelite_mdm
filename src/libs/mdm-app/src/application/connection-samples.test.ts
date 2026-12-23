import { MdmMockStore, MockMdmGateway } from '@mdm/mock';
import { describe, expect, it } from 'vitest';
import { ENTITIES, entityFields, fieldKind, textFormat, type Entity, type FieldKind } from '../domain/connection-catalog.ts';
import { EMPTY_DRAFT, type ConnectionDraft } from '../domain/data-connection.ts';
import { DATASET_PARTIES, readDataset } from './connection-samples.ts';

/** Los datos de demostración no traen ninguna: su lectura funciona, pero sin registros. */
const EMPTY_IN_SEED = ['correspondence'];

const gateway = new MockMdmGateway({ store: new MdmMockStore() });
const draftOf = (entities: readonly Entity[]): ConnectionDraft => ({ ...EMPTY_DRAFT, datasets: entities.map((entity) => ({ entity, allFields: true, fields: [] })) });

function isOfKind(value: unknown, kind: FieldKind): boolean {
  const optional = kind.endsWith('?');
  if (value === null) return optional;
  switch (optional ? kind.slice(0, -1) : kind) {
    case 'text':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number';
    case 'flag':
      return typeof value === 'boolean';
    case 'texts':
      return Array.isArray(value) && value.every((item) => typeof item === 'string');
    case 'objects':
      return Array.isArray(value) && value.every((item) => typeof item === 'object');
    default:
      return typeof value === 'object' && !Array.isArray(value);
  }
}

const FORMATS = { instant: /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/, date: /^\d{4}-\d{2}-\d{2}$/ };

describe('muestra de las entidades de una conexión', () => {
  it.each(ENTITIES)('%s: da registros con su clave, su versión y todos sus campos, del tipo que declara el catálogo', async (entity) => {
    const [sample] = await readDataset(gateway, draftOf([entity]));
    if (EMPTY_IN_SEED.includes(entity)) expect(sample?.records).toEqual([]);
    else expect(sample?.records.length).toBeGreaterThan(0);
    for (const record of sample?.records ?? []) {
      expect(Object.keys(record)).toEqual(['id', 'version', ...entityFields(entity)]);
      expect(record.id).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i);
      expect(record.version).toEqual(expect.any(Number));
      for (const field of entityFields(entity)) expect(isOfKind(record[field], fieldKind(entity, field)), `${entity}.${field} = ${JSON.stringify(record[field])}`).toBe(true);
      expect(JSON.stringify(record)).not.toMatch(/"\w+By":/);
      for (const field of entityFields(entity)) {
        const format = textFormat(field);
        const value = record[field];
        if (format !== null && typeof value === 'string') expect(value, `${entity}.${field}`).toMatch(FORMATS[format]);
      }
    }
  });

  it('con organizaciones elegidas, lo que es de una organización es solo de ellas', async () => {
    const { items } = await gateway.listParties(DATASET_PARTIES);
    for (const party of items.slice(0, 5)) {
      const draft: ConnectionDraft = { ...draftOf(['organization', 'site', 'fillingSite', 'externalReference']), onlySome: true, organizations: [{ id: party.id, name: party.legalName }] };
      const [organizations, ...others] = await readDataset(gateway, draft);
      expect(organizations?.records.map(({ id }) => id)).toEqual([party.id]);
      for (const { records } of others) for (const record of records) expect(record.partyId).toBe(party.id);
    }
  });
});
