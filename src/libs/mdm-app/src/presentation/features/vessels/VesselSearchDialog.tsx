import { normalizeVesselSearch } from '@mdm/contracts';
import { Checkbox, SelectField } from '@suite/ui';
import type { PickedShippingLine } from '../../../domain/vessel-product-form.ts';
import { EMPTY_VESSEL_SEARCH, textIssue, type StatusFilter, type VesselSearch } from '../../../domain/vessel-product-search.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { ShippingLinePicker } from './ShippingLinePicker.tsx';
import { VESSEL_TEXTS as T } from './texts.ts';
import { SearchOptionsForm } from '../../common/SearchOptionsForm.tsx';
interface Draft {
  readonly text: string;
  readonly line: PickedShippingLine | null;
  /** `''`: cualquier bandera. */
  readonly flag: string;
  readonly ineligible: boolean;
  /** `''`: todas. */
  readonly status: string;
}

const EMPTY_DRAFT: Draft = { text: '', line: null, flag: '', ineligible: false, status: '' };

const statusOptions = () => [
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
  readonly search: VesselSearch;
  /** La naviera aplicada con su nombre, si se conoce. */
  readonly line: PickedShippingLine | null;
  readonly onApply: (search: VesselSearch, line: PickedShippingLine | null) => void;
}

/**
 * «Opciones de búsqueda» de «Naves» (UI-MDM-001 §5.2, API-MDM-005 VS-01): texto, naviera, bandera, «Con naviera no elegible» y
 * estado, aplicados juntos al pulsar «Buscar». La X, «Cancelar» y `Escape` cierran sin aplicar ni consultar
 * (`AdvancedSearchFrame`). Se monta de nuevo en cada apertura, con la búsqueda vigente como borrador.
 */
export function VesselSearchDialog({ open, onClose, compact, search, line, onApply }: Props) {
  return (
    <SearchOptionsForm
      open={open}
      onClose={onClose}
      compact={compact}
      texts={T}
      initial={{ text: search.text ?? '', line, flag: search.flagCountryCode ?? '', ineligible: search.ineligible, status: search.status ?? '' }}
      empty={EMPTY_DRAFT}
      normalize={normalizeVesselSearch}
      textIssue={textIssue}
      onApply={(draft, text) =>
        onApply(
          {
            ...EMPTY_VESSEL_SEARCH,
            text,
            shippingLinePartyId: draft.line?.partyId ?? null,
            flagCountryCode: draft.flag === '' ? null : draft.flag,
            ineligible: draft.ineligible,
            status: statusOf(draft.status),
          },
          draft.line,
        )
      }
    >
      {({ draft, change, fieldId, pickerKey }) => (
        <>
          <ShippingLinePicker key={pickerKey} fieldId={fieldId('naviera')} picked={draft.line} onPick={(picked) => change({ line: picked })} />
          <CountrySelect fieldId={fieldId('bandera')} label={T.flag} value={draft.flag} onChange={(flag) => change({ flag })} />
          <Checkbox label={T.ineligibleField} description={T.ineligibleHelp} checked={draft.ineligible} onChange={(ineligible) => change({ ineligible })} />
          <SelectField label={T.status} options={statusOptions()} emptyText={T.statusAny} value={draft.status} onChange={(event) => change({ status: event.target.value })} />
        </>
      )}
    </SearchOptionsForm>
  );
}
