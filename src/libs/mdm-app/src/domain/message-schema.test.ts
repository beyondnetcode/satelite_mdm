import { describe, expect, it } from 'vitest';
import { ENTITIES, entityFields } from './connection-catalog.ts';
import { datasetOf, essentialFields } from './data-connection.ts';
import { fieldMetadata, messageSchema } from './message-schema.ts';

describe('El contrato del DTO', () => {
  it('dice el tipo, el formato y si puede venir vacío de cada campo elegido, y siempre incluye id y version', () => {
    expect(messageSchema(datasetOf('site', ['name', 'closedAt']))).toMatchObject({
      title: 'Site',
      properties: { id: { type: 'string', format: 'uuid' }, version: { type: 'integer' }, name: { type: 'string' }, closedAt: { type: ['string', 'null'], format: 'date-time' } },
      required: ['id', 'version', 'name', 'closedAt'],
    });
  });

  it('los esenciales nunca vienen vacíos ni llevan listas o grupos dentro', () => {
    for (const entity of ENTITIES) {
      for (const field of essentialFields(entity)) expect(fieldMetadata(entity, field), `${entity}.${field}`).toMatchObject({ nullable: false, type: expect.stringMatching(/^(text|date|number|flag)$/) as unknown });
    }
  });

  it('con todos los campos marcados queda como «todos», y los demás conservan el orden del contrato', () => {
    const all = entityFields('site');
    expect(datasetOf('site', [...all].reverse())).toEqual({ entity: 'site', allFields: true, fields: [] });
    expect(datasetOf('site', ['name', 'code'])).toEqual({ entity: 'site', allFields: false, fields: ['code', 'name'] });
  });
});
