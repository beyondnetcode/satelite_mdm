import { hasProblemCode, normalizeLogisticsCode, SHIPMENT_MODALITIES, type ProductType, type ShipmentModality, type ShipmentType } from '@mdm/contracts';
import { SelectField } from '@suite/ui';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import {
  draftFromProductType,
  draftFromShipmentType,
  emptyProductTypeDraft,
  emptyShipmentTypeDraft,
  isPendingValidation,
  toProductTypeInput,
  toShipmentTypeInput,
  validateProductTypeDraft,
  validateShipmentTypeDraft,
  type ContainerTechnologyField,
  type ProductTypeDraft,
  type ShipmentTypeDraft,
  type ShipmentTypeField,
} from '../../../domain/logistics-catalog.ts';
import { CATALOG_FORM_TEXTS as F, catalogIssueText } from '../logistics-catalog/catalog-texts.ts';
import { CatalogFormSheet, CodeAndNameFields, StatusAndPeriodFields } from '../logistics-catalog/CatalogFormFields.tsx';
import type { CatalogFormProps } from '../logistics-catalog/CatalogTab.tsx';
import { useCatalogForm } from '../logistics-catalog/use-catalog-form.ts';
import { MODALITY_LABEL, PRODUCT_TYPE_DIALOG_TEXTS as P, SHIPMENT_TYPE_DIALOG_TEXTS as S } from './texts.ts';

const PRODUCT_FIELDS: readonly ContainerTechnologyField[] = ['code', 'name', 'validFrom', 'validTo'];
const SHIPMENT_FIELDS: readonly ShipmentTypeField[] = ['code', 'name', 'modality', 'validFrom', 'validTo'];
const modalityOptions = () => SHIPMENT_MODALITIES.map((id) => ({ id, name: MODALITY_LABEL[id] }));

interface Props<T> extends CatalogFormProps<T> {
  readonly cache: LogisticsCache;
}

function isModality(value: string): value is ShipmentModality {
  return (SHIPMENT_MODALITIES as readonly string[]).includes(value);
}

/** «Nuevo o editar tipo de producto» (US-CEX-033): código solo en el alta y nombre, sin marcas de la carga. */
export function ProductTypeDialog({ item, takenCodes, cache, canValidate, onCreated, onClose }: Props<ProductType>) {
  const gateway = useMdmGateway();
  const form = useCatalogForm<ProductType, ProductTypeDraft, ContainerTechnologyField>({
    item,
    initial: () => (item === null ? emptyProductTypeDraft() : draftFromProductType(item)),
    canValidate,
    fields: PRODUCT_FIELDS,
    validate: (draft) => validateProductTypeDraft(draft, { creating: item === null, takenCodes: [...takenCodes.keys()] }),
    message: (field, issue, draft) => {
      const owner = takenCodes.get(normalizeLogisticsCode(draft.code));
      return issue.kind === 'taken' && owner !== undefined ? F.codeTaken(owner) : catalogIssueText(field, issue);
    },
    save: (draft, version, requested) => {
      const input = { ...toProductTypeInput(item === null ? draft : { ...draft, code: item.code }), ...requested };
      return version === null || item === null ? gateway.createProductType(input) : gateway.changeProductType(item.code, input, version);
    },
    operations: { create: 'PT-02', change: 'PT-04' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadProductType(item.code)),
    fromItem: draftFromProductType,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });

  return (
    <CatalogFormSheet form={form} title={item === null ? P.createTitle : P.editTitle(item.name)} conflictText={P.conflict} notFoundSubject="el tipo de producto" onClose={onClose}>
      {item !== null && isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      <CodeAndNameFields form={form} item={item} />
      <StatusAndPeriodFields form={form} />
    </CatalogFormSheet>
  );
}

/** «Nuevo o editar tipo de embarque» (US-CEX-034): código solo en el alta, nombre y modalidad (una de las ocho, cambiable). */
export function ShipmentTypeDialog({ item, takenCodes, cache, canValidate, onCreated, onClose }: Props<ShipmentType>) {
  const gateway = useMdmGateway();
  const form = useCatalogForm<ShipmentType, ShipmentTypeDraft, ShipmentTypeField>({
    item,
    initial: () => (item === null ? emptyShipmentTypeDraft() : draftFromShipmentType(item)),
    canValidate,
    fields: SHIPMENT_FIELDS,
    validate: (draft) => validateShipmentTypeDraft(draft, { creating: item === null, takenCodes: [...takenCodes.keys()] }),
    message: (field, issue, draft) => {
      const owner = takenCodes.get(normalizeLogisticsCode(draft.code));
      return issue.kind === 'taken' && owner !== undefined ? F.codeTaken(owner) : catalogIssueText(field, issue);
    },
    save: (draft, version, requested) => {
      const input = { ...toShipmentTypeInput(item === null ? draft : { ...draft, code: item.code }), ...requested };
      return version === null || item === null ? gateway.createShipmentType(input) : gateway.changeShipmentType(item.code, input, version);
    },
    rejection: (error) => (hasProblemCode(error, 'logistics.shipment_type.modality_invalid') ? { modality: catalogIssueText('modality', { kind: 'required' }) } : null),
    operations: { create: 'ST-02', change: 'ST-04' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadShipmentType(item.code)),
    fromItem: draftFromShipmentType,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });
  const { draft, errors } = form;

  return (
    <CatalogFormSheet form={form} title={item === null ? S.createTitle : S.editTitle(item.name)} conflictText={S.conflict} notFoundSubject="el tipo de embarque" onClose={onClose}>
      {item !== null && isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      <CodeAndNameFields form={form} item={item} />
      <SelectField
        fieldId={form.id('modality')}
        label={S.modality}
        required
        options={modalityOptions()}
        emptyText={S.modalityEmpty}
        value={draft.modality}
        help={S.modalityHelp}
        error={errors.modality}
        onChange={(event) => form.change({ modality: isModality(event.target.value) ? event.target.value : '' }, 'modality')}
        onBlur={() => form.blur('modality')}
      />
      <StatusAndPeriodFields form={form} />
    </CatalogFormSheet>
  );
}
