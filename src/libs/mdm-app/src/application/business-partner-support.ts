import { useQuery } from '@tanstack/react-query';
import { useMdmGateway } from './gateway-context.ts';
import { mdmQueries } from './queries.ts';

/**
 * ¿Admite el servidor lo de la 0.33.0 (D-074): empresa del rol, propósito de la sede y naturaleza del tipo de rol? Lo dice C-37, que
 * un servidor anterior no tiene. Mientras se sabe, no.
 */
export function useBusinessPartnerSupport(): boolean {
  const schemes = useQuery(mdmQueries.classificationSchemes(useMdmGateway())).data;
  return schemes !== undefined && schemes !== null;
}
