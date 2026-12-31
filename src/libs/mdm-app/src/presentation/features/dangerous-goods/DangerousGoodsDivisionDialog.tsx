import { hasProblemCode, normalizeDangerousGoodsCode, type DangerousGoodsClass, type DangerousGoodsDivision } from '@mdm/contracts';
import { InlineNotice, SelectField, TextField } from '@suite/ui';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import { useToday } from '../../../application/tenant-region.ts';
import {
  draftFromDangerousGoodsDivision,
  emptyDangerousGoodsDivisionDraft,
  suggestedDivisionCode,
  toDangerousGoodsDivisionInput,
  validateDangerousGoodsDivisionDraft,
  type DangerousGoodsDivisionDraft,
  type DangerousGoodsDivisionField,
} from '../../../domain/dangerous-goods.ts';
import { classChoices, isPendingValidation } from '../../../domain/logistics-catalog.ts';
import { problemSentence } from '../../common/problem-text.ts';
import { CATALOG_FORM_TEXTS as F, catalogIssueText } from '../logistics-catalog/catalog-texts.ts';
import { CatalogFormSheet, StatusAndPeriodFields } from '../logistics-catalog/CatalogFormFields.tsx';
import type { CatalogFormProps } from '../logistics-catalog/CatalogTab.tsx';
import { useCatalogForm } from '../logistics-catalog/use-catalog-form.ts';
import { NameAndDescriptionFields } from './NameAndDescriptionFields.tsx';
import { CATEGORY_FILTER_TEXTS, DIVISION_DIALOG_TEXTS as T } from './texts.ts';

type Field = DangerousGoodsDivisionField;
type Messages = Partial<Readonly<Record<Field, string>>>;

const FIELDS: readonly Field[] = ['classCode', 'code', 'name', 'description', 'validFrom', 'validTo'];

interface Props extends CatalogFormProps<DangerousGoodsDivision> {
  readonly classes: readonly DangerousGoodsClass[];
  /** Categoría preelegida en el alta (la del filtro de la lista), o `null`. */
  readonly initialClassCode: string | null;
  readonly cache: LogisticsCache;
}

/** Rechazos de §3.8 que van a un campo, con el texto del IMO (el común de `logistics.code_invalid` es el de §2). */
function rejection(error: unknown): Messages | null {
  if (hasProblemCode(error, 'logistics.code_invalid')) return { code: T.codeInvalid };
  if (hasProblemCode(error, 'logistics.dangerous_goods_division.class_mismatch') || hasProblemCode(error, 'logistics.dangerous_goods_division.shape_mismatch')) return { code: problemSentence(error) };
  if (hasProblemCode(error, 'logistics.dangerous_goods_class_unknown')) return { classCode: problemSentence(error) };
  return null;
}

function codeHelp(cls: DangerousGoodsClass | undefined): string {
  if (cls === undefined) return T.codeHelp;
  return cls.hasDivisions ? T.codeHelpDivisions(cls.code) : T.codeHelpSingle(cls.code);
}

/**
 * «Nuevo o editar IMO» (DD-02 y DD-04): en el alta se elige la categoría —también una inactiva, que el contrato admite—
 * y el código se propone con su forma: `n.` si la categoría tiene divisiones o su mismo código si no. Al corregir, el
 * código y la categoría son inmutables y se muestran como texto. Los `422` y `409` del servidor van a su campo.
 */
