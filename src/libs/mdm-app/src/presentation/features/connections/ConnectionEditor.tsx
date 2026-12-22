import { Button, InlineNotice, MultiMasterDataField, RadioGroup, SectionCard, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { DATASET_PARTIES } from '../../../application/connection-samples.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { CATALOG } from '../../../domain/connection-catalog.ts';
import { EMPTY_DRAFT, brokerOf, draftProblems, hasOrganizationData, needsPassword, usesWebhook, type ConnectionDraft, type DataConnection, type DraftProblem } from '../../../domain/data-connection.ts';
import { BrokerAccess, DestinationStep } from './BrokerSteps.tsx';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { DatasetStep } from './DatasetStep.tsx';
import type { StepProps } from './editor-step.ts';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

interface ConsumptionStepProps extends StepProps {
  readonly password: string;
  readonly onPassword: (password: string) => void;
  readonly kept: boolean;
}

function ConsumptionStep({ password, onPassword, kept, ...step }: ConsumptionStepProps) {
  const { draft, onDraft, error } = step;
  const broker = brokerOf(draft);
  return (
    <SectionCard title={T.step.consumption}>
      <RadioGroup
        legend={T.consumptionLegend}
        options={[
          { value: 'projection', label: T.projectionOption },
          { value: 'api', label: T.apiOption },
        ]}
        value={draft.consumption}
        onChange={(consumption) => onDraft({ ...draft, consumption })}
      />
      {draft.consumption === 'projection' && (
        <RadioGroup
          legend={T.deliveryLegend}
          options={[
            { value: 'webhook', label: T.webhookOption },
            { value: 'feed', label: T.feedOption },
            { value: 'kafka', label: T.kafkaOption },
            { value: 'rabbitmq', label: T.rabbitOption },
          ]}
          value={draft.delivery}
          onChange={(delivery) => onDraft({ ...draft, delivery })}
        />
      )}
      {usesWebhook(draft) && (
        <TextField
          label={T.url}
          type="url"
          required
          help={T.urlHelp}
          placeholder="https://erp.example.com/mdm"
          value={draft.url}
          onChange={(event) => onDraft({ ...draft, url: event.target.value.trim() })}
          error={error('url')}
        />
      )}
      {broker !== null && <BrokerAccess {...step} broker={broker} password={password} onPassword={onPassword} kept={kept} />}
    </SectionCard>
  );
}

/** Las organizaciones del propio tenant, leídas del mismo gateway que el listado: el filtro nunca ofrece las de otro. */
function OrganizationsField({ draft, onDraft, error }: StepProps) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const parties = useQuery(mdmQueries.parties(gateway, role, DATASET_PARTIES));
  if (parties.isError) return <InlineNotice severity="error">{T.filterError}</InlineNotice>;
  const read = parties.data?.items.map((party) => ({ id: party.id, name: party.legalName })) ?? [];
  // Al editar, una organización ya elegida que no venga en la página leída sigue en la lista.
  const options = [...read, ...draft.organizations.filter((chosen) => !read.some((option) => option.id === chosen.id))];
  return (
    <MultiMasterDataField
      label={T.filterChoose}
      emptyText={T.filterEmpty}
      loading={parties.isPending}
      options={options}
      selection={draft.organizations.map((organization) => organization.id)}
      onValueChange={(ids) => onDraft({ ...draft, organizations: options.filter((option) => ids.includes(option.id)) })}
      error={error('organizations')}
    />
  );
}

function FilterStep(props: StepProps) {
  const { draft, onDraft } = props;
  const limited = draft.datasets.filter(({ entity }) => CATALOG[entity].ofOrganization).map(({ entity }) => C.entities[entity]);
  return (
    <SectionCard title={T.step.filter}>
      <p className="text-body-medium text-on-surface-variant">{T.filterHelp(limited.join(', '))}</p>
      <RadioGroup
        legend={T.filterLegend}
        options={[
          { value: 'all', label: T.filterAll },
          { value: 'some', label: T.filterSome },
        ]}
        value={draft.onlySome ? 'some' : 'all'}
        onChange={(value) => onDraft({ ...draft, onlySome: value === 'some' })}
      />
      {draft.onlySome && <OrganizationsField {...props} />}
    </SectionCard>
  );
}

interface ConnectionEditorProps {
  /** La conexión que se edita; `null` al crear. */
  readonly current: DataConnection | null;
  readonly onSave: (draft: ConnectionDraft) => void;
  readonly onCancel: () => void;
}

/**
 * Alta y edición de una conexión: contra qué se conecta, qué entidades y campos se ven, de qué organizaciones y, con el bróker del
 * tenant, dónde se deja cada mensaje. La contraseña del bróker se pide pero no sale de aquí: el prototipo no la envía ni la guarda.
 */
export function ConnectionEditor({ current, onSave, onCancel }: ConnectionEditorProps) {
  const snackbar = useSnackbar();
  const [draft, setDraft] = useState<ConnectionDraft>(current ?? EMPTY_DRAFT);
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const passwordNeeded = needsPassword(current, draft);
  const problems = draftProblems(draft, passwordNeeded && password === '');
  const broker = brokerOf(draft);
  const error = (problem: DraftProblem) => (submitted && problems.includes(problem) ? T.problems[problem] : undefined);
  const step: StepProps = { draft, onDraft: setDraft, error };
  const title = current === null ? T.editor.create : T.editor.edit;
  return (
    <form
      noValidate
      aria-label={title}
      className="flex max-w-3xl flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
        if (problems.length === 0) onSave(draft);
        else snackbar.show({ text: T.invalid });
      }}
    >
      <h2 className="text-headline-small">{title}</h2>
      <TextField label={T.name} required help={T.nameHelp} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} error={error('name')} />
      <ConsumptionStep {...step} password={password} onPassword={setPassword} kept={!passwordNeeded} />
      <DatasetStep {...step} />
      {hasOrganizationData(draft) && <FilterStep {...step} />}
      {broker !== null && draft.datasets.length > 0 && <DestinationStep {...step} broker={broker} position={hasOrganizationData(draft) ? 4 : 3} />}
      <div className="flex flex-wrap gap-2">
        <Button variant="filled" type="submit">
          {current === null ? T.create : T.save}
        </Button>
        <Button onClick={onCancel}>{T.cancel}</Button>
      </div>
    </form>
  );
}
