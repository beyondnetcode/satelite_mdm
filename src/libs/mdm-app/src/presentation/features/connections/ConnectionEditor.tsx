import { Button, DockedActionBar, InlineNotice, MultiMasterDataField, RadioGroup, TextField, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { DATASET_PARTIES } from '../../../application/connection-samples.ts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { mdmQueries } from '../../../application/queries.ts';
import { useMdmSession } from '../../../application/session-context.ts';
import { CATALOG } from '../../../domain/connection-catalog.ts';
import { DELIVERIES, EMPTY_DRAFT, brokerOf, draftProblems, hasOrganizationData, needsPassword, usesWebhook, type ConnectionDraft, type DataConnection, type Delivery, type DraftProblem } from '../../../domain/data-connection.ts';
import { BrokerAccess, DestinationStep } from './BrokerSteps.tsx';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as M } from './composer-texts.ts';
import { DatasetStep } from './DatasetStep.tsx';
import type { StepProps } from './editor-step.ts';
import { OptionCards, type CardOption } from './OptionCards.tsx';
import { ReviewStep } from './ReviewStep.tsx';
import { STEP_IDS, StepNavigation, type StepId, type StepState } from './StepNavigation.tsx';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

const DELIVERY_ICONS: Readonly<Record<Delivery, CardOption<Delivery>['icon']>> = { webhook: 'send', feed: 'refresh', kafka: 'table_rows', rabbitmq: 'list_alt' };
const isBroker = (delivery: Delivery): boolean => delivery === 'kafka' || delivery === 'rabbitmq';

/** El nombre y cómo se conecta: si guarda una copia, además cómo le llegan los cambios. */
function ConnectionStep({ draft, onDraft, error }: StepProps) {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <TextField label={T.name} required help={T.nameHelp} value={draft.name} onChange={(event) => onDraft({ ...draft, name: event.target.value })} error={error('name')} />
      <OptionCards
        legend={T.consumptionLegend}
        hideLegend
        options={[
          { value: 'projection', icon: 'storage', ...M.option.projection },
          { value: 'api', icon: 'public', ...M.option.api },
        ]}
        value={draft.consumption}
        onChange={(consumption) => onDraft({ ...draft, consumption })}
      />
      {draft.consumption === 'projection' && (
        <OptionCards
          legend={T.deliveryLegend}
          options={DELIVERIES.map((value) => ({ value, icon: DELIVERY_ICONS[value], ...M.option[value], ...(isBroker(value) ? { note: M.higherPlans } : {}) }))}
          value={draft.delivery}
          onChange={(delivery) => onDraft({ ...draft, delivery })}
        />
      )}
    </div>
  );
}

interface DeliveryStepProps extends StepProps {
  readonly password: string;
  readonly onPassword: (password: string) => void;
  readonly kept: boolean;
}

/** A dónde manda MDM los cambios: la dirección del webhook, o el bróker del tenant y sus topics o colas. */
function DeliveryStep({ password, onPassword, kept, ...step }: DeliveryStepProps) {
  const { draft, onDraft, error } = step;
  const broker = brokerOf(draft);
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {broker === null ? (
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
      ) : (
        <>
          <BrokerAccess {...step} broker={broker} password={password} onPassword={onPassword} kept={kept} />
          <DestinationStep {...step} broker={broker} />
        </>
      )}
    </div>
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
    <section aria-label={M.filterTitle} className="flex max-w-3xl flex-col gap-3 border-t border-outline-variant pt-6">
      <h3 className="text-title-medium">{M.filterTitle}</h3>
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
    </section>
  );
}

/** Con la API en línea y la consulta de cambios es el sistema del tenant quien pregunta: no hay entrega que configurar. */
const stepsOf = (draft: ConnectionDraft): readonly StepId[] => STEP_IDS.filter((id) => id !== 'delivery' || usesWebhook(draft) || brokerOf(draft) !== null);

const STEP_OF: Readonly<Record<DraftProblem, StepId>> = {
  name: 'connection',
  entities: 'dataset',
  fields: 'dataset',
  organizations: 'dataset',
  url: 'delivery',
  servers: 'delivery',
  virtualHost: 'delivery',
  user: 'delivery',
  password: 'delivery',
  destination: 'delivery',
};

