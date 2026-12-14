import { useSnackbar } from '@suite/ui';
import { useRef } from 'react';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedTaxCatalogRow, type TaxCatalogCache } from '../../../application/tax-catalog-queries.ts';
import type { TaxCatalogKind, TaxCatalogRow, TaxCatalogToggle } from '../../../domain/tax-catalog-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { TAX_CATALOG_DIALOG_TEXTS as T, TAX_CATALOG_KIND_TEXTS } from './texts.ts';

interface Props {
  readonly kind: TaxCatalogKind;
  readonly row: TaxCatalogRow;
  readonly action: TaxCatalogToggle;
  readonly cache: TaxCatalogCache;
  readonly onClose: () => void;
}

const OPERATIONS: Readonly<Record<TaxCatalogKind, Readonly<Record<'on' | 'off', string>>>> = {
  affectation: { on: 'SC-19', off: 'SC-20' },
  detraction: { on: 'SC-24', off: 'SC-25' },
};

/**
 * Activar, reactivar o desactivar un registro tributario (UI-MDM-003 §7), como en «Categorías de servicio»: reversible, tono primario y
 * foco inicial en «Cancelar». Desactivar dice que los servicios lo conservan (INV-SRV-05 solo impide elegirlo en una
 * tributación nueva). Envía la versión con la que se abrió; ante `412`, «Recargar y revisar»; ante `403`, el aviso sin cerrar.
 */
export function ToggleTaxCatalogDialog({ kind, row, action, cache, onClose }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const loaded = useLoadedTaxCatalogRow(row, cache);
  const saved = useRef(false);
  const texts = TAX_CATALOG_KIND_TEXTS[kind];
  const copy =
    action === 'deactivate'
      ? { title: T.deactivateTitle(row.name), confirm: T.deactivateConfirm, done: texts.deactivated(row.name), body: texts.deactivateBody }
      : action === 'reactivate'
        ? { title: T.reactivateTitle(row.name), confirm: T.reactivateConfirm, done: texts.reactivated(row.code), body: T.reactivateBody }
        : { title: T.activateTitle(row.code), confirm: T.activateConfirm, done: texts.activated(row.code), body: texts.activateBody };

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const key = { countryCode: row.countryCode, code: row.code };
    const on = action !== 'deactivate';
    const outcome = await attemptWrite(() => {
      if (kind === 'affectation') return on ? gateway.activateTaxAffectationType(key, loaded.version) : gateway.deactivateTaxAffectationType(key, loaded.version);
      return on ? gateway.activateDetractionCode(key, loaded.version) : gateway.deactivateDetractionCode(key, loaded.version);
    });
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: copy.done });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(OPERATIONS[kind][on ? 'on' : 'off'], outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={copy.title}
      confirmLabel={copy.confirm}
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
          context={{ notFoundSubject: texts.subject }}
        />
      }
    >
      <p className="text-body-large text-on-surface">{`${row.name} (${row.code})`}</p>
      <p>{copy.body}</p>
    </ConfirmDialog>
  );
}
