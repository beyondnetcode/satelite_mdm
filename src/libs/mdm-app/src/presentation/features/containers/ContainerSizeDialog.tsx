import { hasProblemCode, normalizeLogisticsCode, type ContainerSize } from '@mdm/contracts';
import { InlineNotice, TextField } from '@suite/ui';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import {
  draftFromContainerSize,
  emptyContainerSizeDraft,
  feetOf,
  isClassificationLocked,
  isPendingValidation,
  previewTeu,
  sizesWithSameFeet,
  toContainerSizeInput,
  validateContainerSizeDraft,
  type ContainerSizeDraft,
  type ContainerSizeField,
} from '../../../domain/logistics-catalog.ts';
import { CATALOG_FORM_TEXTS as F, catalogIssueText } from '../logistics-catalog/catalog-texts.ts';
import { CatalogFormSheet, CodeAndNameFields, StatusAndPeriodFields, WillFixNotice } from '../logistics-catalog/CatalogFormFields.tsx';
import type { CatalogFormProps } from '../logistics-catalog/CatalogTab.tsx';
import { useCatalogForm } from '../logistics-catalog/use-catalog-form.ts';
import { CONTAINER_SIZE_DIALOG_TEXTS as T } from './texts.ts';

const FIELDS: readonly ContainerSizeField[] = ['code', 'name', 'feet', 'validFrom', 'validTo'];

interface Props extends CatalogFormProps<ContainerSize> {
  /** Tamaños cargados: avisar de otro activo con los mismos pies (SU-CEX-09). */
  readonly sizes: readonly ContainerSize[];
  readonly cache: LogisticsCache;
}

/**
 * D-CEX-05 «Nuevo o editar tamaño de contenedor» (US-CEX-009 y 010): código solo en el alta, nombre y pies, con el TEU
 * calculado a la vista, de solo lectura y anunciado al cambiar (`role="status"`). Los pies se cambian mientras el tamaño
 * no se haya activado nunca; después se muestran como texto. Lo guardado es lo que devuelve el servidor: si su TEU
 * difiere del mostrado, la fila muestra el suyo. Otro tamaño activo con los mismos pies se avisa sin impedir el alta.
 */
export function ContainerSizeDialog({ item, takenCodes, sizes, cache, canValidate, onCreated, onClose }: Props) {
  const gateway = useMdmGateway();
  const locked = item !== null && isClassificationLocked(item);
  const form = useCatalogForm<ContainerSize, ContainerSizeDraft, ContainerSizeField>({
    item,
    initial: () => (item === null ? emptyContainerSizeDraft() : draftFromContainerSize(item)),
    canValidate,
    fields: FIELDS,
    validate: (draft) => validateContainerSizeDraft(draft, { creating: item === null, takenCodes: [...takenCodes.keys()] }),
    message: (field, issue, draft) => {
      const owner = takenCodes.get(normalizeLogisticsCode(draft.code));
      return issue.kind === 'taken' && owner !== undefined ? F.codeTaken(owner) : catalogIssueText(field, issue);
    },
    save: (draft, version, requested) => {
      const input = { ...toContainerSizeInput(item === null ? draft : { ...draft, code: item.code }), ...requested };
      return version === null || item === null ? gateway.createContainerSize(input) : gateway.changeContainerSize(item.code, input, version);
    },
    rejection: (error) => {
      if (hasProblemCode(error, 'logistics.container_size.feet_locked')) return { feet: T.feetLocked };
      if (hasProblemCode(error, 'validation.out_of_range')) return { feet: catalogIssueText('feet', { kind: 'feet_range' }) };
      return null;
    },
    operations: { create: 'CZ-02', change: 'CZ-04' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadContainerSize(item.code)),
    fromItem: draftFromContainerSize,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });
  const { draft, errors } = form;
  // El TEU guardado es el del servidor; mientras los pies no cambien, se muestra ese (US-CEX-009).
  const teu = item !== null && draft.feet.trim() === String(item.feet) ? item.teu : previewTeu(draft.feet);
  const twins = locked ? [] : sizesWithSameFeet(sizes, feetOf(draft.feet), item?.code ?? null);
  const teuId = `${form.id('feet')}-teu`;

  return (
    <CatalogFormSheet form={form} title={item === null ? T.createTitle : T.editTitle(item.name)} conflictText={T.conflict} notFoundSubject="el tamaño de contenedor" onClose={onClose}>
      {item !== null && isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      <CodeAndNameFields form={form} item={item} />
      {locked ? (
        <div id={form.id('feet')} tabIndex={-1} className="flex flex-col gap-1">
          <p className="text-body-large text-on-surface">{T.feetFixed(item.feet)}</p>
          <p className="text-body-medium text-on-surface-variant">{T.feetLocked}</p>
          {errors.feet !== undefined && (
            <p role="alert" className="text-body-medium text-error">
              {errors.feet}
            </p>
          )}
        </div>
      ) : (
        <TextField
          fieldId={form.id('feet')}
          label={T.feet}
          required
          inputMode="numeric"
          autoComplete="off"
          maxLength={2}
          value={draft.feet}
          readOnly={form.submit.pending}
          help={T.feetHelp}
          error={errors.feet}
          onChange={(event) => form.change({ feet: event.target.value }, 'feet')}
          onBlur={() => form.blur('feet')}
        />
      )}
      {twins.length > 0 && <InlineNotice severity="warning" title={twins.map((twin) => T.sameFeet(twin.code, twin.feet)).join(' ')} />}
      <div className="flex flex-col gap-1">
        <span id={`${teuId}-etiqueta`} className="text-label-large text-on-surface-variant">
          {T.teu}
        </span>
        <output id={teuId} aria-labelledby={`${teuId}-etiqueta`} className="text-body-large text-on-surface tabular-nums">
          {teu === null ? T.teuPending : T.teuValue(teu)}
        </output>
        <span className="text-body-small text-on-surface-variant">{T.teuHelp}</span>
      </div>
      <StatusAndPeriodFields form={form} notice={<WillFixNotice locked={locked} active={form.status.active} text={T.feetWillFixOnActivate} />} />
    </CatalogFormSheet>
  );
}
