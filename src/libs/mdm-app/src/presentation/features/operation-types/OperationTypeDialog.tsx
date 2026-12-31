import { hasProblemCode, normalizeLogisticsCode, CUSTOMS_CODE_MAX, type OperationRegime, type OperationType } from '@mdm/contracts';
import { InlineNotice, SelectField, TextField } from '@suite/ui';
import { Link } from 'react-router';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import { useToday } from '../../../application/tenant-region.ts';
import {
  draftFromOperationType,
  emptyOperationTypeDraft,
  isPendingValidation,
  regimeBlocksActiveType,
  regimeChoices,
  toOperationTypeInput,
  validateOperationTypeDraft,
  type OperationTypeDraft,
  type OperationTypeField,
  type RegimeChoice,
} from '../../../domain/logistics-catalog.ts';
import { OPERATION_REGIMES_PATH } from '../../mdm-roots.ts';
import { CATALOG_FORM_TEXTS as F, catalogIssueText } from '../logistics-catalog/catalog-texts.ts';
import { CatalogFormSheet, CodeAndNameFields, StatusAndPeriodFields } from '../logistics-catalog/CatalogFormFields.tsx';
import { useCatalogForm } from '../logistics-catalog/use-catalog-form.ts';
import { OPERATION_TOGGLE_TEXTS, OPERATION_TYPE_DIALOG_TEXTS as T } from './texts.ts';

const FIELDS: readonly OperationTypeField[] = ['code', 'name', 'regimeCode', 'customsCode', 'validFrom', 'validTo'];

interface Props {
  /** `null`: alta (OT-02); un tipo: corrección (OT-04). */
  readonly item: OperationType | null;
  /** Nombre de cada código del catálogo cargado (activos e inactivos): el código no se reutiliza. */
  readonly takenCodes: ReadonlyMap<string, string>;
  readonly regimes: readonly OperationRegime[];
  /** «Exportación · Aduanero · Perú». */
  readonly regimeLabel: (regime: OperationRegime) => string;
  readonly cache: LogisticsCache;
  /** `logistics.approve`: encender «Activo» en un sembrado pendiente es validarlo (D-1062). */
  readonly canValidate: boolean;
  /** Tras el alta sin activar, con el código creado: la pantalla ofrece «Activar ahora» (RC-11). */
  readonly onCreated: (code: string) => void;
  readonly onClose: () => void;
}

/** Etiqueta de la opción: el régimen y, si no se podrá activar con él, por qué (D-1062). */
function choiceLabel({ regime, active, current }: RegimeChoice, regimeLabel: (regime: OperationRegime) => string): string {
  const tags = [active ? null : T.regimeInactiveTag, current ? null : T.regimeOutOfValidityTag].filter((tag) => tag !== null);
  return tags.length === 0 ? regimeLabel(regime) : `${regimeLabel(regime)} (${tags.join(', ')})`;
}

/** Rechazos propios del tipo que van a un campo (RC-07); los comunes (código, forma de un campo) los resuelve `useCatalogForm`. */
function rejectionErrors(error: unknown, regimeName: string): Partial<Record<OperationTypeField, string>> | null {
  // D-1062: asignar un régimen inactivo solo se rechaza (409) a un tipo activo; §6.2: el elegido ya no existe (422).
  if (hasProblemCode(error, 'logistics.regime_inactive')) return { regimeCode: T.regimeBlocksActive };
  if (hasProblemCode(error, 'logistics.regime_unknown')) return { regimeCode: `${regimeName} ${T.regimeGone}` };
  if (hasProblemCode(error, 'validation.valid_to_before_valid_from')) return { validTo: catalogIssueText('validTo', { kind: 'before' }) };
  return null;
}

/**
 * D-1062: con «Activo» encendido y un régimen inactivo, el tipo se guarda pero no se activa; se dice antes de guardar y
 * se enlaza a «Regímenes», donde se activa el régimen.
 */
function InactiveRegimeNotice({ active, regime }: { readonly active: boolean; readonly regime: OperationRegime | undefined }) {
  if (!active || regime === undefined || regime.status === 'Active') return null;
  return (
    <InlineNotice
      severity="info"
      title={T.regimeInactiveNotice(regime.name)}
      actions={
        <Link to={OPERATION_REGIMES_PATH} className="target-48 inline-flex items-center text-label-large underline underline-offset-2">
          {T.goToRegimes}
        </Link>
      }
    />
  );
}

