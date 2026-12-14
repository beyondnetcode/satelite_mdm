import { hasProblemCode, problemFrom, type OperationRegime, type OperationType, type WriteResult } from '@mdm/contracts';
import { useSnackbar } from '@suite/ui';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import { axisOf, blockingTypeLabels, type CatalogToggle } from '../../../domain/logistics-catalog.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { operationTypesByRegimePath } from '../../mdm-roots.ts';
import { CatalogDetailsSheet, CatalogList, catalogCodeSelector, catalogMenuSelector, type CatalogColumn, type RowCommand } from '../logistics-catalog/CatalogList.tsx';
import { RegimeDialog } from './RegimeDialog.tsx';
import { RegimeTypesCell, RegimeTypesList } from './RegimeTypes.tsx';
import { ToggleCatalogDialog, type ExplainedRejection } from '../logistics-catalog/ToggleCatalogDialog.tsx';
import { ValidateSeededDialog } from '../logistics-catalog/ValidateSeededDialog.tsx';
import { CATALOG_FORM_TEXTS as F, CATALOG_TEXTS, TOGGLE_TEXTS } from '../logistics-catalog/catalog-texts.ts';
import { AXIS_LABEL, OPERATION_REGIME_COLUMNS as C, OPERATION_REGIME_DIALOG_TEXTS as D, OPERATION_REGIME_TEXTS as T, OPERATION_TOGGLE_TEXTS } from './texts.ts';

type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly item: OperationRegime }
  | { readonly kind: 'view'; readonly item: OperationRegime }
  | { readonly kind: 'toggle'; readonly item: OperationRegime; readonly action: CatalogToggle }
  | { readonly kind: 'validate'; readonly items: readonly OperationRegime[] };

interface Props {
  readonly regimes: { readonly data: readonly OperationRegime[] | undefined; readonly isFetching: boolean; readonly error: unknown; readonly refetch: () => void; readonly updatedAt: number };
  /** Tipos de operación cargados: cuántos activos usan cada régimen (`409` `logistics.regime_has_active_types`, SU-CEX-07). */
  readonly operationTypes: readonly OperationType[];
  readonly countryName: (code: string) => string;
  readonly canMaintain: boolean;
  readonly canValidate: boolean;
  readonly today: string;
  readonly cache: LogisticsCache;
  readonly fallback: FocusTarget;
}

/**
 * Pestaña «Regímenes» de P-CEX-01 (P-CEX-02; UX-MDM-005 US-CEX-005 y 027; API-MDM-005 RG-01 a RG-06): código, nombre,
 * país, eje («Aduanero», «Comercial» u «Otro eje»), cuántos tipos de operación lo usan (D-1062), vigencia y estado. Desactivar un régimen que usan tipos activos es
 * `409`: el aviso dice cuántos y enlaza a «Tipos de operación» filtrado por ese régimen.
 */
