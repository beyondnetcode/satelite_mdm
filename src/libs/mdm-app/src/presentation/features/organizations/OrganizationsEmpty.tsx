import { EmptyState, Button, buttonStyles } from '@suite/ui';
import { Link } from 'react-router';
import type { OrganizationSearch } from '../../../domain/organization-search.ts';
import { NEW_ORGANIZATION_PATH } from '../../mdm-roots.ts';
import { ORGANIZATIONS_TEXTS as T } from './texts.ts';

interface Props {
  readonly search: OrganizationSearch;
  readonly canRegister: boolean;
  readonly onSearchByIdentifier: () => void;
  readonly onClear: () => void;
}

/** Alta con el identificador ya escrito (WCAG 3.3.7, AC-16). */
function newOrganizationLink(search: OrganizationSearch): string {
  if (search.identifier === null) return NEW_ORGANIZATION_PATH;
  const { countryCode, schemeCode, value } = search.identifier;
  return `${NEW_ORGANIZATION_PATH}?${new URLSearchParams({ pais: countryCode, esquema: schemeCode, valor: value }).toString()}`;
}

/** Los cuatro vacíos de P-MDM-01 (UX-MDM-001 §6.4). Solo se anuncia si viene de buscar o filtrar. */
export function OrganizationsEmpty({ search, canRegister, onSearchByIdentifier, onClear }: Props) {
  const register = canRegister ? (
    <Link to={newOrganizationLink(search)} className={buttonStyles('tonal')}>
      {T.newOrganization}
    </Link>
  ) : undefined;
  if (search.identifier !== null) {
    return <EmptyState icon="search" announce title={T.emptyIdentifier(search.identifier.schemeCode, search.identifier.value)} action={register} />;
  }
  if (search.roleTypeCodes.length > 0 || search.status !== null) {
    return <EmptyState icon="tune" announce title={T.emptyFilters} action={<Button onClick={onClear}>{T.clearFilters}</Button>} />;
  }
  if (search.text !== '') {
    return (
      <EmptyState
        icon="search"
        announce
        title={T.emptyText(search.text)}
        action={
          <span className="flex flex-wrap justify-center gap-2">
            <Button onClick={onSearchByIdentifier}>{T.identifierToggle}</Button>
            {register}
          </span>
        }
      >
        {T.emptyTextHelp}
      </EmptyState>
    );
  }
  // Sin filtros la pantalla no consulta (ADR-0283): el vacío siempre responde a una búsqueda.
  return <EmptyState icon="tune" announce title={T.emptyFilters} action={<Button onClick={onClear}>{T.clearFilters}</Button>} />;
}