interface ConnectionEditorProps {
  /** La conexión que se edita; `null` al crear. */
  readonly current: DataConnection | null;
  readonly onSave: (draft: ConnectionDraft) => void;
  readonly onCancel: () => void;
}

/**
 * Alta y edición de una conexión, una pregunta por paso: cómo se conecta, qué datos recibe, dónde se entregan y un repaso final. Lo que
 * falta se marca al salir de un paso, no antes. La contraseña del bróker se pide pero no sale de aquí: el prototipo no la envía ni la guarda.
 */
export function ConnectionEditor({ current, onSave, onCancel }: ConnectionEditorProps) {
  const snackbar = useSnackbar();
  const [draft, setDraft] = useState<ConnectionDraft>(current ?? EMPTY_DRAFT);
  const [password, setPassword] = useState('');
  const [step, setStep] = useState<StepId>('connection');
  /** Los pasos de los que ya se salió: solo en ellos se marca lo que falta. */
  const [left, setLeft] = useState<ReadonlySet<StepId>>(new Set());
  const steps = stepsOf(draft);
  const passwordNeeded = needsPassword(current, draft);
  const problems = draftProblems(draft, passwordNeeded && password === '');
  const isWrong = (id: StepId) => problems.some((problem) => STEP_OF[problem] === id);
  const error = (problem: DraftProblem) => (left.has(STEP_OF[problem]) && problems.includes(problem) ? T.problems[problem] : undefined);
  const props: StepProps = { draft, onDraft: setDraft, error };
  const title = current === null ? T.editor.create : T.editor.edit;
  const position = steps.indexOf(step);
  const last = step === 'review';
  const stateOf = (id: StepId): StepState => {
    if (!left.has(id)) return 'pending';
    return isWrong(id) ? 'wrong' : 'done';
  };
  const go = (next: StepId) => {
    setLeft((before) => new Set([...before, step]));
    setStep(next);
  };
  const forward = () => {
    if (isWrong(step)) {
      setLeft((before) => new Set([...before, step]));
      snackbar.show({ text: T.invalid });
    } else go(steps[position + 1] ?? 'review');
  };
  /** Con algo pendiente se abre el primer paso por corregir, con sus errores a la vista. */
  const save = () => {
    const wrong = steps.find(isWrong);
    if (wrong === undefined) {
      onSave(draft);
      return;
    }
    setLeft(new Set(steps));
    setStep(wrong);
    snackbar.show({ text: T.invalid });
  };
  return (
    <form
      noValidate
      aria-label={title}
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (last) save();
        else forward();
      }}
    >
      <div className="flex flex-col gap-2">
        <p className="eyebrow text-on-surface-variant">{title}</p>
        <StepNavigation steps={steps.map((id) => ({ id, state: stateOf(id) }))} current={step} onStep={go} />
      </div>
      <StepHeading key={step} step={step} first={left.size === 0} />
      {step === 'connection' && <ConnectionStep {...props} />}
      {step === 'dataset' && (
        <>
          <DatasetStep {...props} />
          {hasOrganizationData(draft) && <FilterStep {...props} />}
        </>
      )}
      {step === 'delivery' && <DeliveryStep {...props} password={password} onPassword={setPassword} kept={!passwordNeeded} />}
      {last && <ReviewStep draft={draft} onStep={go} />}
      <DockedActionBar note={<Button onClick={onCancel}>{T.cancel}</Button>} className="rounded-md">
        {position > 0 && (
          <Button variant="outlined" onClick={() => go(steps[position - 1] ?? 'connection')}>
            {M.previous}
          </Button>
        )}
        <Button variant="filled" type="submit">
          {last ? (current === null ? T.create : T.save) : M.next}
        </Button>
      </DockedActionBar>
    </form>
  );
}

/** Al cambiar de paso el foco va a su pregunta, para que el teclado y el lector de pantalla empiecen por ella. */
function StepHeading({ step, first }: { readonly step: StepId; readonly first: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!first) heading.current?.focus();
    // Solo al montar: cada paso trae su propio título.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `first` decide solo la primera vez
  }, []);
  return (
    <div className="flex max-w-3xl flex-col gap-1">
      <h2 ref={heading} tabIndex={-1} className="text-headline-small outline-none">
        {M.question[step]}
      </h2>
      <p className="text-body-medium text-on-surface-variant">{M.hint[step]}</p>
    </div>
  );
}
