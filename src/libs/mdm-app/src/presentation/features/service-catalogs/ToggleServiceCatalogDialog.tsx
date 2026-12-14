import { useSnackbar } from '@suite/ui';
import { useRef } from 'react';
import { attemptWrite } from '../../../application/party-writes.ts';
import { useLoadedServiceCatalogItem, type ServiceCatalogCache } from '../../../application/service-catalog-queries.ts';
import { serviceCatalogLabel, type ServiceCatalogItem, type ServiceCatalogKind, type ServiceCatalogToggle } from '../../../domain/service-catalog-form.ts';
import { ConfirmDialog } from '../../common/dialogs/ConfirmDialog.tsx';
import { useSubmitAction, type SubmitResult } from '../../common/dialogs/use-submit-action.ts';
import { WriteNotice } from '../../common/dialogs/WriteNotice.tsx';
import { logProblem } from '../../common/problem-text.ts';
import { SERVICE_CATALOG_COMMON_TEXTS as C, SERVICE_CATALOG_TEXTS } from './texts.ts';

/** Identificadores de operación para el registro de errores (PROPUESTA). */
const OPERATIONS: Readonly<Record<ServiceCatalogKind, Readonly<Record<ServiceCatalogToggle, string>>>> = {
  categories: { activate: 'SC-09', deactivate: 'SC-10' },
  units: { activate: 'SC-14', deactivate: 'SC-15' },
};

interface Props<T extends ServiceCatalogItem> {
  readonly item: T;
  readonly action: ServiceCatalogToggle;
  readonly cache: ServiceCatalogCache<T>;
  readonly onClose: () => void;
}

/**
 * Activar o desactivar una categoría o una unidad: reversible, tono primario y foco inicial en «Cancelar». Desactivar
 * dice que los servicios que la tienen la conservan. Envía la versión con la que se abrió; ante `412`, «Recargar y
 * revisar»; ante `409` (otra persona ya lo hizo) o `403`, el aviso sin cerrar.
 */
export function ToggleServiceCatalogDialog<T extends ServiceCatalogItem>({ item, action, cache, onClose }: Props<T>) {
  const snackbar = useSnackbar();
  const loaded = useLoadedServiceCatalogItem(item, cache);
  const saved = useRef(false);
  const texts = SERVICE_CATALOG_TEXTS[cache.kind];
  const activating = action === 'activate';

  const submit = useSubmitAction(async (): Promise<SubmitResult> => {
    if (saved.current) return { kind: 'idle' };
    const outcome = await attemptWrite(() => (activating ? cache.writes.activate(item.code, loaded.version) : cache.writes.deactivate(item.code, loaded.version)));
    if (outcome.kind === 'saved') {
      saved.current = true;
      await cache.afterWrite();
      snackbar.show({ text: activating ? texts.activated(item.code) : texts.deactivated(item.name) });
      onClose();
      return { kind: 'idle' };
    }
    if (outcome.kind === 'conflict') return { kind: 'conflict' };
    logProblem(OPERATIONS[cache.kind][action], outcome.error);
    return { kind: 'failed', error: outcome.error };
  });

  async function reload(): Promise<void> {
    if ((await loaded.reload()) !== null) submit.dismiss();
  }

  return (
    <ConfirmDialog
      title={activating ? C.activateTitle(item.code) : C.deactivateTitle(item.name)}
      confirmLabel={activating ? C.activateConfirm : C.deactivateConfirm}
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
          conflictText={texts.toggleConflict}
          context={{ notFoundSubject: texts.notFoundSubject }}
        />
      }
    >
      <p className="text-body-large text-on-surface">{serviceCatalogLabel(item)}</p>
      <p>{activating ? C.activateBody(texts.serviceField) : C.deactivateBody(texts.serviceField)}</p>
    </ConfirmDialog>
  );
}
