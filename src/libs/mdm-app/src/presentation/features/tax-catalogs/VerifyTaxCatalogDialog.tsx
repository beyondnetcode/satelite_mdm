import { useSnackbar } from '@suite/ui';
import { useRef, useState } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedTaxCatalogRow, type TaxCatalogCache } from '../../../application/tax-catalog-queries.ts';
import { isDetraction, type TaxCatalogKind, type TaxCatalogRow } from '../../../domain/tax-catalog-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { TAX_CATALOG_DIALOG_TEXTS as T, TAX_CATALOG_KIND_TEXTS, TAX_CATALOG_TEXTS, rateSummary } from './texts.ts';

interface Props {
  readonly kind: TaxCatalogKind;
  readonly row: TaxCatalogRow;
  readonly cache: TaxCatalogCache;
  readonly onClose: () => void;
}

/**
 * Marcar un código como contrastado con la fuente oficial (G-807, D-135). Enseña los valores que se dan por buenos; si otra persona los cambió
 * (`412`), al recargar enseña los nuevos: nadie confirma unos que no vio.
 */
export function VerifyTaxCatalogDialog({ kind, row, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedTaxCatalogRow(row, cache);
  const [shown, setShown] = useState(row);
  const saved = useRef(false);

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const key = { countryCode: row.countryCode, code: row.code };
    const outcome = await attemptWrite(() => (kind === 'affectation' ? gateway.verifyTaxAffectationType(key, loaded.version) : gateway.verifyDetractionCode(key, loaded.version)));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: T.verifyDone(row.code) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(kind === 'affectation' ? 'SC-26' : 'SC-27', outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    const fresh = await loaded.reload();
    if (fresh === null) return;
    setShown(fresh);
    submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={T.verifyTitle(row.code)}
      confirmLabel={T.verifyConfirm}
      tone="primary"
      onSubmit={submit.submit}
      pending={submit.pending}
      onCancel={onClose}
      notice={
        <WriteNotice
          state={submit.state}
          onReload={() => void reload()}
          onDiscard={onClose}
          reloading={loaded.reloading}
          conflictText={T.toggleConflict}
          context={{ notFoundSubject: TAX_CATALOG_KIND_TEXTS[kind].subject }}
        />
      }
    >
      <p className="text-body-large text-on-surface">{`${shown.name} (${shown.code})`}</p>
      <p>{T.verifyOfficial(shown.officialCode)}</p>
      {isDetraction(shown) && <p>{shown.rates.length === 0 ? T.ratesNone : `${TAX_CATALOG_TEXTS.rates(shown.rates.length)}: ${rateSummary(shown.rates)}`}</p>}
      <p role="status">{shown === row ? '' : T.verifyReloaded}</p>
      <p>{T.verifyBody}</p>
    </ConfirmDialog>
  );
}
