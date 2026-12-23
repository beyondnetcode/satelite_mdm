import { CATALOG, fieldKind, textFormat, type DatasetField, type Entity, type FieldKind } from './connection-catalog.ts';
import { datasetFields, type EntityDataset } from './data-connection.ts';

/** Lo que se sabe de un campo sin mirar ningún registro: qué lleva y si puede venir vacío. */
export type FieldType = 'text' | 'date' | 'instant' | 'number' | 'flag' | 'texts' | 'objects' | 'object';

export interface FieldMetadata {
  readonly type: FieldType;
  readonly nullable: boolean;
}

const BASE_TYPES: Readonly<Record<string, FieldType>> = { text: 'text', number: 'number', flag: 'flag', texts: 'texts', objects: 'objects', object: 'object' };

export function fieldMetadata(entity: Entity, field: DatasetField): FieldMetadata {
  const kind: FieldKind = fieldKind(entity, field);
  const base = BASE_TYPES[kind.replace('?', '')] ?? 'text';
  return { type: base === 'text' ? (textFormat(field) ?? 'text') : base, nullable: kind.endsWith('?') };
}

const SCHEMAS: Readonly<Record<FieldType, Readonly<Record<string, unknown>> & { readonly type: string }>> = {
  text: { type: 'string' },
  date: { type: 'string', format: 'date' },
  instant: { type: 'string', format: 'date-time' },
  number: { type: 'number' },
  flag: { type: 'boolean' },
  texts: { type: 'array', items: { type: 'string' } },
  objects: { type: 'array', items: { type: 'object' } },
  object: { type: 'object' },
};

function propertyOf(entity: Entity, field: DatasetField): object {
  const { type, nullable } = fieldMetadata(entity, field);
  const schema = SCHEMAS[type];
  return nullable ? { ...schema, type: [schema.type, 'null'] } : schema;
}

/** El contrato del DTO como JSON Schema: cada campo llega siempre, aunque venga vacío. */
export function messageSchema(dataset: EntityDataset): object {
  const fields = datasetFields(dataset);
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: CATALOG[dataset.entity].model,
    type: 'object',
    properties: {
      id: { type: 'string', format: 'uuid' },
      version: { type: 'integer' },
      ...Object.fromEntries(fields.map((field) => [field, propertyOf(dataset.entity, field)])),
    },
    required: ['id', 'version', ...fields],
  };
}
