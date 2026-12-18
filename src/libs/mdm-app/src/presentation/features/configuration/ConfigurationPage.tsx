import { PageHeader } from '@suite/header';
import {
  DEFAULT_NETWORK,
  validateNetwork,
  validateNode,
  type AppConfig,
  type AppConfigurationPort,
  type CommunicationNode,
  type FieldProblem,
  type NetworkProfile,
  type NetworkSimulation,
} from '@suite/studio';
import { Button, Icon, InlineNotice, RadioGroup, Switch, TextField, useDocumentTitle, useSnackbar } from '@suite/ui';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMdmConfiguration } from '../../../application/configuration-context.ts';
import { BRANDING_PATH, MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { CONFIGURATION_TEXTS as T } from './texts.ts';

type Mode = 'inherit' | 'own';
/** Función y no constante: las etiquetas se leen al pintar, en el idioma actual. */
const modes = () =>
  [
    { value: 'inherit', label: T.inherit },
    { value: 'own', label: T.own },
  ] as const;

const errorOf = (problems: readonly FieldProblem[], field: string): string | undefined =>
  problems.find((problem) => problem.field === field)?.message;

/**
 * «Configuración de MDM» (Studio, D-053): lo propio de MDM en el tenant vigente —nodo de comunicación y simulación de red—.
 * Cada sección puede heredar de la configuración general (Studio, en la Shell) o fijar la suya. La marca no está aquí: es del
 * tenant y se administra en «Marca del tenant» (white labeling, D-054). Quién puede entrar se
 * decidirá después (G-654): hoy la ve todo rol.
 */
export function ConfigurationPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const port = useMdmConfiguration();
  return (
    <div className="flex flex-col gap-6 pb-12">
      <PageHeader title={T.title} help={MDM_PAGE_HELP.configuration} {...(port === null ? {} : { subtitle: T.tenant(port.tenant.name, port.tenant.code) })} />
      <BrandingShortcut />
      {port === null ? (
        <InlineNotice severity="info">{T.unavailable}</InlineNotice>
      ) : (
        <ConfigurationForm key={JSON.stringify(port.app)} port={port} />
      )}
    </div>
  );
}

/** El borrador inicial: lo propio de MDM si lo tiene; si hereda, lo que está en uso, para partir de ahí al fijarlo. */
function initialDraft({ app, resolved }: AppConfigurationPort) {
  const modeOf = (own: unknown): Mode => (own === null ? 'inherit' : 'own');
  return {
    nodeMode: modeOf(app.node),
    node: app.node ?? resolved.node,
    networkMode: modeOf(app.network),
    network: app.network ?? resolved.network,
  };
}

function ConfigurationForm({ port }: { readonly port: AppConfigurationPort }) {
  const snackbar = useSnackbar();
  const { resolved } = port;
  const [initial] = useState(() => initialDraft(port));
  const [nodeMode, setNodeMode] = useState<Mode>(initial.nodeMode);
  const [node, setNode] = useState<CommunicationNode>(initial.node);
  const [timeoutText, setTimeoutText] = useState(String(initial.node.timeoutMs));
  const [networkMode, setNetworkMode] = useState<Mode>(initial.networkMode);
  const [network, setNetwork] = useState<NetworkSimulation>(initial.network);
  const [latencyText, setLatencyText] = useState(String(initial.network.latencyMs));
  const [submitted, setSubmitted] = useState(false);

  const draftNode: CommunicationNode = { ...node, timeoutMs: Number(timeoutText) };
  const draftNetwork: NetworkSimulation = { ...network, latencyMs: Number(latencyText) };
  const nodeProblems = nodeMode === 'own' ? validateNode(draftNode) : [];
  const networkProblems = networkMode === 'own' ? validateNetwork(draftNetwork) : [];
  const show = (problems: readonly FieldProblem[], field: string) => (submitted ? errorOf(problems, field) : undefined);

  const save = () => {
    setSubmitted(true);
    if (nodeProblems.length + networkProblems.length > 0) {
      snackbar.show({ text: T.invalid });
      return;
    }
    const next: AppConfig = {
      version: 1,
      moduleCode: port.app.moduleCode,
      node: nodeMode === 'own' ? draftNode : null,
      network: networkMode === 'own' ? draftNetwork : null,
    };
    port.save(next);
    snackbar.show({ text: T.saved });
  };

  const reset = () => {
    port.reset();
    snackbar.show({ text: T.resetDone });
  };

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <NodeSection
        origin={T.origin[resolved.origin.node]}
        mode={nodeMode}
        onMode={setNodeMode}
        node={node}
        onNode={setNode}
        timeoutText={timeoutText}
        onTimeoutText={setTimeoutText}
        testNode={nodeMode === 'own' ? draftNode : resolved.node}
        error={(field) => show(nodeProblems, field)}
      />
      <NetworkSection
        origin={T.origin[resolved.origin.network]}
        mode={networkMode}
        onMode={setNetworkMode}
        network={network}
        onNetwork={setNetwork}
        latencyText={latencyText}
        onLatencyText={setLatencyText}
        error={(field) => show(networkProblems, field)}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="filled" type="submit">
          {T.save}
        </Button>
        <Button variant="outlined" onClick={reset}>
          {T.reset}
        </Button>
      </div>
    </form>
  );
}

interface SectionBase {
  readonly origin: string;
  readonly mode: Mode;
  readonly onMode: (mode: Mode) => void;
  readonly error: (field: string) => string | undefined;
}

