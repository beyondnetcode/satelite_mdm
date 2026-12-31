import { PARTY_STATUSES, type IdentifierFilter, type IdentifierScheme } from '@mdm/contracts';
import { AdvancedSearchFrame, MultiMasterDataField, SelectField, TextField, type ChoiceOption } from '@suite/ui';
import { useId, useState } from 'react';
import { defaultIdentifierChoice } from '../../../domain/identifier-form.ts';
import { checkIdentifierDraft, normalizeRoleFilter, type IdentifierDraft, type IdentifierDraftCheck, type OrganizationSearch } from '../../../domain/organization-search.ts';
import { useTenantCountry } from '../../../application/tenant-region.ts';
import { CountrySelect } from '../../common/CountrySelect.tsx';
import { PARTY_STATUS_DISPLAY } from '../../common/PartyStatusTag.tsx';
import { EMPTY_IDENTIFIER_DRAFT, IdentifierFields, identifierFieldId, type IdentifierErrors } from './IdentifierSearch.tsx';
import { ORGANIZATIONS_TEXTS as T } from './texts.ts';

/** Lo que el panel aplica a la búsqueda al pulsar «Buscar». */
export type SearchOptionsChange = Pick<OrganizationSearch, 'text' | 'identifier' | 'countryCode' | 'roleTypeCodes' | 'status' | 'businessUnitCodes'>;

interface Draft {
  readonly text: string;
  readonly identifier: IdentifierDraft;
  /** País de la organización (P-01 `countryCode` solo); `''` sin filtro. */
  readonly countryCode: string;
  readonly roleTypeCodes: readonly string[];
  readonly status: string;
  readonly businessUnitCodes: readonly string[];
}

function draftOf(search: OrganizationSearch): Draft {
  return {
    text: search.text,
    identifier: search.identifier ?? EMPTY_IDENTIFIER_DRAFT,
    countryCode: search.countryCode ?? '',
    roleTypeCodes: search.roleTypeCodes,
    status: search.status ?? '',
    businessUnitCodes: search.businessUnitCodes,
  };
}

const EMPTY_DRAFT: Draft = { text: '', identifier: EMPTY_IDENTIFIER_DRAFT, countryCode: '', roleTypeCodes: [], status: '', businessUnitCodes: [] };

/** Sin valor no hay búsqueda por identificador, aunque país y esquema tengan su valor por defecto. */
function checkIdentifier(draft: IdentifierDraft): IdentifierDraftCheck {
  return draft.value.trim() === '' ? { kind: 'empty' } : checkIdentifierDraft(draft);
}

interface Props {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly compact: boolean;
  /** Se abrió para buscar por identificador (vacío por texto): el foco va al valor, con el texto ya volcado. */
  readonly focusIdentifier: boolean;
  readonly search: OrganizationSearch;
  readonly schemes: readonly IdentifierScheme[];
  readonly roleOptions: readonly ChoiceOption[];
  /** Unidades de negocio del catálogo (C-27), también las desactivadas: una empresa puede conservar una (DA-09). `null`: no se filtra por ellas. */
  readonly businessUnitOptions: readonly ChoiceOption[] | null;
  readonly onApply: (change: SearchOptionsChange) => void;
}

/**
 * «Opciones de búsqueda» de P-MDM-01 (UX-MDM-001 §5.3, UI-MDM-001 §5.2 `SearchOptionsDialog`): texto, identificador
 * exacto, rol vigente y estado, aplicados juntos al pulsar «Buscar». Diálogo modal (`<dialog>`: foco atrapado y
 * devuelto al botón que lo abrió); hoja inferior en `compact`. La X, «Cancelar» y `Escape` cierran sin aplicar
 * (`AdvancedSearchFrame`). Se monta de nuevo en cada apertura, con la búsqueda
 * vigente como borrador.
 */
