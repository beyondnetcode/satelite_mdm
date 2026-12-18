import { PageHeader } from '@suite/header';
import type { BrandingPort } from '@suite/studio';
import { Button, Icon, InlineNotice, LIMA, ModalDialog, Tabs, intlLocale, panelId, tabId, useDocumentTitle } from '@suite/ui';
import { useId, useState } from 'react';
import { useMdmBranding } from '../../../application/configuration-context.ts';
import { MDM_TITLE_SUFFIX } from '../../mdm-roots.ts';
import { MDM_PAGE_HELP } from '../../page-help-texts.ts';
import { BrandPreview } from './BrandPreview.tsx';
import { PANELS, type PanelId } from './panels.tsx';
import { BRANDING_TEXTS as T } from './texts.ts';
import { useBrandDraft, type BrandDraft, type Confirmation } from './use-brand-draft.ts';

const TAB_IDS: readonly PanelId[] = ['identity', 'assets', 'palette', 'typography', 'elements'];

/**
 * «Marca del tenant» (Studio, white labeling, D-054): el administrador del tenant define la identidad visual con la que la
 * suite se presenta —identidad, recursos gráficos, paleta, tipografía y elementos—, la ve en vivo, la guarda como borrador y
 * la publica cuando está lista, sin código ni despliegues. Quién puede entrar se decidirá después (G-654): hoy la ve todo rol.
 */
export function BrandingPage() {
  useDocumentTitle(T.title, MDM_TITLE_SUFFIX);
  const port = useMdmBranding();
  const [tab, setTab] = useState<PanelId>('identity');
  return (
    <div className="flex flex-col gap-6 pb-24">
      <PageHeader title={T.title} help={MDM_PAGE_HELP.branding} {...(port === null ? {} : { subtitle: T.tenant(port.tenant.name, port.tenant.code) })} />
      {port === null ? (
        <InlineNotice severity="info">{T.unavailable}</InlineNotice>
      ) : (
        // Se reinicia al publicar o al crear o descartar el borrador: el editor parte de lo guardado.
        <BrandingEditor key={`${String(port.record.revision)}|${String(port.hasDraft)}`} port={port} tab={tab} onTab={setTab} />
      )}
    </div>
  );
}

function BrandingEditor({ port, tab, onTab }: { readonly port: BrandingPort; readonly tab: PanelId; readonly onTab: (tab: PanelId) => void }) {
  const draft = useBrandDraft(port);
  const baseId = useId();
  const Panel = PANELS[tab];
  // Una pestaña se marca cuando tiene un error a la vista (tras intentar guardar o publicar, o al leer un archivo).
  const invalid = (id: PanelId) => draft.problems.some((problem) => problem.field.startsWith(SECTION_PREFIX[id]) && draft.error(problem.field) !== undefined);
  const fontReady = !draft.problems.some((problem) => problem.field.startsWith('typography.'));
  return (
    <>
      <StatusBar port={port} draft={draft} />
      <div className="grid items-start gap-6 large:grid-cols-5">
        <div className="flex min-w-0 flex-col gap-4 large:col-span-3">
          <Tabs
            label={T.sections}
            baseId={baseId}
            value={tab}
            onChange={(id) => onTab(TAB_IDS.find((candidate) => candidate === id) ?? 'identity')}
            items={TAB_IDS.map((id) => ({ id, label: T.tabs[id], invalid: invalid(id) }))}
          />
          <div role="tabpanel" id={panelId(baseId)} aria-labelledby={tabId(baseId, tab)} className="flex flex-col gap-4">
            <Panel draft={draft} />
          </div>
        </div>
        <div className="min-w-0 large:sticky large:top-24 large:col-span-2">
          <BrandPreview kit={draft.kit} fontReady={fontReady} />
        </div>
      </div>
      <ActionBar port={port} draft={draft} />
      <Confirmations draft={draft} />
    </>
  );
}

const SECTION_PREFIX: Readonly<Record<PanelId, string>> = {
  identity: 'identity.',
  assets: 'assets.',
  palette: 'palette.',
  typography: 'typography.',
  elements: 'elements.',
};

const when = (iso: string) => new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: LIMA }).format(new Date(iso));

function StatusBar({ port, draft }: { readonly port: BrandingPort; readonly draft: BrandDraft }) {
  const { record } = port;
  const published = record.publishedAt === null ? T.status.neverPublished : T.status.published(record.revision, when(record.publishedAt));
  const parts = [published];
  if (record.draftSavedAt !== null) parts.push(T.status.draftSaved(when(record.draftSavedAt)));
  if (draft.dirty) parts.push(T.status.unsaved);
  return (
    <div className="flex flex-col gap-2">
      <p role="status" className="text-body-medium text-on-surface-variant">
        {parts.join(' ')}
      </p>
      {port.previewing && <InlineNotice severity="info">{T.status.previewing}</InlineNotice>}
    </div>
  );
}

/** Acciones del borrador, fijas al pie para tenerlas a mano en cualquier pestaña. */
function ActionBar({ port, draft }: { readonly port: BrandingPort; readonly draft: BrandDraft }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center gap-2 border-t border-outline-variant bg-surface px-4 py-3 medium:-mx-6 medium:px-6">
      <Button variant="filled" onClick={() => draft.ask('publish')}>
        <Icon name="publish" />
        {T.actions.publish}
      </Button>
      <Button variant="tonal" onClick={draft.saveDraft}>
        {T.actions.saveDraft}
      </Button>
      <Button variant="outlined" onClick={draft.togglePreview}>
        <Icon name={port.previewing ? 'visibility_off' : 'visibility'} />
        {port.previewing ? T.actions.exitPreview : T.actions.previewApp}
      </Button>
      <span className="flex-1" />
      {port.hasDraft && (
        <Button variant="text" onClick={() => draft.ask('discard')}>
          {T.actions.discard}
        </Button>
      )}
      <Button variant="text" onClick={() => draft.ask('restore')}>
        <Icon name="undo" />
        {T.actions.restore}
      </Button>
    </div>
  );
}

const dialogs = (): Readonly<Record<Exclude<Confirmation, null>, { readonly title: string; readonly body: string; readonly confirm: string }>> => ({
  publish: { title: T.confirm.publishTitle, body: T.confirm.publishBody, confirm: T.actions.publish },
  discard: { title: T.confirm.discardTitle, body: T.confirm.discardBody, confirm: T.actions.discard },
  restore: { title: T.confirm.restoreTitle, body: T.confirm.restoreBody, confirm: T.actions.restore },
});

function Confirmations({ draft }: { readonly draft: BrandDraft }) {
  const open = draft.confirmation;
  const dialog = open === null ? null : dialogs()[open];
  const run = { publish: draft.publish, discard: draft.discard, restore: draft.restore };
  return (
    <ModalDialog
      open={dialog !== null}
      onClose={() => draft.ask(null)}
      title={dialog?.title ?? ''}
      actions={
        <>
          <Button variant="text" onClick={() => draft.ask(null)}>
            {T.confirm.cancel}
          </Button>
          <Button variant="text" onClick={() => open !== null && run[open]()}>
            {dialog?.confirm ?? ''}
          </Button>
        </>
      }
    >
      <p className="text-body-medium text-on-surface-variant">{dialog?.body ?? ''}</p>
    </ModalDialog>
  );
}
