import type { IdentifierScheme } from '@mdm/contracts';
import { SelectField, TextField, type SelectOption } from '@suite/ui';
import type { IdentifierDraft, IdentifierField } from '../../../domain/organization-search.ts';
import { useCountryName } from '../../../application/countries.ts';
import { countryOptions } from '../../common/identifier-display.ts';
import { ORGANIZATIONS_TEXTS as T } from './texts.ts';

export type IdentifierErrors = Partial<Record<IdentifierField, string>>;

/** Sin país elegido todavía: el panel ofrece el del tenant y su esquema (`defaultIdentifierChoice`). */
export const EMPTY_IDENTIFIER_DRAFT: IdentifierDraft = { countryCode: '', schemeCode: '', value: '' };

/** Id del campo de la búsqueda por identificador, para llevarle el foco. */
export function identifierFieldId(prefix: string, field: IdentifierField): string {
  return `${prefix}-${field}`;
}

interface Props {
  readonly idPrefix: string;
  readonly schemes: readonly IdentifierScheme[];
  readonly draft: IdentifierDraft;
  readonly errors: IdentifierErrors;
  readonly onChange: (draft: IdentifierDraft, field: IdentifierField) => void;
  /** El panel se abrió para buscar por identificador: el foco va al valor. */
  readonly focusValue: boolean;
}

/**
 * Búsqueda exacta por identificador dentro de «Opciones de búsqueda» (US-MDM-001): país, esquema y valor juntos. Elegir
 * país filtra los esquemas sin enviar nada (WCAG 3.2.2); quien envía y valida es el panel (UX-MDM-001 §6.3).
 */
export function IdentifierFields({ idPrefix, schemes, draft, errors, onChange, focusValue }: Props) {
  const countryNameOf = useCountryName();
  const countries: SelectOption[] = countryOptions(schemes, countryNameOf);
  const countrySchemes: SelectOption[] = schemes
    .filter((scheme) => scheme.countryCode === draft.countryCode)
    .map((scheme) => ({ id: scheme.code, name: scheme.name }));

  function change(field: IdentifierField, value: string): void {
    // Cambiar de país invalida el esquema elegido: el catálogo es por país.
    onChange(field === 'countryCode' ? { ...draft, countryCode: value, schemeCode: '' } : { ...draft, [field]: value }, field);
  }

  return (
    <fieldset className="flex flex-col gap-4 medium:flex-row medium:items-start medium:gap-2">
      <legend className="mb-2 text-title-small text-on-surface-variant">{T.identifierLegend}</legend>
      <SelectField
        fieldId={identifierFieldId(idPrefix, 'countryCode')}
        label={T.country}
        options={countries}
        value={draft.countryCode}
        error={errors.countryCode}
        onChange={(event) => change('countryCode', event.target.value)}
        className="medium:w-32"
      />
      <SelectField
        fieldId={identifierFieldId(idPrefix, 'schemeCode')}
        label={T.scheme}
        options={countrySchemes}
        value={draft.schemeCode}
        error={errors.schemeCode}
        onChange={(event) => change('schemeCode', event.target.value)}
        className="medium:w-44"
      />
      <TextField
        fieldId={identifierFieldId(idPrefix, 'value')}
        label={T.value}
        value={draft.value}
        maxLength={50}
        autoComplete="off"
        inputMode="text"
        error={errors.value}
        data-autofocus={focusValue ? '' : undefined}
        onChange={(event) => change('value', event.target.value)}
        className="medium:flex-1"
      />
    </fieldset>
  );
}
