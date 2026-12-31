import type { TenantCompany } from '@mdm/contracts';
import { ErrorSummary, useSnackbar } from '@suite/ui';
import { useId, useState } from 'react';
import { nullOnFailure } from '../../../application/loaded-item.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useSuiteTenantGateway } from '../../../application/suite-tenants.ts';
import { useToday } from '../../../application/tenant-region.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { FormSheet } from '../../common/dialogs/FormSheet.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { PartyPicker, type PickedParty } from '../party/dialogs/PartyPicker.tsx';
import { SUITE_TENANT_TEXTS as T } from './texts.ts';

/** El rol que debe tener vigente la empresa del tenant (D-080); el servidor lo comprueba igualmente. */
const COMPANY_ROLE = 'INTERNAL_COMPANY';

interface Props {
  readonly company: TenantCompany;
  /** Vuelve a leer P-32: tras escribir y ante un conflicto. */
  readonly refresh: () => Promise<TenantCompany>;
  readonly onClose: () => void;
}

interface CompanyWrite {
  readonly operation: string;
  readonly done: string;
  readonly write: (version: number | null) => Promise<unknown>;
  readonly valid: () => boolean;
}

/** Escribe con la versión con la que se abrió el diálogo; «Recargar y revisar» adopta la nueva sin cerrar. */
function useCompanyWrite({ company, refresh, onClose }: Props, { operation, done, write, valid }: CompanyWrite) {
  const snackbar = useSnackbar();
  const [version, setVersion] = useState(company.version);
  const [reloading, setReloading] = useState(false);
  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (!valid()) return { kind: 'invalid' };
    const outcome = await attemptWrite(() => write(version));
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    if (outcome.kind === 'rejected') {
      logProblem(operation, outcome.error);
      return { kind: 'failed', error: outcome.error };
    }
    await nullOnFailure(refresh)();
    snackbar.show({ text: done });
    onClose();
    return { kind: 'idle' };
  });
  async function reload(): Promise<void> {
    setReloading(true);
    const fresh = await nullOnFailure(refresh)();
    setReloading(false);
    if (fresh === null) return;
    setVersion(fresh.version);
    submit.dismiss();
  }
  return { submit, notice: <WriteNotice state={submit.state} onReload={() => void reload()} onDiscard={onClose} reloading={reloading} /> };
}

/** P-33: elegir o cambiar la empresa del tenant. */
export function ChooseCompanyDialog(props: Props) {
  const gateway = useSuiteTenantGateway();
  const formId = useId();
  const fieldId = `${formId}-party`;
  const today = useToday();
  const [picked, setPicked] = useState<PickedParty | null>(null);
  const [error, setError] = useState<string | undefined>(undefined);
  const { submit, notice } = useCompanyWrite(props, {
    operation: 'P-33',
    done: T.saved,
    write: (version) => gateway.linkTenantCompany(picked?.id ?? '', version),
    valid: () => {
      setError(picked === null ? T.pickerRequired : undefined);
      return picked !== null;
    },
  });
  return (
    <FormSheet
      title={props.company.partyId === null ? T.choose : T.company}
      formId={formId}
      submitLabel={T.save}
      onSubmit={submit.submit}
      pending={submit.pending}
      dirty={picked !== null}
      onClose={props.onClose}
      notices={
        <>
          {notice}
          <ErrorSummary errors={submit.state.kind === 'invalid' && error !== undefined ? [{ fieldId, message: error }] : []} attempt={submit.state.kind === 'invalid' ? submit.state.attempt : 0} />
        </>
      }
    >
      <PartyPicker
        fieldId={fieldId}
        excludeId={props.company.partyId ?? ''}
        picked={picked}
        onPick={(party) => {
          setPicked(party);
          setError(undefined);
        }}
        error={error}
        readOnly={submit.pending}
        roleFilter={{ roleTypeCodes: [COMPANY_ROLE], roleNames: [T.companyRole], asOf: today }}
        texts={{ label: T.picker, help: T.pickerHelp, empty: T.pickerEmpty }}
      />
    </FormSheet>
  );
}

/** P-34: quitar el vínculo. El socio no cambia. */
export function RemoveCompanyDialog(props: Props) {
  const gateway = useSuiteTenantGateway();
  const { submit, notice } = useCompanyWrite(props, {
    operation: 'P-34',
    done: T.removed,
    // Si al recargar ya no hay vínculo, no queda nada que quitar.
    write: (version) => (version === null ? Promise.resolve() : gateway.unlinkTenantCompany(version)),
    valid: () => true,
  });
  return (
    <ConfirmDialog title={T.removeTitle} confirmLabel={T.remove} tone="danger" onSubmit={submit.submit} pending={submit.pending} onCancel={props.onClose} notice={notice}>
      {T.removeBody}
    </ConfirmDialog>
  );
}
