import { useQuery } from '@tanstack/react-query';
import { useBusinessPartnerSupport } from './business-partner-support.ts';
import { useMdmGateway } from './gateway-context.ts';
import { mdmQueries } from './queries.ts';
import { useMdmSession } from './session-context.ts';

/**
 * Empresas del grupo entre las que se elige la del rol (D-074). Vacía si no hay nada que elegir: el tenant tiene una sola empresa o
 * el servidor aún no admite el rol por empresa. `partyId`: el socio que lo recibe, que no puede ser su propia empresa; `null` en el alta.
 */
export function useRoleCompanies(partyId: string | null): ReadonlyArray<{ readonly id: string; readonly name: string }> {
  const gateway = useMdmGateway();
  const { role } = useMdmSession();
  const supported = useBusinessPartnerSupport();
  const companies = useQuery({ ...mdmQueries.ownCompanies(gateway, role), enabled: supported }).data?.items ?? [];
  if (companies.length < 2) return [];
  return companies.filter((company) => company.id !== partyId).map((company) => ({ id: company.id, name: `${company.legalName} (${company.code})` }));
}
