import { Button, CheckboxControl, Icon, IconButton, TextField, ToggleChip, joinClasses, matchesSearchText } from '@suite/ui';
import { useId, useState } from 'react';
import { AREAS, CATALOG, ENTITIES, entityFields, type Area, type Entity } from '../../../domain/connection-catalog.ts';
import { datasetFields, withDataset, withEntity, type ConnectionDraft } from '../../../domain/data-connection.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as M } from './composer-texts.ts';
import type { StepProps } from './editor-step.ts';
import { FieldProblem } from './FieldProblem.tsx';
import { FieldsTable } from './FieldsTable.tsx';
import { PreviewPanel } from './PreviewPanel.tsx';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

/** Qué parte del catálogo se lista. */
type Shown = Area | 'chosen' | 'all';

const entitiesOf = (area: Area): readonly Entity[] => ENTITIES.filter((entity) => CATALOG[entity].area === area);
const isVisible = (draft: ConnectionDraft, entity: Entity): boolean => draft.datasets.some((dataset) => dataset.entity === entity);

/** Se busca por el nombre de la entidad y por el de sus campos, tal como se ven o como los llama el contrato. */
function matches(entity: Entity, text: string): boolean {
  return matchesSearchText(text, C.entities[entity], ...entityFields(entity).flatMap((field) => [C.fields[field], field]));
}

function listed(draft: ConnectionDraft, shown: Shown, search: string): readonly Entity[] {
  if (search !== '') return ENTITIES.filter((entity) => matches(entity, search));
  if (shown === 'chosen') return ENTITIES.filter((entity) => isVisible(draft, entity));
  return shown === 'all' ? ENTITIES : entitiesOf(shown);
}

/** La entidad a la que no le queda ningún campo: se abre sola, para que lo que hay que corregir nunca quede escondido. */
const withoutFields = (draft: ConnectionDraft): Entity | null => draft.datasets.find((dataset) => datasetFields(dataset).length === 0)?.entity ?? null;

const withFirst = (entities: readonly Entity[], first: Entity | null): readonly Entity[] => (first === null || entities.includes(first) ? entities : [first, ...entities]);

/** El compositor del dataset: a un lado se eligen entidades y campos; al otro se ve al momento qué recibirá el sistema del tenant. */
export function DatasetStep(props: StepProps) {
  const { draft, error } = props;
  const [text, setText] = useState('');
  const [shown, setShown] = useState<Shown>(draft.datasets.length > 0 ? 'chosen' : AREAS[0]);
  // La entidad abierta es la que se ve en la vista previa.
  const [open, setOpen] = useState<Entity | null>(null);
  const search = text.trim();
  const wrong = error('fields') === undefined ? null : withoutFields(draft);
  const entities = withFirst(listed(draft, shown, search), search === '' ? wrong : null);
  const active = open ?? wrong;
  return (
    <div className="grid items-start gap-6 large:grid-list-panel">
      <div className="flex min-w-0 flex-col gap-4">
        <TextField label={T.search} type="search" value={text} onChange={(event) => setText(event.target.value)} />
        <ShownFilter
          draft={draft}
          shown={search === '' ? shown : null}
          onShown={(next) => {
            setText('');
            setShown(next);
          }}
        />
        <ListStatus {...props} area={search === '' ? (AREAS.find((area) => area === shown) ?? null) : null} none={search !== '' && entities.length === 0} />
        <FieldProblem text={error('entities')} />
        {entities.length === 0 && search === '' && <p className="text-body-medium">{M.chosenNone}</p>}
        <ul aria-label={M.entities} className="flex flex-col gap-2">
          {entities.map((entity) => (
            <EntityRow
              key={entity}
              entity={entity}
              open={entity === active}
              onOpen={(on) => setOpen(on ? entity : null)}
              problem={entity === wrong ? error('fields') : undefined}
              {...props}
            />
          ))}
        </ul>
        <p className="text-body-small text-on-surface-variant">{M.privacy}</p>
      </div>
      <PreviewPanel draft={draft} entity={active ?? draft.datasets.at(-1)?.entity ?? null} />
    </div>
  );
}