export function RegimesTab({ regimes, operationTypes, countryName, canMaintain, canValidate, today, cache, fallback }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const host = useDialogHost<OpenDialog>(fallback, regimes.updatedAt);
  const all = regimes.data;

  const columns: ReadonlyArray<CatalogColumn<OperationRegime>> = [
    { id: 'country', heading: C.country, cell: (item) => countryName(item.countryCode) },
    { id: 'axis', heading: C.axis, inMedium: true, cell: (item) => AXIS_LABEL[axisOf(item.axis)] },
    { id: 'types', heading: C.types, inMedium: true, cell: (item) => <RegimeTypesCell regime={item} types={operationTypes} />, detail: (item) => <RegimeTypesList regime={item} types={operationTypes} /> },
    { id: 'validity', heading: C.validity, cell: (item) => <span className="whitespace-nowrap tabular-nums">{CATALOG_TEXTS.validity(item.validFrom, item.validTo)}</span> },
  ];

  const returnTo = (code: string): FocusTarget => () => document.querySelector<HTMLElement>(catalogMenuSelector('operation-regime', code));

  const onCommand = canMaintain
    ? (command: RowCommand, item: OperationRegime) => host.open(command === 'edit' ? { kind: 'edit', item } : { kind: 'toggle', item, action: command }, returnTo(item.code))
    : null;

  // El código abre la hoja de la fila: la de edición para quien mantiene el catálogo y, para quien solo consulta, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen = (item: OperationRegime): void =>
    host.open(canMaintain ? { kind: 'edit', item } : { kind: 'view', item }, () => document.querySelector<HTMLElement>(catalogCodeSelector('operation-regime', item.code)));

  function onCreated(code: string): void {
    snackbar.show({
      text: D.created(code),
      action: {
        label: F.activateNow,
        onPress: () => {
          void cache.reloadOperationRegime(code).then((fresh) => {
            if (fresh !== null && fresh.status !== 'Active') host.open({ kind: 'toggle', item: fresh, action: 'activate' }, returnTo(code));
          });
        },
      },
    });
  }

  function onDeactivated(item: OperationRegime, result: WriteResult): void {
    snackbar.show({
      text: TOGGLE_TEXTS.deactivated(item.name),
      action: {
        label: TOGGLE_TEXTS.undo,
        onPress: () => {
          void attemptWrite(() => gateway.activateOperationRegime(item.code, result.version)).then(async (outcome) => {
            await cache.afterWrite();
            snackbar.show({ text: outcome.kind === 'saved' ? TOGGLE_TEXTS.reactivated(item.code) : outcome.kind === 'conflict' ? TOGGLE_TEXTS.toggleConflict : problemSentence(outcome.error) });
          });
        },
      },
    });
  }

  /**
   * `409` `logistics.regime_has_active_types` (US-CEX-005, D-1062): cuántos y cuáles tipos activos hay que desactivar
   * primero —los que nombra el servidor o, si no, los de lo cargado— y el enlace que filtra la otra pestaña.
   */
  function explain(item: OperationRegime) {
    return (error: unknown): ExplainedRejection | null => {
      if (!hasProblemCode(error, 'logistics.regime_has_active_types')) return null;
      const labels = blockingTypeLabels(problemFrom(error)?.activeTypes, operationTypes, item.code);
      return {
        title: labels.length === 0 ? OPERATION_TOGGLE_TEXTS.regimeInUseUnknown(item.name) : OPERATION_TOGGLE_TEXTS.regimeInUse(item.name, labels.length),
        hint: labels.length === 0 ? OPERATION_TOGGLE_TEXTS.regimeInUseHint : OPERATION_TOGGLE_TEXTS.regimeHasActiveTypesHint(labels),
        action: (
          <Link to={operationTypesByRegimePath(item.code)} className="target-48 inline-flex items-center text-label-large underline underline-offset-2">
            {OPERATION_TOGGLE_TEXTS.regimeInUseLink(item.name)}
          </Link>
        ),
      };
    };
  }

  /** El diálogo abierto (uno a la vez). Es una función, no un componente: un componente anidado se volvería a montar. */
  function dialogOf(dialog: OpenDialog) {
    switch (dialog.kind) {
      case 'create':
      case 'edit':
        return (
          <RegimeDialog
            item={dialog.kind === 'edit' ? dialog.item : null}
            takenCodes={new Map((all ?? []).map((item) => [item.code, item.name]))}
            operationTypes={operationTypes}
            cache={cache}
            canValidate={canValidate}
            onCreated={onCreated}
            onClose={host.close}
          />
        );
      case 'view':
        return <CatalogDetailsSheet item={dialog.item} texts={T} today={today} columns={columns} onClose={host.close} />;
      case 'toggle': {
        const { item, action } = dialog;
        return (
          <ToggleCatalogDialog
            item={item}
            action={action}
            operation={action === 'deactivate' ? 'RG-06' : 'RG-05'}
            perform={(version) => (action === 'deactivate' ? gateway.deactivateOperationRegime(item.code, version) : gateway.activateOperationRegime(item.code, version))}
            read={() => cache.reloadOperationRegime(item.code)}
            afterWrite={cache.afterWrite}
            deactivateLine={OPERATION_TOGGLE_TEXTS.deactivateRegimeLine}
            explain={explain(item)}
            notFoundSubject={D.notFoundSubject}
            onDeactivated={(result) => onDeactivated(item, result)}
            onClose={host.close}
          />
        );
      }
      case 'validate':
        return <ValidateSeededDialog items={dialog.items} operation="RG-05" activate={(item) => gateway.activateOperationRegime(item.code, item.version)} afterWrite={cache.afterWrite} body={OPERATION_TOGGLE_TEXTS.validateManyBody} onClose={host.close} />;
    }
  }

  return (
    <>
      <CatalogList
        kind="operation-regime"
        items={all}
        isFetching={regimes.isFetching}
        error={regimes.error}
        onRetry={regimes.refetch}
        today={today}
        texts={T}
        columns={columns}
        onCreate={canMaintain ? (trigger) => host.open({ kind: 'create' }, () => (trigger.isConnected ? trigger : null)) : null}
        onCommand={onCommand}
        onOpen={onOpen}
        onValidate={canValidate ? (items, trigger) => host.open({ kind: 'validate', items }, () => (trigger.isConnected ? trigger : null)) : null}
        canValidate={canValidate}
      />
      {host.dialog !== null && dialogOf(host.dialog)}
    </>
  );
}
