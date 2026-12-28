import { CATALOG, fieldKind, parentModel, textFormat, type DatasetField, type Entity } from './connection-catalog.ts';
import { datasetFields, type EntityDataset } from './data-connection.ts';
import type { Engine } from './database-target.ts';

/**
 * Las tablas donde el sistema del tenant guarda su proyección (prototipo): una por entidad visible, con una columna por campo elegido.
 * El tenant decide en qué motor y en qué base. MDM puede crearlas en ella o dar el SQL para que las cree él; en los dos casos es su
 * sistema quien las llena con cada cambio. Todos los nombres van en inglés, como los de los topics.
 */

/** Qué guarda una columna; de ahí sale su tipo en cada motor. */
type ColumnKind = 'local' | 'uid' | 'sequence' | 'text' | 'number' | 'flag' | 'date' | 'instant' | 'json';

export interface TableColumn {
  readonly name: string;
  /** El dato del mensaje del que sale; `null` en las que son de la propia tabla. */
  readonly source: DatasetField | 'id' | 'version' | null;
  readonly kind: ColumnKind;
  readonly nullable: boolean;
}

const TYPES: Readonly<Record<Engine, Readonly<Record<ColumnKind, string>>>> = {
  postgresql: { local: 'uuid', uid: 'uuid', sequence: 'bigint', text: 'text', number: 'numeric(18, 6)', flag: 'boolean', date: 'date', instant: 'timestamptz', json: 'jsonb' },
  sqlserver: { local: 'uniqueidentifier', uid: 'uniqueidentifier', sequence: 'bigint', text: 'nvarchar(max)', number: 'decimal(18, 6)', flag: 'bit', date: 'date', instant: 'datetimeoffset(3)', json: 'nvarchar(max)' },
  mysql: { local: 'char(36)', uid: 'char(36)', sequence: 'bigint', text: 'text', number: 'decimal(18, 6)', flag: 'boolean', date: 'date', instant: 'datetime(3)', json: 'json' },
  oracle: { local: 'raw(16)', uid: 'varchar2(36)', sequence: 'number(19)', text: 'varchar2(4000)', number: 'number(18, 6)', flag: 'number(1)', date: 'date', instant: 'timestamp(3) with time zone', json: 'clob' },
};

const SIMPLE_KINDS: Readonly<Record<string, ColumnKind>> = { text: 'text', number: 'number', flag: 'flag' };

function columnOf(entity: Entity, field: DatasetField): TableColumn {
  const kind = fieldKind(entity, field);
  // Lo que lleva datos dentro (una lista de roles, una dirección…) va en una columna JSON.
  const simple = SIMPLE_KINDS[kind.replace('?', '')] ?? 'json';
  return { name: `${field.charAt(0).toUpperCase()}${field.slice(1)}`, source: field, kind: simple === 'text' ? (textFormat(field) ?? 'text') : simple, nullable: kind.endsWith('?') };
}

/**
 * La referencia al registro de MDM que lleva toda tabla de proyección: `Parent<Entidad>MdmId`. «Parent» es el origen, no una jerarquía. Las
 * tablas de rol llevan todas la del socio de negocio (`ParentBusinessPartnerMdmId`): con ella se cruzan entre sí.
 */
export const parentColumn = (entity: Entity): string => `Parent${parentModel(entity)}MdmId`;

/** `RemovedAt` marca lo que salió del dataset en vez de borrarlo: así un cambio viejo que llegue tarde no lo resucita. */
const REMOVED = 'RemovedAt';
const SYNCED = 'SyncedAt';
const SOURCE_VERSION = 'SourceVersion';

/**
 * Las columnas de la tabla de una entidad: un `Id` propio de la base del tenant, la referencia a MDM, la versión del origen, los campos
 * elegidos y las dos marcas de la copia.
 */
export function tableColumns(dataset: EntityDataset): readonly TableColumn[] {
  return [
    { name: 'Id', source: null, kind: 'local', nullable: false },
    { name: parentColumn(dataset.entity), source: 'id', kind: 'uid', nullable: false },
    { name: SOURCE_VERSION, source: 'version', kind: 'sequence', nullable: false },
    ...datasetFields(dataset).map((field) => columnOf(dataset.entity, field)),
    { name: REMOVED, source: null, kind: 'instant', nullable: true },
    { name: SYNCED, source: null, kind: 'instant', nullable: false },
  ];
}

export const columnType = (engine: Engine, column: TableColumn): string => TYPES[engine][column.kind];

