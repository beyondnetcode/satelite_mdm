import { hasProblemCode, type DangerousGoodsClass } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import {
  draftFromDangerousGoodsClass,
  toDangerousGoodsClassChange,
  validateDangerousGoodsClassDraft,
  type DangerousGoodsClassDraft,
  type DangerousGoodsClassField,
} from '../../../domain/dangerous-goods.ts';
import { isPendingValidation } from '../../../domain/logistics-catalog.ts';
import { CATALOG_FORM_TEXTS as F, catalogIssueText } from '../logistics-catalog/catalog-texts.ts';
import { CatalogFormSheet, StatusAndPeriodFields } from '../logistics-catalog/CatalogFormFields.tsx';
import type { CatalogFormProps } from '../logistics-catalog/CatalogTab.tsx';
import { useCatalogForm } from '../logistics-catalog/use-catalog-form.ts';
import { NameAndDescriptionFields } from './NameAndDescriptionFields.tsx';
import { CLASS_DIALOG_TEXTS as T } from './texts.ts';

const FIELDS: readonly DangerousGoodsClassField[] = ['name', 'description', 'validFrom', 'validTo'];

interface Props extends CatalogFormProps<DangerousGoodsClass> {
  readonly cache: LogisticsCache;
}

/**
 * «Editar categoría IMO» (DG-03): las categorías no tienen alta a mano (§3.7), así que la hoja siempre corrige una que
 * existe. Nombre, descripción y vigencia; el código y «con divisiones» son oficiales y se muestran como texto. `412` con
 * «Recargar y revisar», los rechazos del servidor en su campo y `403` sin cerrar.
 */
export function DangerousGoodsClassDialog({ item, cache, canValidate, onCreated, onClose }: Props) {
  const gateway = useMdmGateway();
  const form = useCatalogForm<DangerousGoodsClass, DangerousGoodsClassDraft, DangerousGoodsClassField>({
    item,
    initial: () => (item === null ? { code: '', name: '', description: '', validFrom: '', validTo: '' } : draftFromDangerousGoodsClass(item)),
    fields: FIELDS,
    validate: validateDangerousGoodsClassDraft,
    message: (field, issue) => catalogIssueText(field, issue),
    canValidate,
    save: (draft, version, requested) => gateway.changeDangerousGoodsClass(draft.code, { ...toDangerousGoodsClassChange(draft), ...requested }, version ?? 0),
    // D-1062: desactivarla con IMO activos es 409 y no se guarda nada.
    explainStatus: (error) => (hasProblemCode(error, 'logistics.dangerous_goods_class_in_use') ? T.inUse : null),
    operations: { create: 'DG-03', change: 'DG-03' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadDangerousGoodsClass(item.code)),
    fromItem: draftFromDangerousGoodsClass,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });
  if (item === null) return null;

  return (
    <CatalogFormSheet form={form} title={T.editTitle(item.name)} conflictText={T.conflict} notFoundSubject="la categoría IMO" onClose={onClose}>
      {isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      <p className="text-body-large text-on-surface">{T.codeFixed(item.code)}</p>
      <div className="flex flex-col gap-1">
        <p className="text-body-large text-on-surface">{T.divisions(item.hasDivisions)}</p>
        <p className="text-body-medium text-on-surface-variant">{T.divisionsFixed}</p>
      </div>
      <NameAndDescriptionFields form={form} item={item} texts={T} />
      <StatusAndPeriodFields form={form} />
    </CatalogFormSheet>
  );
}
