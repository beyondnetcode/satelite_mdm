import { hasProblemCode, normalizeLogisticsCode, type ContainerType } from '@mdm/contracts';
import { Switch } from '@suite/ui';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import {
  draftFromContainerType,
  emptyContainerTypeDraft,
  isClassificationLocked,
  isPendingValidation,
  toContainerTypeInput,
  validateContainerTypeDraft,
  type ContainerTypeDraft,
} from '../../../domain/logistics-catalog.ts';
import { CATALOG_FORM_TEXTS as F, catalogIssueText } from '../logistics-catalog/catalog-texts.ts';
import { CatalogFormSheet, CodeAndNameFields, StatusAndPeriodFields, WillFixNotice } from '../logistics-catalog/CatalogFormFields.tsx';
import type { CatalogFormProps } from '../logistics-catalog/CatalogTab.tsx';
import { useCatalogForm } from '../logistics-catalog/use-catalog-form.ts';
import { CONTAINER_TYPE_DIALOG_TEXTS as T } from './texts.ts';

type Field = 'code' | 'name' | 'isReefer' | 'validFrom' | 'validTo';

const FIELDS: readonly Field[] = ['code', 'name', 'isReefer', 'validFrom', 'validTo'];

interface Props extends CatalogFormProps<ContainerType> {
  readonly cache: LogisticsCache;
}

/**
 * D-CEX-03 «Nuevo o editar tipo de contenedor» (US-CEX-007 y 008): código solo en el alta, nombre, el interruptor
 * «Refrigerado» (apagado por defecto) y, al corregir, la vigencia. «Refrigerado» se cambia mientras el tipo no se haya
 * activado nunca; después se muestra como texto con su motivo y, si aun así llegara otro valor, el `409` va en ese campo.
 */
export function ContainerTypeDialog({ item, takenCodes, cache, canValidate, onCreated, onClose }: Props) {
  const gateway = useMdmGateway();
  const locked = item !== null && isClassificationLocked(item);
  const form = useCatalogForm<ContainerType, ContainerTypeDraft, Field>({
    item,
    initial: () => (item === null ? emptyContainerTypeDraft() : draftFromContainerType(item)),
    canValidate,
    fields: FIELDS,
    validate: (draft) => validateContainerTypeDraft(draft, { creating: item === null, takenCodes: [...takenCodes.keys()] }),
    message: (field, issue, draft) => {
      const owner = takenCodes.get(normalizeLogisticsCode(draft.code));
      return issue.kind === 'taken' && owner !== undefined ? F.codeTaken(owner) : catalogIssueText(field, issue);
    },
    save: (draft, version, requested) => {
      const input = { ...toContainerTypeInput(item === null ? draft : { ...draft, code: item.code }), ...requested };
      return version === null || item === null ? gateway.createContainerType(input) : gateway.changeContainerType(item.code, input, version);
    },
    rejection: (error) => (hasProblemCode(error, 'logistics.container_type.reefer_locked') ? { isReefer: T.reeferLocked } : null),
    operations: { create: 'CT-02', change: 'CT-04' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadContainerType(item.code)),
    fromItem: draftFromContainerType,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });
  const { draft, errors } = form;

  return (
    <CatalogFormSheet form={form} title={item === null ? T.createTitle : T.editTitle(item.name)} conflictText={T.conflict} notFoundSubject="el tipo de contenedor" onClose={onClose}>
      {item !== null && isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      <CodeAndNameFields form={form} item={item} />
      {locked ? (
        <div id={form.id('isReefer')} tabIndex={-1} className="flex flex-col gap-1">
          <p className="text-body-large text-on-surface">{T.reeferFixed(draft.isReefer)}</p>
          <p className="text-body-medium text-on-surface-variant">{T.reeferLocked}</p>
          {errors.isReefer !== undefined && (
            <p role="alert" className="text-body-medium text-error">
              {errors.isReefer}
            </p>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <Switch
            id={form.id('isReefer')}
            label={T.reefer}
            description={draft.isReefer ? `${T.reeferHelp} ${T.reeferWillLock}` : T.reeferWillLock}
            active={draft.isReefer}
            disabled={form.submit.pending}
            onChange={(active) => form.change({ isReefer: active }, 'isReefer')}
          />
          {errors.isReefer !== undefined && (
            <p role="alert" className="text-body-medium text-error">
              {errors.isReefer}
            </p>
          )}
        </div>
      )}
      <StatusAndPeriodFields form={form} notice={<WillFixNotice locked={locked} active={form.status.active} text={T.reeferWillFixOnActivate(draft.isReefer)} />} />
    </CatalogFormSheet>
  );
}
