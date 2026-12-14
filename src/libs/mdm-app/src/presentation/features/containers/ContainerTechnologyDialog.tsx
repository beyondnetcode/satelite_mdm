import { normalizeLogisticsCode, type ContainerTechnology } from '@mdm/contracts';
import { useMdmGateway } from '../../../application/gateway-context.ts';
import type { LogisticsCache } from '../../../application/logistics-queries.ts';
import {
  draftFromContainerTechnology,
  emptyContainerTechnologyDraft,
  isPendingValidation,
  toContainerTechnologyInput,
  validateContainerTechnologyDraft,
  type ContainerTechnologyDraft,
  type ContainerTechnologyField,
} from '../../../domain/logistics-catalog.ts';
import { CATALOG_FORM_TEXTS as F, catalogIssueText } from '../logistics-catalog/catalog-texts.ts';
import { CatalogFormSheet, CodeAndNameFields, StatusAndPeriodFields } from '../logistics-catalog/CatalogFormFields.tsx';
import type { CatalogFormProps } from '../logistics-catalog/CatalogTab.tsx';
import { useCatalogForm } from '../logistics-catalog/use-catalog-form.ts';
import { CONTAINER_TECHNOLOGY_DIALOG_TEXTS as T } from './texts.ts';

const FIELDS: readonly ContainerTechnologyField[] = ['code', 'name', 'validFrom', 'validTo'];

interface Props extends CatalogFormProps<ContainerTechnology> {
  readonly cache: LogisticsCache;
}

/**
 * D-CEX-06 «Nueva o editar tecnología de contenedor» (US-CEX-011 y 012): código solo en el alta y nombre, sin otros
 * campos. MDM no relaciona la tecnología con el tipo: qué tipos la exigen lo decide SIL con «Refrigerado» (0292-D4).
 */
export function ContainerTechnologyDialog({ item, takenCodes, cache, canValidate, onCreated, onClose }: Props) {
  const gateway = useMdmGateway();
  const form = useCatalogForm<ContainerTechnology, ContainerTechnologyDraft, ContainerTechnologyField>({
    item,
    initial: () => (item === null ? emptyContainerTechnologyDraft() : draftFromContainerTechnology(item)),
    canValidate,
    fields: FIELDS,
    validate: (draft) => validateContainerTechnologyDraft(draft, { creating: item === null, takenCodes: [...takenCodes.keys()] }),
    message: (field, issue, draft) => {
      const owner = takenCodes.get(normalizeLogisticsCode(draft.code));
      return issue.kind === 'taken' && owner !== undefined ? F.codeTaken(owner) : catalogIssueText(field, issue);
    },
    save: (draft, version, requested) => {
      const input = { ...toContainerTechnologyInput(item === null ? draft : { ...draft, code: item.code }), ...requested };
      return version === null || item === null ? gateway.createContainerTechnology(input) : gateway.changeContainerTechnology(item.code, input, version);
    },
    operations: { create: 'CX-02', change: 'CX-04' },
    reload: () => (item === null ? Promise.resolve(null) : cache.reloadContainerTechnology(item.code)),
    fromItem: draftFromContainerTechnology,
    afterWrite: cache.afterWrite,
    onCreated,
    onClose,
  });

  return (
    <CatalogFormSheet form={form} title={item === null ? T.createTitle : T.editTitle(item.name)} conflictText={T.conflict} notFoundSubject="la tecnología de contenedor" onClose={onClose}>
      {item !== null && isPendingValidation(item) && <p className="text-body-medium text-on-surface-variant">{F.pendingStays}</p>}
      <CodeAndNameFields form={form} item={item} />
      <StatusAndPeriodFields form={form} />
    </CatalogFormSheet>
  );
}
