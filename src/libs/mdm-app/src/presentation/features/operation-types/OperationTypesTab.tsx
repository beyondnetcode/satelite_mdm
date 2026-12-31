import { hasProblemCode, type OperationRegime, type OperationType, type WriteResult } from '@mdm/contracts';
import { InputChip, useSnackbar } from '@suite/ui';
import { useSearchParams } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import { attemptWrite } from '../../../application/party-writes.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import { axisOf, type CatalogToggle } from '../../../domain/logistics-catalog.ts';
import { useDialogHost, type FocusTarget } from '../../common/dialogs/use-dialog-host.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { CatalogDetailsSheet, CatalogList, catalogCodeSelector, catalogMenuSelector, type CatalogColumn, type RowCommand } from '../logistics-catalog/CatalogList.tsx';
import { OperationTypeDialog } from './OperationTypeDialog.tsx';
import { ToggleCatalogDialog, type ExplainedRejection } from '../logistics-catalog/ToggleCatalogDialog.tsx';
import { ValidateSeededDialog } from '../logistics-catalog/ValidateSeededDialog.tsx';
import { CATALOG_FORM_TEXTS as F, CATALOG_TEXTS, TOGGLE_TEXTS } from '../logistics-catalog/catalog-texts.ts';
import { AXIS_LABEL, OPERATION_TOGGLE_TEXTS, OPERATION_TYPE_COLUMNS as C, OPERATION_TYPE_DIALOG_TEXTS as D, OPERATION_TYPE_TEXTS as T } from './texts.ts';

type OpenDialog =
  | { readonly kind: 'create' }
  | { readonly kind: 'edit'; readonly item: OperationType }
  | { readonly kind: 'view'; readonly item: OperationType }
  | { readonly kind: 'toggle'; readonly item: OperationType; readonly action: CatalogToggle }
  | { readonly kind: 'validate'; readonly items: readonly OperationType[] };

/** Parámetro de la dirección con el que «Regímenes» enlaza a los tipos de un régimen (US-CEX-005). */
const REGIME_PARAM = 'regimen';

interface Props {
  readonly types: { readonly data: readonly OperationType[] | undefined; readonly isFetching: boolean; readonly error: unknown; readonly refetch: () => void; readonly updatedAt: number };
  readonly regimes: readonly OperationRegime[];
  /** «Exportación · Aduanero · Perú», para el combo. */
  readonly regimeLabel: (regime: OperationRegime) => string;
  readonly canMaintain: boolean;
  readonly canValidate: boolean;
  readonly today: string;
  readonly cache: LogisticsCache;
  readonly fallback: FocusTarget;
}

/** Régimen en la fila (US-CEX-001): «Exportación · Aduanero»; sin régimen, «Régimen por decidir». */
function RegimeCell({ item, regimes }: { readonly item: OperationType; readonly regimes: readonly OperationRegime[] }) {
  if (item.regimeCode === null) return <span className="text-on-surface-variant">{T.regimeUndecided}</span>;
  const regime = regimes.find((candidate) => candidate.code === item.regimeCode);
  if (regime === undefined) return <span translate="no">{item.regimeCode}</span>;
  return (
    <span>
      {regime.name} · {AXIS_LABEL[axisOf(regime.axis)]}
    </span>
  );
}

/**
 * Pestaña «Tipos de operación» de P-CEX-01 (UX-MDM-005 US-CEX-001 a 004 y 027; API-MDM-005 OT-01 a OT-06): catálogo
 * pequeño con código, nombre, régimen (nombre · eje), código aduanero, vigencia y estado. Quien tiene `logistics.maintain`
 * da de alta, corrige, activa y desactiva; validar lo sembrado (su primera activación) se ofrece al responsable de MDM.
 */
