import { PageHeader } from '@suite/header';
import {
  DEFAULT_BRANDING,
  DEFAULT_NETWORK,
  LOGO_DATA_URL_MAX,
  validateBranding,
  validateNetwork,
  validateNode,
  type AppConfig,
  type AppConfigurationPort,
  type CommunicationNode,
  type FieldProblem,
  type NetworkProfile,
  type NetworkSimulation,
  type TenantBranding,
} from '@suite/studio';
import { BrandingContext, Button, InlineNotice, Logo, RadioGroup, Switch, TextField, useDocumentTitle, useSnackbar } from '@suite/ui';
import { useId, useState, type ChangeEvent, type ReactNode } from 'react';
import { useMdmConfiguration } from '../../../application/configuration-context.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { CONFIGURATION_TEXTS as T } from './texts.ts';

type Mode = 'inherit' | 'own';
const MODES = [
  { value: 'inherit', label: T.inherit },
  { value: 'own', label: T.own },
] as const;

const errorOf = (problems: readonly FieldProblem[], field: string): string | undefined =>
  problems.find((problem) => problem.field === field)?.message;

/**
 * «Configuración de MDM» (Studio, D-053): lo propio de MDM en el tenant vigente —marca, nodo de comunicación y simulación de
 * red—. Cada sección puede heredar de la configuración general (Studio, en la Shell) o fijar la suya. Quién puede entrar se
 * decidirá después (G-654): hoy la ve todo rol.
 */