export function DangerousGoodsDivisionDialog({ item, takenCodes, classes, initialClassCode, cache, canValidate, onCreated, onClose }: Props) {
  const gateway = useMdmGateway();
  const today = useToday();
  const choices = classChoices(classes, today);
  const preset = classes.find((cls) => cls.code === initialClassCode);
  const form = useCatalogForm<DangerousGoodsDivision, DangerousGoodsDivisionDraft, Field>({
    item,
    initial: () =>
      item === null ? { ...emptyDangerousGoodsDivisionDraft(), ...(preset === undefined ? {} : { classCode: preset.code, code: suggestedDivisionCode(preset) }) } : draftFromDangerousGoodsDivision(item),
    fields: FIELDS,
    validate: (draft) => validateDangerousGoodsDivisionDraft(draft, { creating: item === null, takenCodes: [...takenCodes.keys()], classes }),
    message: (field, issue, draft) => {
      const owner = takenCodes.get(normalizeDangerousGoodsCode(draft.code));
      return issue.kind === 'taken' && owner !== undefined ? F.codeTaken(owner) : catalogIssueText(field, issue);
    },
    canValidate,
    // D-1062: activarlo con la categoría inactiva es 409 y no se guarda nada.
    explainStatus: (error, draft) => (hasProblemCode(error, 'logistics.dangerous_goods_class_inactive') ? T.activateClassFirst(draft.classCode) : null),
    save: (draft, version, requested) => {
      const input = { ...toDangerousGoodsDivisionInput(item === null ? draft : { ...draft, code: item.code, classCode: item.classCode }), ...requested };
      return version === null || item === null ? gateway.createDangerousGoodsDivision(input) : gateway.changeDangerousGoodsDivision(item.code, input, version);
    },
    rejection,
    operations: { create: 'DD-02', change: 'DD-04' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadDangerousGoodsDivision(item.code)),
    fromItem: draftFromDangerousGoodsDivision,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });
  const { draft, errors, submit } = form;
  const chosen = choices.find((choice) => choice.cls.code === draft.classCode);
  const options = choices.map(({ cls, selectable }) => ({ id: cls.code, name: `${CATEGORY_FILTER_TEXTS.option(cls.code, cls.name)}${selectable ? '' : ` (${T.categoryInactive})`}` }));

  function chooseClass(classCode: string): void {
    const next = classes.find((cls) => cls.code === classCode);
    const previous = classes.find((cls) => cls.code === draft.classCode);
    // El código propuesto sigue a la categoría mientras la persona no lo haya cambiado a mano.
    const untouched = draft.code.trim() === '' || (previous !== undefined && draft.code === suggestedDivisionCode(previous));
    form.change({ classCode, ...(untouched && next !== undefined ? { code: suggestedDivisionCode(next) } : {}) }, 'classCode');
  }

  return (
    <CatalogFormSheet form={form} title={item === null ? T.createTitle : T.editTitle(item.name)} conflictText={T.conflict} notFoundSubject="el IMO" onClose={onClose}>
      {item !== null && isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      {item === null ? (
        <>
          <SelectField
            fieldId={form.id('classCode')}
            data-autofocus=""
            label={T.category}
            required
            options={options}
            emptyText={T.categoryEmpty}
            value={draft.classCode}
            help={T.categoryHelp}
            error={errors.classCode}
            onChange={(event) => chooseClass(event.target.value)}
            onBlur={() => form.blur('classCode')}
          />
          {chosen !== undefined && !chosen.selectable && <InlineNotice severity="info" title={T.categoryInactiveHint} />}
          <TextField
            fieldId={form.id('code')}
            label={T.code}
            required
            inputMode="decimal"
            spellCheck={false}
            value={draft.code}
            maxLength={3}
            readOnly={submit.pending}
            help={codeHelp(chosen?.cls)}
            error={errors.code}
            onChange={(event) => form.change({ code: event.target.value }, 'code')}
            onBlur={form.blurCode}
          />
        </>
      ) : (
        <>
          <p className="text-body-large text-on-surface">{T.categoryFixed(CATEGORY_FILTER_TEXTS.option(item.classCode, classes.find((cls) => cls.code === item.classCode)?.name ?? item.classCode))}</p>
          <p className="text-body-large text-on-surface">{T.codeFixed(item.code)}</p>
        </>
      )}
      <NameAndDescriptionFields form={form} item={item} texts={T} />
      <StatusAndPeriodFields form={form} />
    </CatalogFormSheet>
  );
}