export function OperationTypesTab({ types, regimes, regimeLabel, canMaintain, canValidate, today, cache, fallback }: Props) {
  const gateway = useMdmGateway();
  const snackbar = useSnackbar();
  const [params, setParams] = useSearchParams();
  const host = useDialogHost<OpenDialog>(fallback, types.updatedAt);
  const all = types.data;
  const regimeFilter = params.get(REGIME_PARAM);
  const filterRegime = regimeFilter === null ? undefined : regimes.find((regime) => regime.code === regimeFilter);
  const filterName = filterRegime?.name ?? regimeFilter ?? '';
  const regimeName = (code: string | null): string => regimes.find((regime) => regime.code === code)?.name ?? code ?? '';

  const columns: ReadonlyArray<CatalogColumn<OperationType>> = [
    // D-1062: la relación con el régimen es parte de la identidad del tipo; la columna no se oculta.
    { id: 'regime', heading: C.regime, inMedium: true, required: true, cell: (item) => <RegimeCell item={item} regimes={regimes} /> },
    { id: 'customs', heading: C.customs, cell: (item) => (item.customsCode === null ? <span className="text-on-surface-variant">{T.noCustomsCode}</span> : <span translate="no">{item.customsCode}</span>) },
    { id: 'validity', heading: C.validity, cell: (item) => <span className="whitespace-nowrap tabular-nums">{CATALOG_TEXTS.validity(item.validFrom, item.validTo)}</span> },
  ];

  const returnTo = (code: string): FocusTarget => () => document.querySelector<HTMLElement>(catalogMenuSelector('operation-type', code));

  const onCommand = canMaintain
    ? (command: RowCommand, item: OperationType) => host.open(command === 'edit' ? { kind: 'edit', item } : { kind: 'toggle', item, action: command }, returnTo(item.code))
    : null;

  // El código abre la hoja de la fila: la de edición para quien mantiene el catálogo y, para quien solo consulta, la de
  // detalles. Al cerrar, el foco vuelve al código.
  const onOpen = (item: OperationType): void =>
    host.open(canMaintain ? { kind: 'edit', item } : { kind: 'view', item }, () => document.querySelector<HTMLElement>(catalogCodeSelector('operation-type', item.code)));

  // RC-11: el aviso del alta ofrece «Activar ahora», que abre la confirmación con el tipo recién leído.
  function onCreated(code: string): void {
    snackbar.show({
      text: D.created(code),
      action: {
        label: F.activateNow,
        onPress: () => {
          void cache.reloadOperationType(code).then((fresh) => {
            if (fresh !== null && fresh.status !== 'Active') host.open({ kind: 'toggle', item: fresh, action: 'activate' }, returnTo(code));
          });
        },
      },
    });
  }

  // US-CEX-004: tras desactivar, «Deshacer» reactiva con la versión nueva.
  function onDeactivated(item: OperationType, result: WriteResult): void {
    snackbar.show({
      text: TOGGLE_TEXTS.deactivated(item.name),
      action: {
        label: TOGGLE_TEXTS.undo,
        onPress: () => {
          void attemptWrite(() => gateway.activateOperationType(item.code, result.version)).then(async (outcome) => {
            await cache.afterWrite();
            snackbar.show({ text: outcome.kind === 'saved' ? TOGGLE_TEXTS.reactivated(item.code) : outcome.kind === 'conflict' ? TOGGLE_TEXTS.toggleConflict : problemSentence(outcome.error) });
          });
        },
      },
    });
  }

  function explain(item: OperationType) {
    return (error: unknown): ExplainedRejection | null => {
      if (!hasProblemCode(error, 'logistics.regime_inactive')) return null;
      return { title: item.regimeCode === null ? OPERATION_TOGGLE_TEXTS.regimeUndecided : OPERATION_TOGGLE_TEXTS.regimeInactive(regimeName(item.regimeCode)) };
    };
  }

  /** D-CEX-08 por tipo (D-1062): sin régimen activo no se valida; el resumen dice si está por decidir o cuál activar. */
  function explainValidation(item: OperationType, error: unknown): string | null {
    if (!hasProblemCode(error, 'logistics.regime_inactive')) return null;
    return item.regimeCode === null ? OPERATION_TOGGLE_TEXTS.validateRegimeUndecided : OPERATION_TOGGLE_TEXTS.validateRegimeInactive(regimeName(item.regimeCode));
  }

  /** El diálogo abierto (uno a la vez). Es una función, no un componente: un componente anidado se volvería a montar. */
  function dialogOf(dialog: OpenDialog) {
    const takenCodes = new Map((all ?? []).map((item) => [item.code, item.name]));
    switch (dialog.kind) {
      case 'create':
      case 'edit':
        return (
          <OperationTypeDialog
            item={dialog.kind === 'edit' ? dialog.item : null}
            takenCodes={takenCodes}
            regimes={regimes}
            regimeLabel={regimeLabel}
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
            operation={action === 'deactivate' ? 'OT-06' : 'OT-05'}
            perform={(version) => (action === 'deactivate' ? gateway.deactivateOperationType(item.code, { reason: null }, version) : gateway.activateOperationType(item.code, version))}
            read={() => cache.reloadOperationType(item.code)}
            afterWrite={cache.afterWrite}
            deactivateLine={OPERATION_TOGGLE_TEXTS.deactivateTypeLine}
            activateLine={OPERATION_TOGGLE_TEXTS.silHint}
            explain={explain(item)}
            notFoundSubject={D.notFoundSubject}
            onDeactivated={(result) => onDeactivated(item, result)}
            onClose={host.close}
          />
        );
      }
      case 'validate':
        return (
          <ValidateSeededDialog
            items={dialog.items}
            operation="OT-05"
            activate={(item) => gateway.activateOperationType(item.code, item.version)}
            afterWrite={cache.afterWrite}
            body={OPERATION_TOGGLE_TEXTS.validateManyBody}
            explain={explainValidation}
            onClose={host.close}
          />
        );
    }
  }

  return (
    <>
      <CatalogList
        kind="operation-type"
        items={all}
        isFetching={types.isFetching}
        error={types.error}
        onRetry={types.refetch}
        today={today}
        texts={T}
        columns={columns}
        preFilter={
          regimeFilter === null
            ? undefined
            : {
                accepts: (item) => item.regimeCode === regimeFilter,
                chip: (
                  <InputChip
                    label={T.regimeFilter(filterName)}
                    removeLabel={T.clearRegimeFilter(filterName)}
                    onRemove={() => {
                      setParams({}, { replace: true });
                      fallback()?.focus();
                    }}
                  />
                ),
              }
        }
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