/**
 * D-CEX-01 «Nuevo o editar tipo de operación» (US-CEX-002 y 003): código solo en el alta (se normaliza al salir del
 * campo y después es inmutable), nombre, régimen elegido entre los activos y vigentes (el actual, aunque ya no se
 * ofrezca, se conserva marcado), código aduanero opcional, el interruptor «Activo» y el periodo opcional (D-1062). `412`
 * con «Recargar y revisar»; `409` y `422` en su campo; `403` sin cerrar. Datos y estado viajan en una sola llamada.
 */
export function OperationTypeDialog({ item, takenCodes, regimes, regimeLabel, cache, canValidate, onCreated, onClose }: Props) {
  const gateway = useMdmGateway();
  const regimeOf = (code: string) => regimes.find((regime) => regime.code === code);
  const form = useCatalogForm<OperationType, OperationTypeDraft, OperationTypeField>({
    item,
    initial: () => (item === null ? emptyOperationTypeDraft() : draftFromOperationType(item)),
    canValidate,
    fields: FIELDS,
    validate: (draft) => validateOperationTypeDraft(draft, { creating: item === null, takenCodes: [...takenCodes.keys()] }),
    message: (field, issue, draft) => {
      const owner = takenCodes.get(normalizeLogisticsCode(draft.code));
      return issue.kind === 'taken' && owner !== undefined ? F.codeTaken(owner) : catalogIssueText(field, issue);
    },
    crossCheck: (draft) => (regimeBlocksActiveType(item, regimeOf(draft.regimeCode)) ? { regimeCode: T.regimeBlocksActive } : {}),
    save: (draft, version, requested) => {
      const input = { ...toOperationTypeInput(item === null ? draft : { ...draft, code: item.code }), ...requested };
      return version === null || item === null ? gateway.createOperationType(input) : gateway.changeOperationType(item.code, input, version);
    },
    // El `409` de OT-05: el régimen por decidir o inactivo, con el nombre del elegido.
    explainStatus: (error, draft) => {
      if (!hasProblemCode(error, 'logistics.regime_inactive')) return null;
      return draft.regimeCode === '' ? OPERATION_TOGGLE_TEXTS.regimeUndecided : OPERATION_TOGGLE_TEXTS.regimeInactive(regimeOf(draft.regimeCode)?.name ?? draft.regimeCode);
    },
    rejection: (error, draft) => rejectionErrors(error, regimeOf(draft.regimeCode)?.name ?? draft.regimeCode),
    operations: { create: 'OT-02', change: 'OT-04' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadOperationType(item.code)),
    fromItem: draftFromOperationType,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });
  const { draft, errors } = form;
  const today = useToday();
  const options = regimeChoices(regimes, today, item?.regimeCode ?? null).map((choice) => ({ id: choice.regime.code, name: choiceLabel(choice, regimeLabel) }));

  return (
    <CatalogFormSheet form={form} title={item === null ? T.createTitle : T.editTitle(item.name)} conflictText={T.conflict} notFoundSubject={T.notFoundSubject} onClose={onClose}>
      <p className="text-body-medium text-on-surface-variant">{T.help}</p>
      {item !== null && isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      <CodeAndNameFields form={form} item={item} />
      <SelectField
        fieldId={form.id('regimeCode')}
        label={T.regime}
        required
        options={options}
        emptyText={T.regimeEmpty}
        value={draft.regimeCode}
        help={options.length === 0 ? T.regimeNone : T.regimeHelp}
        error={errors.regimeCode}
        onChange={(event) => form.change({ regimeCode: event.target.value }, 'regimeCode')}
        onBlur={() => form.blur('regimeCode')}
      />
      <TextField
        fieldId={form.id('customsCode')}
        label={T.customs}
        value={draft.customsCode}
        maxLength={CUSTOMS_CODE_MAX}
        spellCheck={false}
        readOnly={form.submit.pending}
        help={T.customsHelp}
        error={errors.customsCode}
        onChange={(event) => form.change({ customsCode: event.target.value }, 'customsCode')}
        onBlur={() => form.blur('customsCode')}
      />
      <StatusAndPeriodFields form={form} notice={<InactiveRegimeNotice active={form.status.active} regime={regimeOf(draft.regimeCode)} />} />
    </CatalogFormSheet>
  );
}