export function SearchOptionsDialog({ open, onClose, compact, focusIdentifier, search, schemes, roleOptions, businessUnitOptions, onApply }: Props) {
  const id = useId();
  const formId = `${id}-formulario`;
  const [draft, setDraft] = useState<Draft>(() =>
    focusIdentifier && search.identifier === null ? { ...draftOf(search), text: '', identifier: { ...EMPTY_IDENTIFIER_DRAFT, value: search.text } } : draftOf(search),
  );
  const [errors, setErrors] = useState<IdentifierErrors>({});
  const tenantCountry = useTenantCountry();
  // Sin país elegido se ofrece el del tenant; se deriva al pintar porque los esquemas pueden llegar con el panel ya abierto.
  const identifierDraft: IdentifierDraft = draft.identifier.countryCode === '' ? { ...draft.identifier, ...defaultIdentifierChoice(schemes, [tenantCountry]) } : draft.identifier;
  const statusOptions = PARTY_STATUSES.map((status) => ({ id: status, name: PARTY_STATUS_DISPLAY[status].text }));

  function submit(): void {
    const check = checkIdentifier(identifierDraft);
    if (check.kind === 'incomplete') {
      setErrors(Object.fromEntries(check.missing.map((field) => [field, T.identifierMissing(field)])));
      document.getElementById(identifierFieldId(id, check.missing[0] ?? 'value'))?.focus();
      return;
    }
    const identifier: IdentifierFilter | null = check.kind === 'complete' ? check.filter : null;
    onApply({
      text: draft.text.trim(),
      identifier,
      // Un identificador exacto ya lleva su país: el filtro por país solo vale sin él.
      countryCode: identifier === null && draft.countryCode !== '' ? draft.countryCode : null,
      roleTypeCodes: normalizeRoleFilter(draft.roleTypeCodes),
      status: PARTY_STATUSES.find((status) => status === draft.status) ?? null,
      businessUnitCodes: normalizeRoleFilter(draft.businessUnitCodes),
    });
  }

  return (
    <AdvancedSearchFrame
      open={open}
      onClose={onClose}
      variant={compact ? 'bottom-sheet' : 'basic'}
      title={T.searchOptions}
      formId={formId}
      submitLabel={T.identifierSubmit}
      resetLabel={T.reset}
      onReset={() => {
        setDraft(EMPTY_DRAFT);
        setErrors({});
      }}
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex flex-col gap-6 pt-2"
      >
        <TextField
          label={T.containsLabel}
          value={draft.text}
          maxLength={200}
          autoComplete="off"
          data-autofocus={focusIdentifier ? undefined : ''}
          onChange={(event) => setDraft({ ...draft, text: event.target.value })}
        />
        <IdentifierFields
          idPrefix={id}
          schemes={schemes}
          draft={identifierDraft}
          errors={errors}
          focusValue={focusIdentifier}
          onChange={(identifier, field) => {
            setDraft({ ...draft, identifier });
            setErrors((previous) => Object.fromEntries(Object.entries(previous).filter(([key]) => key !== field)));
          }}
        />
        <CountrySelect
          fieldId={`${id}-pais-organizacion`}
          label={T.countryFilter}
          help={T.countryFilterHelp}
          value={draft.countryCode}
          onChange={(countryCode) => setDraft({ ...draft, countryCode })}
        />
        <div className="flex flex-col gap-4 medium:flex-row medium:gap-2">
          <MultiMasterDataField
            label={T.roleFilter}
            options={roleOptions}
            selection={draft.roleTypeCodes}
            help={T.roleFilterHelp}
            emptyText={T.anyRole}
            onValueChange={(roleTypeCodes) => setDraft({ ...draft, roleTypeCodes })}
            className="medium:flex-1"
          />
          <SelectField
            label={T.statusFilter}
            options={statusOptions}
            emptyText={T.currentStatuses}
            value={draft.status}
            onChange={(event) => setDraft({ ...draft, status: event.target.value })}
            className="medium:flex-1"
          />
        </div>
        {businessUnitOptions !== null && (
          <MultiMasterDataField
            label={T.businessUnitFilter}
            options={businessUnitOptions}
            selection={draft.businessUnitCodes}
            help={T.businessUnitFilterHelp}
            emptyText={T.anyBusinessUnit}
            onValueChange={(businessUnitCodes) => setDraft({ ...draft, businessUnitCodes })}
          />
        )}
      </form>
    </AdvancedSearchFrame>
  );
}
