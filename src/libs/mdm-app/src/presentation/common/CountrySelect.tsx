import type { CountrySummary } from '@mdm/contracts';
import { LoadError, MasterDataSelect, localized, type SelectOption } from '@suite/ui';
import { useQuery } from '@tanstack/react-query';
import { useMdmGateway } from '../../application/gateway-context.ts';
import { mdmQueries } from '../../application/queries.ts';
import { useTenantCountry } from '../../application/tenant-region.ts';
import { useMdmSession } from '../../application/session-context.ts';

const TEXTS = localized({
  es: {
    empty: 'Ningún país coincide con lo escrito.',
    help: 'Escribe parte del nombre para buscar el país, o elígelo de la lista.',
    subject: 'los países',
  },
  en: {
    empty: 'No country matches what you typed.',
    help: 'Type part of the name to search for the country, or choose it from the list.',
    subject: 'the countries',
  },
});

/** G-780 y G-776: el país del tenant primero y luego el resto por nombre en español, sin depender del orden en que llegue la lista. */
export function sortCountries(countries: readonly CountrySummary[], first: string): readonly CountrySummary[] {
  return countries.toSorted((a, b) => {
    if (a.alpha2 === first || b.alpha2 === first) return a.alpha2 === first ? (b.alpha2 === first ? 0 : -1) : 1;
    return a.officialName.localeCompare(b.officialName, 'es') || a.alpha2.localeCompare(b.alpha2);
  });
}

/** Opciones: los países activos y, siempre, el elegido (aunque ya no esté activo o no figure). Filtra `MasterDataSelect`. */
export function countryChoices(countries: readonly CountrySummary[], selected: string, first: string): readonly SelectOption[] {
  const shown = sortCountries(countries, first).filter((country) => country.status === 'Active');
  const options = shown.map((country) => ({ id: country.alpha2, name: country.officialName }));
  if (selected === '' || options.some((option) => option.id === selected)) return options;
  const known = countries.find((country) => country.alpha2 === selected);
  return [{ id: selected, name: known?.officialName ?? selected }, ...options];
}

interface Props {
  readonly fieldId: string;
  readonly label: string;
  /** Código ISO de 2 letras elegido, `''` sin elegir. */
  readonly value: string;
  readonly onChange: (alpha2: string) => void;
  readonly required?: boolean;
  readonly readOnly?: boolean;
  readonly error?: string | undefined;
  readonly help?: string;
  /** Foco inicial del formulario en la lista (`data-autofocus`, como el resto de campos). */
  readonly initialFocus?: boolean;
}

/**
 * País elegido de la lista de Geografía (CO-01), con su nombre en español: el código ISO no se escribe (G-759). Un solo
 * campo: al hacer clic se despliega la lista y al escribir se filtra por el nombre, sin tildes ni mayúsculas
 * (`MasterDataSelect`). Solo se elige de la lista; el país ya elegido nunca desaparece de ella.
 */
export function CountrySelect({ fieldId, label, value, onChange, required, readOnly, error, help, initialFocus = false }: Props) {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const tenantCountry = useTenantCountry();
  const countries = useQuery(mdmQueries.countries(gateway, role));
  if (countries.isError) return <LoadError subject={TEXTS.subject} error={countries.error} onRetry={() => void countries.refetch()} />;
  const items = countries.data?.items ?? [];
  return (
    <MasterDataSelect
      fieldId={fieldId}
      label={label}
      {...(required === undefined ? {} : { required })}
      options={countryChoices(items, value, tenantCountry)}
      value={value}
      onValueChange={onChange}
      loading={countries.isPending}
      disabled={readOnly === true}
      masterData={TEXTS.subject}
      emptyText={TEXTS.empty}
      error={error}
      help={help ?? TEXTS.help}
      {...(initialFocus ? { 'data-autofocus': '' } : {})}
    />
  );
}