function NodeSection({
  origin,
  mode,
  onMode,
  node,
  onNode,
  timeoutText,
  onTimeoutText,
  testNode,
  error,
}: SectionBase & {
  readonly node: CommunicationNode;
  readonly onNode: (node: CommunicationNode) => void;
  readonly timeoutText: string;
  readonly onTimeoutText: (text: string) => void;
  readonly testNode: CommunicationNode;
}) {
  return (
    <Section title={T.node.title} origin={origin}>
      <RadioGroup legend={T.node.legend} options={modes()} value={mode} onChange={onMode} />
      {mode === 'own' && (
        <div className="grid gap-4 medium:grid-cols-2">
          <RadioGroup
            legend={T.node.dataSource}
            options={[
              { value: 'mock', label: T.node.mock },
              { value: 'http', label: T.node.http },
            ]}
            value={node.dataSource}
            onChange={(dataSource) => onNode({ ...node, dataSource })}
          />
          <div className="flex flex-col gap-4">
            <TextField
              label={T.node.baseUrl}
              required
              help={T.node.baseUrlHelp}
              value={node.baseUrl}
              onChange={(event) => onNode({ ...node, baseUrl: event.target.value.trim() })}
              error={error('baseUrl')}
            />
            <TextField
              label={T.node.timeout}
              required
              inputMode="numeric"
              value={timeoutText}
              onChange={(event) => onTimeoutText(event.target.value)}
              error={error('timeoutMs')}
            />
            <Switch
              label={T.node.retry}
              description={T.node.retryHelp}
              active={node.retryReads}
              onChange={(retryReads) => onNode({ ...node, retryReads })}
            />
          </div>
        </div>
      )}
      <ConnectionTest node={testNode} />
    </Section>
  );
}

function NetworkSection({
  origin,
  mode,
  onMode,
  network,
  onNetwork,
  latencyText,
  onLatencyText,
  error,
}: SectionBase & {
  readonly network: NetworkSimulation;
  readonly onNetwork: (network: NetworkSimulation) => void;
  readonly latencyText: string;
  readonly onLatencyText: (text: string) => void;
}) {
  return (
    <Section title={T.network.title} origin={origin}>
      <RadioGroup legend={T.network.legend} options={modes()} value={mode} onChange={onMode} />
      {mode === 'own' && (
        <div className="grid gap-4 medium:grid-cols-2">
          <RadioGroup<NetworkProfile>
            legend={T.network.profile}
            help={T.network.help}
            options={[
              { value: 'normal', label: T.network.normal },
              { value: 'slow', label: T.network.slow },
              { value: 'offline', label: T.network.offline },
            ]}
            value={network.profile}
            onChange={(profile) => {
              onNetwork({ ...network, profile });
              if (profile === 'normal') onLatencyText(String(DEFAULT_NETWORK.latencyMs));
              if (profile === 'slow') onLatencyText('2500');
            }}
          />
          <TextField
            label={T.network.latency}
            required
            inputMode="numeric"
            value={latencyText}
            onChange={(event) => onLatencyText(event.target.value)}
            error={error('latencyMs')}
          />
        </div>
      )}
    </Section>
  );
}

/** Acceso a la marca del tenant, que vive en su propia pantalla (white labeling, D-054). */
function BrandingShortcut() {
  return (
    <Link
      to={BRANDING_PATH}
      className="state-layer flex items-center gap-4 rounded-lg border border-outline-variant p-4 text-on-surface medium:p-6"
    >
      <Icon name="palette" />
      <span className="flex flex-1 flex-col">
        <span className="text-title-medium">{T.brandingLink.title}</span>
        <span className="text-body-medium text-on-surface-variant">{T.brandingLink.description}</span>
      </span>
      <Icon name="navigate_next" />
    </Link>
  );
}

function Section({ title, origin, children }: { readonly title: string; readonly origin: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-lg bg-surface-container-low p-4 medium:p-6">
      <div>
        <h2 id={id} className="text-title-large">
          {title}
        </h2>
        <p className="text-body-medium text-on-surface-variant">{T.inUse(origin)}</p>
      </div>
      {children}
    </section>
  );
}

type TestState = { readonly kind: 'idle' } | { readonly kind: 'testing' } | { readonly kind: 'done'; readonly ok: boolean; readonly text: string };

function ConnectionTest({ node }: { readonly node: CommunicationNode }) {
  const [state, setState] = useState<TestState>({ kind: 'idle' });
  const run = async () => {
    if (node.dataSource === 'mock') {
      setState({ kind: 'done', ok: true, text: T.node.mockOk });
      return;
    }
    setState({ kind: 'testing' });
    try {
      const response = await fetch(node.baseUrl, { method: 'GET', credentials: 'include', signal: AbortSignal.timeout(node.timeoutMs) });
      setState({ kind: 'done', ok: true, text: T.node.reachable(response.status) });
    } catch {
      setState({ kind: 'done', ok: false, text: T.node.unreachable });
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button variant="tonal" pending={state.kind === 'testing'} onClick={() => void run()}>
          {state.kind === 'testing' ? T.node.testing : T.node.test}
        </Button>
      </div>
      {state.kind === 'done' && (
        <InlineNotice severity={state.ok ? 'info' : 'error'} announce>
          {state.text}
        </InlineNotice>
      )}
    </div>
  );
}