export function ConfigurationPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const port = useMdmConfiguration();
  return (
    <div className="flex flex-col gap-6 pb-12">
      <PageHeader title={T.title} help={MDM_PAGE_HELP.configuration} {...(port === null ? {} : { subtitle: T.tenant(port.tenant.name, port.tenant.code) })} />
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
    brandingMode: modeOf(app.branding),
    branding: app.branding ?? resolved.branding,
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
  const [brandingMode, setBrandingMode] = useState<Mode>(initial.brandingMode);
  const [branding, setBranding] = useState<TenantBranding>(initial.branding);
  const [nodeMode, setNodeMode] = useState<Mode>(initial.nodeMode);
  const [node, setNode] = useState<CommunicationNode>(initial.node);
  const [timeoutText, setTimeoutText] = useState(String(initial.node.timeoutMs));
  const [networkMode, setNetworkMode] = useState<Mode>(initial.networkMode);
  const [network, setNetwork] = useState<NetworkSimulation>(initial.network);
  const [latencyText, setLatencyText] = useState(String(initial.network.latencyMs));
  const [submitted, setSubmitted] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  const draftNode: CommunicationNode = { ...node, timeoutMs: Number(timeoutText) };
  const draftNetwork: NetworkSimulation = { ...network, latencyMs: Number(latencyText) };
  const brandingProblems = brandingMode === 'own' ? validateBranding(branding) : [];
  const nodeProblems = nodeMode === 'own' ? validateNode(draftNode) : [];
  const networkProblems = networkMode === 'own' ? validateNetwork(draftNetwork) : [];
  const show = (problems: readonly FieldProblem[], field: string) => (submitted ? errorOf(problems, field) : undefined);

  const save = () => {
    setSubmitted(true);
    if (brandingProblems.length + nodeProblems.length + networkProblems.length > 0 || logoError !== null) {
      snackbar.show({ text: T.invalid });
      return;
    }
    const next: AppConfig = {
      version: 1,
      moduleCode: port.app.moduleCode,
      branding: brandingMode === 'own' ? branding : null,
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

  const previewBranding = brandingMode === 'own' ? branding : (port.general?.branding ?? DEFAULT_BRANDING);

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <BrandingSection
        origin={T.origin[resolved.origin.branding]}
        mode={brandingMode}
        onMode={setBrandingMode}
        branding={branding}
        onBranding={setBranding}
        preview={previewBranding}
        error={(field) => (field === 'logoUrl' && logoError !== null ? logoError : show(brandingProblems, field))}
        onLogoError={setLogoError}
      />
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

function BrandingSection({
  origin,
  mode,
  onMode,
  branding,
  onBranding,
  preview,
  error,
  onLogoError,
}: SectionBase & {
  readonly branding: TenantBranding;
  readonly onBranding: (branding: TenantBranding) => void;
  readonly preview: TenantBranding;
  readonly onLogoError: (message: string | null) => void;
}) {
  return (
    <Section title={T.branding.title} origin={origin}>
      <RadioGroup legend={T.branding.legend} options={MODES} value={mode} onChange={onMode} />
      {mode === 'own' && (
        <div className="grid gap-4 medium:grid-cols-2">
          <TextField
            label={T.branding.companyName}
            required
            value={branding.companyName}
            onChange={(event) => onBranding({ ...branding, companyName: event.target.value })}
            error={error('companyName')}
          />
          <TextField
            label={T.branding.productName}
            required
            help={T.branding.productHelp}
            value={branding.productName}
            onChange={(event) => onBranding({ ...branding, productName: event.target.value })}
            error={error('productName')}
          />
          <ColorField value={branding.brandColor} onChange={(brandColor) => onBranding({ ...branding, brandColor })} error={error('brandColor')} />
          <LogoField
            value={branding.logoUrl}
            onChange={(logoUrl) => onBranding({ ...branding, logoUrl })}
            error={error('logoUrl')}
            onError={onLogoError}
          />
        </div>
      )}
      <div className="flex items-center gap-4 rounded-medium border border-outline-variant p-4">
        <span className="text-label-large text-on-surface-variant">{T.branding.preview}</span>
        <BrandingContext value={preview}>
          <Logo shape="isotype" background="light" size="bar" informative />
        </BrandingContext>
        <span className="text-title-medium">{preview.productName}</span>
      </div>
    </Section>
  );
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
      <RadioGroup legend={T.node.legend} options={MODES} value={mode} onChange={onMode} />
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
      <RadioGroup legend={T.network.legend} options={MODES} value={mode} onChange={onMode} />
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

function Section({ title, origin, children }: { readonly title: string; readonly origin: string; readonly children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-large bg-surface-container-low p-4 medium:p-6">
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

const HEX = /^#[0-9a-f]{6}$/iu;

/** Color de marca: selector y texto `#rrggbb`. Vacío: el color de marca de la hoja de estilos. */
function ColorField({
  value,
  onChange,
  error,
}: {
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
  readonly error: string | undefined;
}) {
  const valid = value !== null && HEX.test(value);
  return (
    <div className="flex items-start gap-3">
      <input
        key={valid ? 'valido' : 'vacio'}
        type="color"
        aria-label={`${T.branding.brandColor}: selector`}
        {...(valid ? { value } : {})}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 size-12 shrink-0 cursor-pointer rounded-small border border-outline bg-transparent"
      />
      <TextField
        label={T.branding.brandColor}
        help={T.branding.colorHelp}
        value={value ?? ''}
        onChange={(event) => {
          const text = event.target.value.trim();
          onChange(text === '' ? null : text);
        }}
        error={error}
        className="flex-1"
      />
    </div>
  );
}

function LogoField({
  value,
  onChange,
  error,
  onError,
}: {
  readonly value: string | null;
  readonly onChange: (value: string | null) => void;
  readonly error: string | undefined;
  readonly onError: (message: string | null) => void;
}) {
  const inputId = useId();
  const helpId = `${inputId}-ayuda`;
  const read = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) return;
    const reader = new FileReader();
    reader.addEventListener('load', () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.length > LOGO_DATA_URL_MAX) {
        onError(T.branding.tooLarge);
        return;
      }
      onError(null);
      onChange(result);
    });
    reader.readAsDataURL(file);
  };
  return (
    <div className="flex flex-col gap-2">
      <span className="text-body-small text-on-surface-variant">{T.branding.logo}</span>
      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor={inputId}
          className="state-layer inline-flex min-h-10 cursor-pointer items-center rounded-full border border-outline px-4 text-label-large text-primary"
        >
          {T.branding.chooseLogo}
        </label>
        <input
          id={inputId}
          type="file"
          accept="image/png,image/jpeg,image/svg+xml,image/webp,image/gif"
          className="sr-only"
          aria-describedby={helpId}
          onChange={read}
        />
        {value !== null && (
          <Button variant="text" onClick={() => onChange(null)}>
            {T.branding.removeLogo}
          </Button>
        )}
      </div>
      <p id={helpId} className={error === undefined ? 'text-body-small text-on-surface-variant' : 'text-body-small text-error'}>
        {error ?? T.branding.logoHelp}
      </p>
    </div>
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
