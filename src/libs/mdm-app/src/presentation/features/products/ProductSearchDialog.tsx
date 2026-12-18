import { normalizeVesselSearch } from '@mdm/contracts';
import { Checkbox, SelectField, type SelectOption } from '@suite/ui';
import { EMPTY_PRODUCT_SEARCH, textIssue, type ProductSearch, type StatusFilter } from '../../../domain/vessel-product-search.ts';
import { PRODUCT_TEXTS as T } from './texts.ts';
import { SearchOptionsForm } from '../../common/SearchOptionsForm.tsx';
interface Draft {
  readonly text: string;
  /** `''`: cualquier tipo. */
  readonly productTypeCode: string;
  /** `''`: cualquier IMO. */
  readonly division: string;
  readonly withoutProductTypes: boolean;
  /** `''`: todos. */
  readonly status: string;
}

const EMPTY_DRAFT: Draft = { text: '', productTypeCode: '', division: '', withoutProductTypes: false, status: '' };

const statusOptions = (): readonly SelectOption[] => [
  { id: 'active', name: T.statusActive },
  { id: 'inactive', name: T.statusInactive },
];

function statusOf(value: string): StatusFilter | null {
  return value === 'active' || value === 'inactive' ? value : null;
}

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly compact: boolean;
  readonly search: ProductSearch;
  /** Tipos de producto (C-01) e IMO (divisiones de mercancía peligrosa) para elegir. */
  readonly productTypes: readonly SelectOption[];
  readonly divisions: readonly SelectOption[];
  readonly onApply: (search: ProductSearch) => void;
}

/**
 * «Opciones de búsqueda» de «Productos» (UI-MDM-001 §5.2, API-MDM-005 PD-01): texto, tipo de producto, IMO, «Sin tipo de
 * producto» y estado, aplicados juntos al pulsar «Buscar». La X, «Cancelar» y `Escape` cierran sin aplicar ni consultar
 * (`AdvancedSearchFrame`). Se monta de nuevo en cada apertura, con la búsqueda vigente como borrador.
 */
export function ProductSearchDialog({ open, onClose, compact, search, productTypes, divisions, onApply }: Props) {
  return (
    <SearchOptionsForm
      open={open}
      onClose={onClose}
      compact={compact}
      texts={T}
      initial={{
        text: search.text ?? '',
        productTypeCode: search.productTypeCode ?? '',
        division: search.dangerousGoodsDivisionCode ?? '',
        withoutProductTypes: search.withoutProductTypes,
        status: search.status ?? '',
      }}
      empty={EMPTY_DRAFT}
      normalize={normalizeVesselSearch}
      textIssue={textIssue}
      onApply={(draft, text) =>
        onApply({
          ...EMPTY_PRODUCT_SEARCH,
          text,
          productTypeCode: draft.productTypeCode === '' ? null : draft.productTypeCode,
          dangerousGoodsDivisionCode: draft.division === '' ? null : draft.division,
          withoutProductTypes: draft.withoutProductTypes,
          status: statusOf(draft.status),
        })
      }
    >
      {({ draft, change }) => (
        <>
          <div className="flex flex-col gap-4 medium:flex-row medium:gap-2">
            <SelectField
              label={T.productType}
              options={productTypes}
              emptyText={T.productTypeAny}
              value={draft.productTypeCode}
              onChange={(event) => change({ productTypeCode: event.target.value })}
              className="medium:flex-1"
            />
            <SelectField
              label={T.division}
              options={divisions}
              emptyText={T.divisionAny}
              value={draft.division}
              onChange={(event) => change({ division: event.target.value })}
              className="medium:flex-1"
            />
          </div>
          <Checkbox label={T.withoutTypesField} description={T.withoutTypesHelp} checked={draft.withoutProductTypes} onChange={(withoutProductTypes) => change({ withoutProductTypes })} />
          <SelectField label={T.status} options={statusOptions()} emptyText={T.statusAny} value={draft.status} onChange={(event) => change({ status: event.target.value })} />
        </>
      )}
    </SearchOptionsForm>
  );
}
