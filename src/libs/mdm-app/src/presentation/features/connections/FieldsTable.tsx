import { CheckboxControl, Icon, ToggleChip } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { sampleQuery } from '../../../application/connection-samples.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { entityFields, type DatasetField, type Entity } from '../../../domain/connection-catalog.ts';
import { datasetFields, datasetOf, essentialFields, type ConnectionDraft, type DatasetRecord, type EntityDataset } from '../../../domain/data-connection.ts';
import { fieldMetadata } from '../../../domain/message-schema.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as T } from './composer-texts.ts';
import { sampleText } from './field-sample.ts';

interface FieldsTableProps {
  readonly draft: ConnectionDraft;
  readonly entity: Entity;
  /** `null`: la entidad aún no se ha elegido; al marcar un campo se elige con él. */
  readonly dataset: EntityDataset | null;
  /** Sin ella, solo se consulta. */
  readonly onDataset?: (dataset: EntityDataset) => void;
}

const CELL = 'py-1 pe-3 align-middle';

/** Los campos de una entidad: qué es cada uno, cómo lo llama el contrato, qué tipo lleva y un valor de ejemplo leído de MDM. */
export function FieldsTable({ draft, entity, dataset, onDataset }: FieldsTableProps) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const countryCode = useTenantCountry();
  const sample = useQuery(sampleQuery(gateway, { role, countryCode }, draft, entity)).data?.[0];
  const all = entityFields(entity);
  const chosen = dataset === null ? [] : datasetFields(dataset);
  const choose = (fields: readonly DatasetField[]) => onDataset?.(datasetOf(entity, fields));
  return (
    <div className="flex flex-col gap-3">
      {onDataset !== undefined && <Presets entity={entity} chosen={chosen} onChoose={choose} />}
      <table className="w-full table-fixed text-left">
        <caption className="sr-only">{T.fieldsOf(C.entities[entity])}</caption>
        <thead className="text-label-medium text-on-surface-variant">
          <tr className="border-b border-outline-variant">
            <th scope="col" className={CELL}>
              {T.column.field}
            </th>
            <th scope="col" className={`${CELL} hidden w-40 medium:table-cell`}>
              {T.column.type}
            </th>
            <th scope="col" className={`${CELL} hidden w-48 expanded:table-cell`}>
              {T.column.sample}
            </th>
          </tr>
        </thead>
        <tbody>
          <FixedRow name="id" sample={sample} />
          <FixedRow name="version" sample={sample} />
          {all.map((field) => (
            <FieldRow
              key={field}
              entity={entity}
              field={field}
              sample={sample}
              chosen={chosen.includes(field)}
              {...(onDataset === undefined ? {} : { onChange: (on: boolean) => choose(on ? [...chosen, field] : chosen.filter((item) => item !== field)) })}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Presets({ entity, chosen, onChoose }: { readonly entity: Entity; readonly chosen: readonly DatasetField[]; readonly onChoose: (fields: readonly DatasetField[]) => void }) {
  const sets = [
    { id: 'all', fields: entityFields(entity) },
    { id: 'essential', fields: essentialFields(entity) },
    { id: 'none', fields: [] },
  ] as const;
  // En un catálogo pequeño, los esenciales pueden ser todos: no se ofrece dos veces lo mismo.
  const offered = sets.filter(({ id, fields }) => id !== 'essential' || (fields.length > 0 && fields.length < entityFields(entity).length));
  return (
    <div role="group" aria-label={T.fieldsOf(C.entities[entity])} className="flex flex-wrap gap-2">
      {offered.map(({ id, fields }) => (
        <ToggleChip
          key={id}
          label={id === 'none' ? T.preset.none : `${T.preset[id]} (${String(fields.length)})`}
          selected={chosen.length === fields.length && fields.every((field) => chosen.includes(field))}
          onChange={() => onChoose(fields)}
        />
      ))}
    </div>
  );
}

function FixedRow({ name, sample }: { readonly name: 'id' | 'version'; readonly sample: DatasetRecord | undefined }) {
  return (
    <tr className="border-b border-outline-variant">
      <th scope="row" className={CELL}>
        <span className="flex min-h-11 items-center gap-1">
          <span title={T.always} className="flex size-10 shrink-0 items-center justify-center text-on-surface-variant">
            <Icon name="lock" className="size-4.5" />
            <span className="sr-only">{T.always}</span>
          </span>
          <FieldName label={T.fixed[name]} code={name} type={T.fixedTypes[name]} />
        </span>
      </th>
      <td className={`${CELL} hidden text-body-small medium:table-cell`}>{T.fixedTypes[name]}</td>
      <SampleCell text={sample === undefined ? '' : sampleText('text', sample[name])} />
    </tr>
  );
}

interface FieldRowProps {
  readonly entity: Entity;
  readonly field: DatasetField;
  readonly sample: DatasetRecord | undefined;
  readonly chosen: boolean;
  readonly onChange?: (chosen: boolean) => void;
}

function FieldRow({ entity, field, sample, chosen, onChange }: FieldRowProps) {
  const id = useId();
  const { type, nullable } = fieldMetadata(entity, field);
  return (
    <tr className="border-b border-outline-variant last:border-0">
      <th scope="row" className={CELL}>
        <label htmlFor={`${id}-control`} className="flex min-h-11 cursor-pointer items-center gap-1">
          <CheckboxControl id={`${id}-control`} checked={chosen} disabled={onChange === undefined} aria-labelledby={`${id}-nombre`} aria-describedby={`${id}-codigo`} onChange={(event) => onChange?.(event.target.checked)} />
          <FieldName id={id} label={C.fields[field]} code={field} type={T.types[type]} />
        </label>
      </th>
      <td className={`${CELL} hidden text-body-small medium:table-cell`}>
        {T.types[type]}
        {nullable && <span className="block text-on-surface-variant">{T.optional}</span>}
      </td>
      <SampleCell text={sample === undefined ? '' : sampleText(type, sample[field])} />
    </tr>
  );
}

/** En teléfono no cabe la columna del tipo: se lee bajo el nombre. */
function FieldName({ id, label, code, type }: { readonly id?: string; readonly label: string; readonly code: string; readonly type: string }) {
  return (
    <span className="flex min-w-0 flex-col">
      <span id={id === undefined ? undefined : `${id}-nombre`} className="text-body-medium">
        {label}
      </span>
      <code id={id === undefined ? undefined : `${id}-codigo`} translate="no" className="truncate text-body-small text-on-surface-variant">
        {code}
      </code>
      <span className="text-body-small text-on-surface-variant medium:hidden">{type}</span>
    </span>
  );
}

function SampleCell({ text }: { readonly text: string }) {
  return (
    <td title={text} className={`${CELL} hidden truncate text-body-small text-on-surface-variant expanded:table-cell`}>
      {text}
    </td>
  );
}