export const tableName = (entity: Entity): string => `${CATALOG[entity].model}Projection`;

/** Los nombres van siempre entre comillas: conservan sus mayúsculas, y `Level` o `Numeric` son palabras reservadas en algún motor. */
const QUOTES: Readonly<Record<Engine, (name: string) => string>> = {
  postgresql: (name) => `"${name}"`,
  sqlserver: (name) => `[${name}]`,
  mysql: (name) => `\`${name}\``,
  oracle: (name) => `"${name}"`,
};

const qualified = (engine: Engine, schema: string, entity: Entity): string => `${QUOTES[engine](schema)}.${QUOTES[engine](tableName(entity))}`;

const NOW: Readonly<Record<Engine, string>> = { postgresql: 'current_timestamp', sqlserver: 'sysdatetimeoffset()', mysql: 'current_timestamp(3)', oracle: 'systimestamp' };
const NEW_ID: Readonly<Record<Engine, string>> = { postgresql: 'gen_random_uuid()', sqlserver: 'newid()', mysql: '(uuid())', oracle: 'sys_guid()' };

function initialValue(engine: Engine, column: TableColumn): string {
  if (column.kind === 'local') return ` default ${NEW_ID[engine]}`;
  return column.name === SYNCED ? ` default ${NOW[engine]}` : '';
}

/** En Oracle un texto vacío es nulo: exigirlo rechazaría un registro válido. */
const isRequired = (engine: Engine, { kind, nullable }: TableColumn): boolean => !nullable && !(engine === 'oracle' && kind === 'text');

/** Donde el JSON se guarda como texto, la tabla comprueba que lo sea. */
function jsonCheck(engine: Engine, column: TableColumn): string {
  if (column.kind !== 'json') return '';
  const name = QUOTES[engine](column.name);
  if (engine === 'sqlserver') return ` check (isjson(${name}) = 1)`;
  return engine === 'oracle' ? ` check (${name} is json)` : '';
}

function columnLine(engine: Engine, column: TableColumn): string {
  const required = isRequired(engine, column) ? ' not null' : ' null';
  return `  ${QUOTES[engine](column.name)} ${columnType(engine, column)}${initialValue(engine, column)}${required}${jsonCheck(engine, column)}`;
}

/** Crear solo si no existe. Oracle no lo admite antes de la 23ai: allí se crea sin más. */
function createLine(engine: Engine, table: string): string {
  if (engine === 'sqlserver') return `if object_id(N'${table}', N'U') is null\ncreate table ${table} (`;
  return engine === 'oracle' ? `create table ${table} (` : `create table if not exists ${table} (`;
}

/** El SQL que crea la tabla de una entidad. */
export function tableScript(engine: Engine, schema: string, dataset: EntityDataset): string {
  const quote = QUOTES[engine];
  const name = tableName(dataset.entity);
  const lines = [
    ...tableColumns(dataset).map((column) => columnLine(engine, column)),
    `  constraint ${quote(`PK_${name}`)} primary key (${quote('Id')})`,
    `  constraint ${quote(`UQ_${name}`)} unique (${quote(parentColumn(dataset.entity))})`,
  ];
  return `${createLine(engine, qualified(engine, schema, dataset.entity))}\n${lines.join(',\n')}\n);`;
}

/** En Oracle un esquema es un usuario: lo crea quien administra la base. */
function schemaScript(engine: Engine, schema: string): readonly string[] {
  if (engine === 'oracle') return [];
  if (engine === 'sqlserver') return [`if schema_id(N'${schema}') is null exec(N'create schema [${schema}]');`];
  return [`create schema if not exists ${QUOTES[engine](schema)};`];
}

/** El SQL completo de la proyección: el esquema y una tabla por entidad. */
export function projectionScript(engine: Engine, schema: string, datasets: readonly EntityDataset[]): string {
  return [...schemaScript(engine, schema), ...datasets.map((dataset) => tableScript(engine, schema, dataset))].join('\n\n');
}

/** Lo que comparten las sentencias que aplican un cambio, ya con las comillas del motor. */
interface ApplyParts {
  readonly table: string;
  readonly parent: string;
  readonly version: string;
  /** Las columnas que salen del mensaje, con su parámetro. */
  readonly written: ReadonlyArray<{ readonly name: string; readonly value: string }>;
  /** Lo que cambia al actualizar, leído de la fila que llega; la versión, la última. */
  readonly changes: (incoming: string) => ReadonlyArray<readonly [name: string, value: string]>;
}

