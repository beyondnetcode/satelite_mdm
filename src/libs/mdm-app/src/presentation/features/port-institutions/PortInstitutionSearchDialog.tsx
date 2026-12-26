import { normalizePortInstitutionSearch } from '@mdm/contracts';
import { SelectField, type SelectOption } from '@suite/ui';
import type { PickedInstitution, PickedPort } from '../../../domain/port-institution-form.ts';
import { EMPTY_PORT_INSTITUTION_SEARCH, searchTextIssue, type PortInstitutionSearch } from '../../../domain/port-institution-search.ts';
import { InstitutionPicker, SeaportPicker } from './PortInstitutionPickers.tsx';
import { PORT_INSTITUTION_TEXTS as T } from './texts.ts';
import { SearchOptionsForm } from '../../common/SearchOptionsForm.tsx';
interface Draft {
  readonly text: string;
  readonly port: PickedPort | null;
  readonly institution: PickedInstitution | null;
  /** `''`: todas. */
  readonly status: string;
}

const EMPTY_DRAFT: Draft = { text: '', port: null, institution: null, status: '' };

const statusOptions = (): readonly SelectOption[] => [
  { id: 'active', name: T.statusActive },
  { id: 'inactive', name: T.statusInactive },
];

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly compact: boolean;
  readonly search: PortInstitutionSearch;
  /** Puerto e institución aplicados, con su nombre si se conoce. */
  readonly port: PickedPort | null;
  readonly institution: PickedInstitution | null;
  readonly onApply: (search: PortInstitutionSearch, port: PickedPort | null, institution: PickedInstitution | null) => void;
}

/**
 * «Opciones de búsqueda» de «Puertos e instituciones» (UI-MDM-001 §5.2, PROP-MDM-008 §6, PI-01): texto, puerto, institución y
 * estado, aplicados juntos al pulsar «Buscar». La X, «Cancelar» y `Escape` cierran sin aplicar ni consultar
 * (`AdvancedSearchFrame`). Se monta de nuevo en cada apertura, con la búsqueda vigente como borrador.
 */
export function PortInstitutionSearchDialog({ open, onClose, compact, search, port, institution, onApply }: Props) {
  return (
    <SearchOptionsForm
      open={open}
      onClose={onClose}
      compact={compact}
      texts={T}
      initial={{ text: search.text ?? '', port, institution, status: search.status ?? '' }}
      empty={EMPTY_DRAFT}
      normalize={normalizePortInstitutionSearch}
      textIssue={searchTextIssue}
      onApply={(draft, text) =>
        onApply(
          {
            ...EMPTY_PORT_INSTITUTION_SEARCH,
            text,
            unLocode: draft.port?.unLocode ?? null,
            institutionPartyId: draft.institution?.partyId ?? null,
            status: draft.status === 'active' || draft.status === 'inactive' ? draft.status : null,
          },
          draft.port,
          draft.institution,
        )
      }
    >
      {({ draft, change, fieldId, pickerKey }) => (
        <>
          <SeaportPicker key={`puerto-${String(pickerKey)}`} fieldId={fieldId('puerto')} picked={draft.port} includeInactive onPick={(picked) => change({ port: picked })} />
          <InstitutionPicker key={`institucion-${String(pickerKey)}`} fieldId={fieldId('institucion')} picked={draft.institution} onPick={(picked) => change({ institution: picked })} />
          <SelectField label={T.status} options={statusOptions()} emptyText={T.statusAny} value={draft.status} onChange={(event) => change({ status: event.target.value })} />
        </>
      )}
    </SearchOptionsForm>
  );
}
