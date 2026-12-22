import { RadioGroup, SectionCard, SelectField, TextField } from '@suite/ui';
import { EMPTY_BROKER, MECHANISMS, isDestination, type Broker, type BrokerTarget } from '../../../domain/broker-target.ts';
import { CATALOG_TEXTS as C } from './catalog-texts.ts';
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
        help={T.serversHelp[broker]}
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
export function DestinationStep({ broker, position, draft, onDraft, error }: BrokerStepProps & { readonly position: number }) {
  const target = draft.broker;
  const change = (changes: Partial<BrokerTarget>) => onDraft({ ...draft, broker: { ...target, ...changes } });
  /** Con varios destinos, solo se marca el que está mal. */
  const errorOf = (name: string) => (isDestination(broker, name) ? undefined : error('destination'));
  return (
    <SectionCard title={T.destinationStep(position, broker)}>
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
    </SectionCard>
  );
}
