import { hasProblemCode, type MdmErrorCode, type Tenant } from '@mdm/contracts';
import { ErrorSummary, InlineNotice, useSnackbar } from '@suite/ui';
import { useId, useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite, useLoadedVersion } from '../../../application/party-writes.ts';
import type { TenantCache } from '../../../application/tenant-queries.ts';
import { fieldMessage } from '../../common/field-messages.ts';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem, problemSentence } from '../../common/problem-text.ts';
import { PartyPicker, type PickedParty } from '../party/dialogs/PartyPicker.tsx';
import { TENANT_DIALOG_TEXTS as T } from './texts.ts';

/** `422` y `409` de T-08 que se pintan en el buscador: tienen que ver con la organización elegida. */
const ORGANIZATION_CODES: readonly MdmErrorCode[] = ['tenant.party_not_found', 'tenant.party_not_organization', 'tenant.party_not_linkable', 'tenant.party_already_linked'];

interface Props {
  readonly tenant: Tenant;
  readonly cache: TenantCache;
  readonly onClose: () => void;
}

/**
 * «Vincular a organización» (T-08, ADR-0270 D3): elegir una organización existente con el buscador de MDM. Si el
 * Tenant tiene sedes propias abiertas, avisa de que no se reemplazan y quedará una propuesta de sedes (DP-TEN-02 b).
 */
export function LinkOrganizationDialog({ tenant, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const formId = useId();
  const loaded = useLoadedVersion(tenant.version, cache);
  const [picked, setPicked] = useState<PickedParty | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const saved = useRef(false);
  const openBranches = tenant.branches.filter((branch) => !branch.isClosed).length;
  const fieldId = `${formId}-organization`;

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    if (picked === null) {
      setError(fieldMessage('organization', { kind: 'required' }));
      return { kind: 'invalid' };
    }
    const outcome = await attemptWrite(() => gateway.linkTenantOrganization(tenant.id, { partyId: picked.id }, loaded.version));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.linked(tenant.code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (ORGANIZATION_CODES.some((code) => hasProblemCode(outcome.error, code))) {
      setError(problemSentence(outcome.error));
      return { kind: 'invalid' };
    }
    logProblem('T-08', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <FormSheet
      title={T.linkTitle(tenant.code)}
      formId={formId}
      submitLabel={T.linkSubmit}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={picked !== null}
      onClose={onClose}
      notices={
        <>
          <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={loaded.reloading} context={{ notFoundSubject: 'el inquilino' }} />
          <ErrorSummary errors={submit.state.kind === 'invalid' && error !== undefined ? [{ fieldId, message: error }] : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <p className="text-body-medium text-on-surface-variant">{T.linkBody}</p>
      {openBranches > 0 && <InlineNotice severity="warning" title={T.linkPendingNotice(openBranches)} />}
      <PartyPicker
          fieldId={fieldId}
          excludeId=""
          picked={picked}
          onPick={(party) => {
            setPicked(party);
            setError(undefined);
          }}
          error={error}
          readOnly={submit.pending}
          texts={{ label: T.organization, help: T.organizationHelp, empty: T.noMatches }}
        />
    </FormSheet>
  );
}
