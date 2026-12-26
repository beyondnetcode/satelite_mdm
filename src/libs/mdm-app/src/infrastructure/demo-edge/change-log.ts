import { entityEvent, entityRemoval, entityTopic, isEntity, type Entity } from '../../domain/connection-catalog.ts';
import type { DatasetRecord, EntitySample } from '../../domain/data-connection.ts';

/** Un cambio público: el registro completo tras cambiar o, si salió del dataset, solo su identificador y su versión. */
export interface Change {
  /** Su lugar en el registro: la posición que alcanza quien ya lo recibió. */
  readonly position: number;
  /** `<entidad>:<id>`: en un bróker, conserva el orden de los cambios de un mismo registro. */
  readonly key: string;
  readonly entity: Entity;
  readonly removed: boolean;
  readonly timestamp: string;
  readonly data: DatasetRecord;
}

/** El último cambio de cada registro de una conexión, en orden. Leído desde el principio es la carga inicial. */
export type ChangeLog = readonly Change[];

export const messageOf = ({ entity, removed, timestamp, data }: Change): object => ({ type: removed ? entityRemoval(entity) : entityEvent(entity), timestamp, data });

export const lastPosition = (log: ChangeLog): number => log.at(-1)?.position ?? 0;

const versionOf = ({ version }: DatasetRecord): number => (typeof version === 'number' ? version : 0);
const contentOf = (record: DatasetRecord): string => JSON.stringify({ ...record, version: 0 });

/**
 * El registro con lo que cambió desde la última vez. Un receptor solo aplica versiones mayores: si el contenido cambia sin que suba la
 * versión (otros campos en la conexión, o los datos de demostración que vuelven a empezar), se le da la siguiente.
 */
export function withRecords(log: ChangeLog, samples: readonly EntitySample[], timestamp: string): ChangeLog {
  const known = new Map(log.map((change) => [change.key, change]));
  const present = new Set<string>();
  let position = lastPosition(log);
  const next = (change: Omit<Change, 'position' | 'timestamp'>) => {
    position += 1;
    // Se quita antes de ponerlo: un `Map` conserva el lugar de la clave que ya tenía.
    known.delete(change.key);
    known.set(change.key, { ...change, position, timestamp });
  };
  for (const { entity, records } of samples) {
    for (const record of records) {
      const key = `${entityTopic(entity)}:${String(record.id)}`;
      present.add(key);
      const before = known.get(key);
      if (before === undefined) {
        next({ key, entity, removed: false, data: record });
        continue;
      }
      const same = !before.removed && contentOf(before.data) === contentOf(record);
      if (same && versionOf(record) <= versionOf(before.data)) continue;
      next({ key, entity, removed: false, data: { ...record, version: Math.max(versionOf(record), versionOf(before.data) + 1) } });
    }
  }
  for (const { key, entity, removed, data } of [...known.values()]) {
    if (!removed && !present.has(key)) next({ key, entity, removed: true, data: { id: data.id, version: versionOf(data) + 1 } });
  }
  return [...known.values()];
}

/** Lo que hay ahora de una entidad. */
export function recordsOf(log: ChangeLog, entity: Entity): readonly DatasetRecord[] {
  return log.filter((change) => change.entity === entity && !change.removed).map(({ data }) => data);
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** Lo que manda la pantalla de MDM; `null` si no tiene esa forma. */
export function parseSamples(value: unknown): readonly EntitySample[] | null {
  if (!Array.isArray(value)) return null;
  const samples = value.map((sample: unknown) => {
    if (!isRecord(sample) || !isEntity(sample.entity) || !Array.isArray(sample.records)) return null;
    const records = sample.records.filter((record: unknown): record is DatasetRecord => isRecord(record) && typeof record.id === 'string' && typeof record.version === 'number');
    return { entity: sample.entity, records };
  });
  return samples.every((sample) => sample !== null) ? samples : null;
}
