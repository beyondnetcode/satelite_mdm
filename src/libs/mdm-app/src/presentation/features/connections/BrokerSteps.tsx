import { Button, RadioGroup, SelectField, TextField } from '@suite/ui';
import { demoEdgeAddress } from '../../../application/demo-edge-client.ts';
import { EMPTY_BROKER, MECHANISMS, isDestination, type Broker, type BrokerTarget } from '../../../domain/broker-target.ts';
import { entityEvent } from '../../../domain/connection-catalog.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
import { COMPOSER_TEXTS as M } from './composer-texts.ts';
import type { StepProps } from './editor-step.ts';
import { CONNECTIONS_TEXTS as T } from './texts.ts';

interface BrokerStepProps extends StepProps {
  readonly broker: Broker;
}

interface BrokerAccessProps extends BrokerStepProps {
  readonly password: string;
  readonly onPassword: (password: string) => void;
  /** Hay una contraseña guardada que sigue valiendo si no se escribe otra. */
  readonly kept: boolean;
}

/** Dónde está el bróker del tenant y con qué usuario entra MDM. */
export function BrokerAccess({ broker, draft, onDraft, error, password, onPassword, kept }: BrokerAccessProps) {
  const target = draft.broker;
  const change = (changes: Partial<BrokerTarget>) => onDraft({ ...draft, broker: { ...target, ...changes } });
  return (
    <>
      <TextField
        label={T.servers[broker]}
        required
        help={demoEdgeAddress() === null || broker !== 'kafka' ? T.serversHelp[broker] : `${T.serversHelp.kafka} ${T.localHelp}`}
        placeholder={broker === 'kafka' ? 'kafka.example.com:9093' : 'rabbitmq.example.com:5671'}
        value={target.servers}
        onChange={(event) => change({ servers: event.target.value })}
        error={error('servers')}
      />
      {broker === 'kafka' ? (
        <SelectField
          label={T.mechanism}
          required
          options={MECHANISMS.map((id) => ({ id, name: id }))}
          value={target.mechanism}
          onChange={(event) => change({ mechanism: MECHANISMS.find((id) => id === event.target.value) ?? EMPTY_BROKER.mechanism })}
        />
      ) : (
        <TextField label={T.virtualHost} required value={target.virtualHost} onChange={(event) => change({ virtualHost: event.target.value.trim() })} error={error('virtualHost')} />
      )}
      <TextField label={T.user} required autoComplete="off" help={T.userHelp[broker]} value={target.user} onChange={(event) => change({ user: event.target.value })} error={error('user')} />
      <TextField
        label={T.password}
        type="password"
        required={!kept}
        autoComplete="new-password"
        help={kept ? T.passwordKept : T.passwordHelp}
        value={password}
        onChange={(event) => onPassword(event.target.value)}
        error={error('password')}
      />
    </>
  );
}

/** En qué topic o cola se deja cada mensaje: uno para todo o uno por entidad visible. */
export function DestinationStep({ broker, draft, onDraft, error }: BrokerStepProps) {
  const target = draft.broker;
  const change = (changes: Partial<BrokerTarget>) => onDraft({ ...draft, broker: { ...target, ...changes } });
  /** Con varios destinos, solo se marca el que está mal. */
  const errorOf = (name: string) => (isDestination(broker, name) ? undefined : error('destination'));
  /** Los nombres que tendrían en la suite; el tenant puede poner los suyos. */
  const suggest = () => change(target.separate ? { destinations: Object.fromEntries(draft.datasets.map(({ entity }) => [entity, entityEvent(entity)])) } : { destination: 'mdm.events' });
  return (
    <section aria-label={T.destinationStep(broker)} className="flex flex-col gap-3">
      <h3 className="text-title-medium">{T.destinationStep(broker)}</h3>
      <p className="text-body-medium text-on-surface-variant">{T.destinationHelp[broker]}</p>
      <RadioGroup
        legend={T.destinationLegend}
        options={[
          { value: 'one', label: T.destinationOne[broker] },
          { value: 'each', label: T.destinationEach[broker] },
        ]}
        value={target.separate ? 'each' : 'one'}
        onChange={(value) => change({ separate: value === 'each' })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="xs" variant="outlined" onClick={suggest}>
          {M.suggest}
        </Button>
        <p className="text-body-small text-on-surface-variant">{M.suggestHelp}</p>
      </div>
      {!target.separate && (
        <TextField label={T.destination[broker]} required value={target.destination} onChange={(event) => change({ destination: event.target.value.trim() })} error={errorOf(target.destination)} />
      )}
      {target.separate &&
        draft.datasets.map(({ entity }) => {
          const name = target.destinations[entity] ?? '';
          return (
            <TextField
              key={entity}
              label={T.destinationOf(T.destination[broker], C.entities[entity])}
              required
              value={name}
              onChange={(event) => change({ destinations: { ...target.destinations, [entity]: event.target.value.trim() } })}
              error={errorOf(name)}
            />
          );
        })}
    </section>
  );
}
