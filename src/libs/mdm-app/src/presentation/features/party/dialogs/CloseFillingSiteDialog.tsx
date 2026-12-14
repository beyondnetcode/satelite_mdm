import type { Establishment, FillingSite } from '@mdm/contracts';
import { InlineNotice, useSnackbar } from '@suite/ui';
import { useRef } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { ConfirmDialog } from '../../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../../common/problem-text.ts';
import { FILLING_SITE_DIALOG_TEXTS as T } from '../filling-site-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

interface Props extends PartyDialogProps {
  readonly establishment: Establishment;
  readonly site: FillingSite;
}

/**
 * «Cerrar lugar de llenado» (F-07, PROP-MDM-005 §3.6): confirmación terminal que dice que el cierre es definitivo, que el
 * código no se reutiliza (`INV-PTY-21`, `INV-PTY-23`) y cuántas zonas activas quedarán desactivadas. Sin motivo: F-07 no
 * tiene cuerpo, como P-22. Foco inicial en «Cancelar» (WCAG 3.3.4).
 */
export function CloseFillingSiteDialog({ party, cache, onClose, establishment, site }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedVersion(party.version, cache);
  const saved = useRef(false);
  const activeZones = site.zones.filter((zone) => zone.status === 'Active').length;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const outcome = await attemptWrite(() => gateway.closeFillingSite({ partyId: party.id, establishmentId: establishment.id, fillingSiteId: site.id }, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.closed(site.code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem('F-07', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={T.closeTitle(site.code)}
      confirmLabel={T.closeConfirm}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} context={{ notFoundSubject: 'el lugar de llenado' }} />}
    >
      <p className="text-body-large text-on-surface">{`${site.code} · ${site.name}`}</p>
      <p>{T.closeBody}</p>
      {activeZones > 0 && <InlineNotice severity="neutral">{T.closeZones(activeZones)}</InlineNotice>}
    </ConfirmDialog>
  );
}
