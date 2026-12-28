import { Button, InlineNotice, SecondaryTabs, SectionCard, SelectField, TextField, formatDateTime, secondaryTabId, useSnackbar } from '@suite/ui';
import { useId, useState } from 'react';
import type { DataConnections } from '../../../application/data-connections.ts';
import { DEFAULT_PORTS, EMPTY_DATABASE, databaseProblems, isSchemaName, type DatabaseProblem, type DatabaseTarget } from '../../../domain/database-target.ts';
import type { DataConnection, EntityDataset } from '../../../domain/data-connection.ts';
import { applyScript, columnType, parentColumn, projectionScript, removeScript, tableColumns, tableName } from '../../../domain/projection-tables.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as M } from './composer-texts.ts';
import { engineOf, engineOptions } from './engine-options.ts';
import { OptionCards } from './OptionCards.tsx';
import { TechnicalText } from './TechnicalText.tsx';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

const L = M.tables;

type Way = 'database' | 'script';

interface TablesPanelProps {
  readonly connection: DataConnection;
  readonly store: DataConnections;
  /** Puede crear las tablas; si no, solo consulta el SQL. */
  readonly canMaintain: boolean;
}

/**
 * Las tablas donde el sistema del tenant guarda su copia: las crea MDM en la base que él indique (simulado) o las crea él con el SQL de su
 * motor. En los dos casos se ve antes qué se va a crear. La contraseña de la base no sale de esta pantalla.
 */
export function TablesPanel({ connection, store, canMaintain }: TablesPanelProps) {
  const [way, setWay] = useState<Way>(canMaintain ? 'database' : 'script');
  const [target, setTarget] = useState<DatabaseTarget>(connection.tables?.target ?? EMPTY_DATABASE);
  const change = (changes: Partial<DatabaseTarget>) => setTarget((before) => ({ ...before, ...changes }));
  const first = connection.datasets[0];
  return (
    <div className="flex flex-col gap-4 field-container-low">
      <SectionCard title={L.title}>
        <p className="max-w-3xl text-body-medium text-on-surface-variant">
          {L.intro} {first !== undefined && L.standard(parentColumn(first.entity))}
        </p>
        <TablesState connection={connection} />
        {canMaintain && (
          <OptionCards
            legend={L.how}
            options={[
              { value: 'database', icon: 'storage', ...L.database },
              { value: 'script', icon: 'content_copy', ...L.script },
            ]}
            value={way}
            onChange={setWay}
          />
        )}
        <div className="grid gap-x-4 gap-y-6 pt-4 medium:grid-cols-2">
          <SelectField label={M.engine} options={engineOptions()} value={target.engine} onChange={(event) => change({ engine: engineOf(event.target.value) })} />
          <TextField
            label={M.schema}
            required
            help={M.schemaHelp[target.engine]}
            value={target.schema}
            onChange={(event) => change({ schema: event.target.value.trim() })}
            error={isSchemaName(target.schema) ? undefined : L.problems.schema}
          />
        </div>
        {way === 'database' && <DatabaseForm connection={connection} store={store} target={target} onChange={change} />}
        <p className="text-body-small text-on-surface-variant">{L.filling}</p>
      </SectionCard>
      {isSchemaName(target.schema) && <ScriptCard datasets={connection.datasets} target={target} />}
    </div>
  );
}

/** Si ya se crearon, dónde y cuándo; y si el dataset cambió después, que ya no coinciden. */
function TablesState({ connection: { tables, datasets } }: { readonly connection: DataConnection }) {
  if (tables === null) return null;
  if (tables.createdAt === null) return <InlineNotice severity="warning">{L.outdated}</InlineNotice>;
  const { server, database, schema } = tables.target;
  return <InlineNotice severity="info">{L.createdAt(datasets.length, `${server}/${database} (${schema})`, formatDateTime(tables.createdAt))}</InlineNotice>;
}

interface DatabaseFormProps {
  readonly connection: DataConnection;
  readonly store: DataConnections;
  readonly target: DatabaseTarget;
  readonly onChange: (changes: Partial<DatabaseTarget>) => void;
}