/** Un parámetro por columna, con la marca de cada motor. */
const parameter = (engine: Engine, name: string): string => (engine === 'sqlserver' ? `@${name}` : `:${name}`);

function applyParts(engine: Engine, schema: string, dataset: EntityDataset): ApplyParts {
  const quote = QUOTES[engine];
  const names = tableColumns(dataset).flatMap(({ name, source }) => (source === null ? [] : [name]));
  const fields = names.slice(2);
  return {
    table: qualified(engine, schema, dataset.entity),
    parent: quote(parentColumn(dataset.entity)),
    version: quote(SOURCE_VERSION),
    written: names.map((name) => ({ name: quote(name), value: parameter(engine, name) })),
    // Si había salido del dataset y vuelve, deja de estar retirado.
    changes: (incoming) => [
      ...fields.map((name) => [quote(name), `${incoming}.${quote(name)}`] as const),
      [quote(REMOVED), 'null'],
      [quote(SYNCED), NOW[engine]],
      [quote(SOURCE_VERSION), `${incoming}.${quote(SOURCE_VERSION)}`],
    ],
  };
}

const listed = (items: readonly string[]): string => items.join(', ');
const assigned = (changes: ReadonlyArray<readonly [string, string]>): string => changes.map(([name, value]) => `${name} = ${value}`).join(',\n  ');
const insertLines = ({ table, written }: ApplyParts, alias = ''): string => `insert into ${table}${alias} (${listed(written.map(({ name }) => name))})\nvalues (${listed(written.map(({ value }) => value))})`;

/** `merge` en SQL Server y Oracle: la fila que llega se llama `incoming`. */
const incomingRow = ({ written }: ApplyParts): string => `select ${listed(written.map(({ name, value }) => `${value} as ${name}`))}`;
const mergedInsert = ({ written }: ApplyParts): string => `when not matched then insert (${listed(written.map(({ name }) => name))})\n  values (${listed(written.map(({ name }) => `incoming.${name}`))});`;

const APPLY: Readonly<Record<Engine, (parts: ApplyParts) => string>> = {
  postgresql: (parts) => `${insertLines(parts, ' as target')}\non conflict (${parts.parent}) do update set\n  ${assigned(parts.changes('excluded'))}\nwhere target.${parts.version} < excluded.${parts.version};`,
  sqlserver: (parts) =>
    `merge ${parts.table} with (holdlock) as target\nusing (${incomingRow(parts)}) as incoming\non target.${parts.parent} = incoming.${parts.parent}\nwhen matched and target.${parts.version} < incoming.${parts.version} then update set\n  ${assigned(parts.changes('incoming'))}\n${mergedInsert(parts)}`,
  // MySQL asigna de izquierda a derecha: por eso la versión va la última, o las demás ya la verían cambiada.
  mysql: (parts) => {
    const newer = `incoming.${parts.version} > ${parts.table}.${parts.version}`;
    return `${insertLines(parts)} as incoming\non duplicate key update\n  ${assigned(parts.changes('incoming').map(([name, value]) => [name, `if(${newer}, ${value}, ${parts.table}.${name})`]))};`;
  },
  oracle: (parts) =>
    `merge into ${parts.table} target\nusing (${incomingRow(parts)} from dual) incoming\non (target.${parts.parent} = incoming.${parts.parent})\nwhen matched then update set\n  ${assigned(parts.changes('incoming'))}\n  where target.${parts.version} < incoming.${parts.version}\n${mergedInsert(parts)}`,
};

/**
 * El SQL con el que el sistema del tenant aplica un cambio: guarda el registro solo si su versión es mayor que la que ya tiene, así que
 * repetir un mensaje o recibirlo tarde no estropea la copia.
 */
export function applyScript(engine: Engine, schema: string, dataset: EntityDataset): string {
  return APPLY[engine](applyParts(engine, schema, dataset));
}

/** El SQL con el que se aplica el aviso de que un registro salió del dataset. */
export function removeScript(engine: Engine, schema: string, dataset: EntityDataset): string {
  const { table, parent, version } = applyParts(engine, schema, dataset);
  const quote = QUOTES[engine];
  const newVersion = parameter(engine, SOURCE_VERSION);
  return `update ${table}\nset ${quote(REMOVED)} = ${NOW[engine]}, ${quote(SYNCED)} = ${NOW[engine]}, ${version} = ${newVersion}\nwhere ${parent} = ${parameter(engine, parentColumn(dataset.entity))} and ${version} < ${newVersion};`;
}
