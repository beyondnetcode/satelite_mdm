import { SectionCard, SelectField } from '@suite/ui';
import { useState } from 'react';
import type { DataConnection } from '../../../domain/data-connection.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as M } from './composer-texts.ts';
import { FieldsTable } from './FieldsTable.tsx';
import { PreviewPanel } from './PreviewPanel.tsx';

/** El dataset de una conexión para consultarlo: los campos de cada entidad y el mensaje que producen. */
export function DataPanel({ connection }: { readonly connection: DataConnection }) {
  const [chosen, setChosen] = useState(0);
  const { datasets } = connection;
  const dataset = datasets[chosen] ?? datasets[0];
  if (dataset === undefined) return null;
  return (
    <div className="grid items-start gap-6 large:grid-list-panel">
      <SectionCard title={M.fieldsOf(C.entities[dataset.entity])}>
        {datasets.length > 1 && (
          <SelectField label={M.previewOf} options={datasets.map(({ entity }, index) => ({ id: String(index), name: C.entities[entity] }))} value={String(datasets.indexOf(dataset))} onChange={(event) => setChosen(Number(event.target.value))} />
        )}
        <FieldsTable draft={connection} entity={dataset.entity} dataset={dataset} />
      </SectionCard>
      <PreviewPanel draft={connection} entity={dataset.entity} />
    </div>
  );
}