function DatabaseForm({ connection, store, target, onChange }: DatabaseFormProps) {
  const snackbar = useSnackbar();
  const [password, setPassword] = useState('');
  const [tried, setTried] = useState(false);
  const problems = databaseProblems(target, password === '');
  const error = (problem: DatabaseProblem) => (tried && problems.includes(problem) ? L.problems[problem] : undefined);
  const create = () => {
    setTried(problems.length > 0);
    if (problems.length > 0) {
      snackbar.show({ text: T.invalid });
      return;
    }
    store.createTables(connection, target);
    setPassword('');
    snackbar.show({ text: L.created });
  };
  return (
    <form
      noValidate
      aria-label={L.database.title}
      className="flex flex-col gap-4 pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        create();
      }}
    >
      <div className="grid gap-x-4 gap-y-6 medium:grid-cols-2">
        <TextField
          label={L.server}
          required
          help={L.serverHelp}
          placeholder={`db.example.com:${String(DEFAULT_PORTS[target.engine])}`}
          value={target.server}
          onChange={(event) => onChange({ server: event.target.value.trim() })}
          error={error('server')}
        />
        <TextField label={L.databaseName} required value={target.database} onChange={(event) => onChange({ database: event.target.value.trim() })} error={error('database')} />
        <TextField label={L.user} required autoComplete="off" help={L.userHelp} value={target.user} onChange={(event) => onChange({ user: event.target.value })} error={error('user')} />
        <TextField label={L.password} type="password" required autoComplete="new-password" help={L.passwordHelp} value={password} onChange={(event) => setPassword(event.target.value)} error={error('password')} />
      </div>
      <div>
        <Button variant="filled" type="submit">
          {connection.tables === null ? L.create : L.createAgain}
        </Button>
      </div>
    </form>
  );
}

const VIEWS = ['structure', 'create', 'apply', 'remove'] as const;
type View = (typeof VIEWS)[number];

/** Qué se crea y con qué sentencias se mantiene. «Crear» es una para toda la conexión; las demás, de una entidad. */
function ScriptCard({ datasets, target: { engine, schema } }: { readonly datasets: readonly EntityDataset[]; readonly target: DatabaseTarget }) {
  const baseId = useId();
  const [view, setView] = useState<View>('structure');
  const [chosen, setChosen] = useState(0);
  const dataset = datasets[chosen] ?? datasets[0];
  if (dataset === undefined) return null;
  return (
    <SectionCard title={L.scriptTitle}>
      <SecondaryTabs label={L.scriptTitle} baseId={baseId} panelId={`${baseId}-panel`} value={view} onChange={setView} items={VIEWS.map((id) => ({ id, label: L.show[id] }))} />
      <div role="tabpanel" id={`${baseId}-panel`} aria-labelledby={secondaryTabId(baseId, view)} className="flex min-w-0 flex-col gap-4">
        <p className="text-body-medium text-on-surface-variant">{L.showHelp[view]}</p>
        {view !== 'create' && datasets.length > 1 && (
          <SelectField label={M.fact.table} options={datasets.map(({ entity }, index) => ({ id: String(index), name: `${C.entities[entity]} · ${tableName(entity)}` }))} value={String(datasets.indexOf(dataset))} onChange={(event) => setChosen(Number(event.target.value))} />
        )}
        {view === 'structure' && <Columns dataset={dataset} engine={engine} />}
        {view === 'create' && (
          <>
            <TechnicalText label={L.scriptTitle} text={projectionScript(engine, schema, datasets)} fileName={`mdm-projection-${engine}.sql`} />
            <p className="text-body-small text-on-surface-variant">{engine === 'oracle' ? L.existingOracle : L.existing}</p>
          </>
        )}
        {view === 'apply' && <TechnicalText label={L.show.apply} text={applyScript(engine, schema, dataset)} />}
        {view === 'remove' && <TechnicalText label={L.show.remove} text={removeScript(engine, schema, dataset)} />}
      </div>
    </SectionCard>
  );
}

function Columns({ dataset, engine }: { readonly dataset: EntityDataset; readonly engine: DatabaseTarget['engine'] }) {
  const cell = 'py-2 pe-3 align-top wrap-anywhere';
  return (
    <table className="w-full table-fixed text-left text-body-medium">
      <caption className="sr-only">{tableName(dataset.entity)}</caption>
      <thead className="text-label-medium text-on-surface-variant">
        <tr className="border-b border-outline-variant">
          <th scope="col" className={cell}>
            {L.column.name}
          </th>
          <th scope="col" className={cell}>
            {L.column.type}
          </th>
          <th scope="col" className={cell}>
            {L.column.source}
          </th>
        </tr>
      </thead>
      <tbody translate="no">
        {tableColumns(dataset).map((column) => (
          <tr key={column.name} className="border-b border-outline-variant last:border-0">
            <th scope="row" className={cell}>
              <code>{column.name}</code>
            </th>
            <td className={cell}>
              <code className="text-body-small">{`${columnType(engine, column)}${column.nullable ? ' null' : ''}`}</code>
            </td>
            <td className={`${cell} text-on-surface-variant`}>{column.source === null ? L.own : <code className="text-body-small">{column.source}</code>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