function ShownFilter({ draft, shown, onShown }: { readonly draft: ConnectionDraft; readonly shown: Shown | null; readonly onShown: (shown: Shown) => void }) {
  const options: ReadonlyArray<{ readonly id: Shown; readonly label: string }> = [
    { id: 'chosen', label: M.showChosen(draft.datasets.length) },
    ...AREAS.map((area) => ({ id: area, label: C.areas[area] })),
    { id: 'all', label: M.showAll },
  ];
  return (
    <div role="group" aria-label={M.show} className="flex flex-wrap gap-2">
      {options.map(({ id, label }) => (
        <ToggleChip key={id} label={label} selected={id === shown} onChange={() => onShown(id)} />
      ))}
    </div>
  );
}

/** Cuántas van elegidas y, si se mira un área, el atajo para elegirla o quitarla entera. */
function ListStatus({ area, none, ...step }: StepProps & { readonly area: Area | null; readonly none: boolean }) {
  return (
    <div className="flex min-h-10 flex-wrap items-center justify-between gap-2">
      <p role="status" className="text-body-medium text-on-surface-variant">
        {none ? T.searchNone : T.chosenTotal(step.draft.datasets.length, ENTITIES.length)}
      </p>
      {area !== null && <AreaToggle area={area} {...step} />}
      {area === 'roles' && <p className="w-full text-body-medium text-on-surface-variant">{M.rolesHelp}</p>}
    </div>
  );
}

function AreaToggle({ area, draft, onDraft }: StepProps & { readonly area: Area }) {
  const all = entitiesOf(area);
  const complete = all.every((entity) => isVisible(draft, entity));
  const toggle = () => onDraft(all.reduce((next, entity) => (isVisible(next, entity) === complete ? withEntity(next, entity, !complete) : next), draft));
  return (
    <Button size="xs" aria-label={complete ? T.clearArea(C.areas[area]) : T.chooseArea(C.areas[area])} onClick={toggle}>
      {complete ? T.clearAll : T.chooseAll}
    </Button>
  );
}

interface EntityRowProps extends StepProps {
  readonly entity: Entity;
  readonly open: boolean;
  readonly onOpen: (open: boolean) => void;
  readonly problem: string | undefined;
}

function EntityRow({ entity, open, onOpen, problem, draft, onDraft }: EntityRowProps) {
  const id = useId();
  const dataset = draft.datasets.find((item) => item.entity === entity) ?? null;
  const total = entityFields(entity).length;
  const name = C.entities[entity];
  return (
    <li className={joinClasses('rounded-md border transition-colors', open ? 'border-primary' : 'border-outline-variant', dataset !== null && 'bg-surface-container-low')}>
      <div className="flex items-center gap-1 px-1">
        <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-1">
          <CheckboxControl
            checked={dataset !== null}
            aria-labelledby={`${id}-nombre`}
            aria-describedby={`${id}-campos`}
            onChange={(event) => {
              onDraft(withEntity(draft, entity, event.target.checked));
              // Al elegirla se abre: lo siguiente es decidir sus campos.
              onOpen(event.target.checked);
            }}
          />
          <span className="flex min-w-0 flex-col">
            <span id={`${id}-nombre`} className="text-body-large">
              {name}
            </span>
            <span id={`${id}-campos`} className="text-body-small text-on-surface-variant tabular-nums">
              {dataset === null ? M.fieldTotal(total) : M.fieldCount(datasetFields(dataset).length, total)}
            </span>
          </span>
        </label>
        <IconButton aria-label={open ? M.closeFields(name) : M.openFields(name)} aria-expanded={open} onClick={() => onOpen(!open)}>
          <Icon name={open ? 'expand_less' : 'expand_more'} />
        </IconButton>
      </div>
      {problem !== undefined && (
        <div className="px-3 pb-2">
          <FieldProblem text={problem} />
        </div>
      )}
      {open && (
        <div className="border-t border-outline-variant p-3">
          <FieldsTable draft={draft} entity={entity} dataset={dataset} onDataset={(next) => onDraft(withDataset(draft, next))} />
        </div>
      )}
    </li>
  );
}
