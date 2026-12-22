import { Button, Checkbox, Icon, RadioGroup, SectionCard, TextField, matchesSearchText } from '@suite/ui';
import { useId, useState } from 'react';
import { AREAS, CATALOG, ENTITIES, entityFields, type Area, type Entity } from '../../../domain/connection-catalog.ts';
import { datasetFields, withEntity, type ConnectionDraft, type EntityDataset } from '../../../domain/data-connection.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import type { StepProps } from './editor-step.ts';
import { FieldProblem } from './FieldProblem.tsx';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

const entitiesOf = (area: Area): readonly Entity[] => ENTITIES.filter((entity) => CATALOG[entity].area === area);
const isVisible = (draft: ConnectionDraft, entity: Entity): boolean => draft.datasets.some((dataset) => dataset.entity === entity);

/** Se busca por el nombre de la entidad y por el de sus campos, tal como se ven o como los llama el contrato. */
function matches(entity: Entity, text: string): boolean {
  return matchesSearchText(text, C.entities[entity], ...entityFields(entity).flatMap((field) => [C.fields[field], field]));
}

/** Qué entidades se ven y, en cada una, si con todos sus campos o solo con los elegidos. */
export function DatasetStep(props: StepProps) {
  const { draft, error } = props;
  const [text, setText] = useState('');
  const search = text.trim();
  const found = AREAS.map((area) => ({ area, entities: entitiesOf(area).filter((entity) => search === '' || matches(entity, search)) })).filter(({ entities }) => entities.length > 0);
  return (
    <SectionCard title={T.step.dataset}>
      <TextField label={T.search} type="search" value={text} onChange={(event) => setText(event.target.value)} />
      <p role="status" className="text-body-medium text-on-surface-variant">
        {found.length === 0 ? T.searchNone : T.chosenTotal(draft.datasets.length, ENTITIES.length)}
      </p>
      {found.map(({ area, entities }) => (
        <AreaGroup key={area} area={area} entities={entities} searching={search !== ''} {...props} />
      ))}
      <FieldProblem text={error('entities')} />
      <p className="text-body-small text-on-surface-variant">{T.fieldsHelp}</p>
    </SectionCard>
  );
}

interface AreaGroupProps extends StepProps {
  readonly area: Area;
  readonly entities: readonly Entity[];
  /** Al buscar se ve todo lo encontrado, sin tener que abrir cada área. */
  readonly searching: boolean;
}

function AreaGroup({ area, entities, searching, draft, onDraft, error }: AreaGroupProps) {
  const panel = useId();
  const all = entitiesOf(area);
  const chosen = all.filter((entity) => isVisible(draft, entity));
  // Abierta de entrada la primera y, al editar, las que ya tienen entidades elegidas.
  const [expanded, setExpanded] = useState(area === AREAS[0] || chosen.length > 0);
  // Un campo por corregir nunca queda escondido.
  const wrong = error('fields') !== undefined && draft.datasets.some((dataset) => CATALOG[dataset.entity].area === area && datasetFields(dataset).length === 0);
  const open = expanded || searching || wrong;
  const complete = chosen.length === all.length;
  const setAll = () => onDraft(all.reduce((next, entity) => (isVisible(next, entity) === complete ? withEntity(next, entity, !complete) : next), draft));
  return (
    <div role="group" aria-label={C.areas[area]} className="flex flex-col gap-2 rounded-lg border border-outline-variant p-2">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setExpanded(!open)}
        className="state-layer flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-sm px-2 text-left"
      >
        <Icon name={open ? 'expand_less' : 'expand_more'} />
        <span className="flex-1 text-title-medium">{C.areas[area]}</span>
        <span className="text-body-medium text-on-surface-variant tabular-nums">{T.chosen(chosen.length, all.length)}</span>
      </button>
      {open && (
        <div id={panel} className="flex flex-col gap-1 px-2 pb-2">
          {!searching && (
            <div>
              <Button aria-label={complete ? T.clearArea(C.areas[area]) : T.chooseArea(C.areas[area])} onClick={setAll}>
                {complete ? T.clearAll : T.chooseAll}
              </Button>
            </div>
          )}
          {entities.map((entity) => (
            <EntityRow key={entity} entity={entity} draft={draft} onDraft={onDraft} error={error} />
          ))}
        </div>
      )}
    </div>
  );
}

function EntityRow({ entity, draft, onDraft, error }: StepProps & { readonly entity: Entity }) {
  const dataset = draft.datasets.find((item) => item.entity === entity);
  return (
    <div>
      <Checkbox label={C.entities[entity]} checked={dataset !== undefined} onChange={(on) => onDraft(withEntity(draft, entity, on))} />
      {dataset !== undefined && (
        <div className="ml-5 flex flex-col gap-2 border-l border-outline-variant py-2 pl-4">
          <EntityFields
            dataset={dataset}
            error={datasetFields(dataset).length === 0 ? error('fields') : undefined}
            onDataset={(next) => onDraft({ ...draft, datasets: draft.datasets.map((item) => (item.entity === entity ? next : item)) })}
          />
        </div>
      )}
    </div>
  );
}

interface EntityFieldsProps {
  readonly dataset: EntityDataset;
  readonly error: string | undefined;
  readonly onDataset: (dataset: EntityDataset) => void;
}

function EntityFields({ dataset, error, onDataset }: EntityFieldsProps) {
  const name = C.entities[dataset.entity];
  const options = entityFields(dataset.entity);
  return (
    <>
      <RadioGroup
        legend={T.fieldsLegend(name)}
        options={[
          { value: 'all', label: T.fieldsAll(options.length) },
          { value: 'some', label: T.fieldsSome },
        ]}
        value={dataset.allFields ? 'all' : 'some'}
        onChange={(value) => onDataset({ ...dataset, allFields: value === 'all' })}
      />
      {!dataset.allFields && (
        <div role="group" aria-label={T.fieldsChosen(name)} className="grid gap-x-4 medium:grid-cols-2">
          {options.map((field) => (
            <Checkbox
              key={field}
              label={C.fields[field]}
              checked={dataset.fields.includes(field)}
              onChange={(on) => onDataset({ ...dataset, fields: on ? [...dataset.fields, field] : dataset.fields.filter((item) => item !== field) })}
            />
          ))}
        </div>
      )}
      <FieldProblem text={error} />
    </>
  );
}
