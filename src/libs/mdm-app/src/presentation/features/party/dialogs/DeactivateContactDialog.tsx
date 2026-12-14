import type { PartyContact } from '@mdm/contracts';
import { InlineNotice, useSnackbar } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { useMdmGateway } from '../../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../../application/party-writes.ts';
import { mdmQueries } from '../../../../application/queries.ts';
import { ConfirmDialog } from '../../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../../common/problem-text.ts';
import { CONTACT_DIALOG_TEXTS as T, contactName } from '../contact-texts.ts';
import type { PartyDialogProps } from './party-dialog.ts';

interface Props extends PartyDialogProps {
  readonly contact: PartyContact;
}

/**
 * Confirmación de «Desactivar contacto» (P-29, API-MDM-002 0.20.0 §3.10): sin reactivación, así que el tono es el de
 * las terminales y el cuerpo lo dice. Si es el principal, avisa de que no se elige otro. Envía la versión de la Party con
 * la que se abrió; ante `412`, «Recargar y revisar». Foco inicial en «Cancelar» (WCAG 3.3.4).
 */
export function DeactivateContactDialog({ party, cache, onClose, contact }: Props) {
  const gateway = useMdmGateway();
  // El tipo se nombra por el catálogo (con los desactivados); sin él, por su código.
  const types = useQuery(mdmQueries.contactTypes(gateway));
  const name = contactName(contact);
  const typeName = types.data?.items.find((type) => type.code === contact.contactTypeCode)?.name ?? contact.contactTypeCode;
  const snackbar = useSnackbar();
  const loaded = useLoadedVersion(party.version, cache);
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const outcome = await attemptWrite(() => gateway.deactivateContact(party.id, contact.id, { reason: null }, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.deactivated(name) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem('P-29', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={T.deactivateTitle(name)}
      confirmLabel={T.deactivateConfirm}
      tone="danger"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={<WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} context={{ notFoundSubject: 'el contacto' }} />}
    >
      <p className="text-body-large text-on-surface">{`${name} · ${typeName}`}</p>
      <p>{T.deactivateBody}</p>
      {contact.isPrimary && <InlineNotice severity="neutral">{T.deactivatePrimary}</InlineNotice>}
    </ConfirmDialog>
  );
}
