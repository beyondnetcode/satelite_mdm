import { MdmContractError, parseSuiteTenant, parseSuiteTenantPage, parseTenantCompany, SUITE_TENANT_PAGE_LIMIT, type Parser, type SuiteTenantGateway } from '@mdm/contracts';
import { newCorrelation, type HttpTransport } from './http-transport.ts';

const COMPANY = '/tenant-company';

function checked<T>(operation: string, parser: Parser<T>, body: unknown): T {
  const result = parser(body, '$');
  if (!result.ok) throw new MdmContractError(operation, `${result.path}: se esperaba ${result.expected}`, newCorrelation());
  return result.value;
}

/** Cliente de P-32 a P-36, con cada respuesta ya validada (ADR-0109 P-FE-06). */
export function createHttpSuiteTenantGateway(transport: HttpTransport): SuiteTenantGateway {
  const signalOf = (signal: AbortSignal | undefined) => (signal === undefined ? {} : { signal });
  return {
    async listSuiteTenants(query, options) {
      const { body } = await transport.request('GET', '/suite-tenants', { query: { ...query, limit: SUITE_TENANT_PAGE_LIMIT }, ...signalOf(options?.signal) });
      return checked('P-35', parseSuiteTenantPage, body);
    },
    async getSuiteTenant(tenantId, options) {
      return checked('P-36', parseSuiteTenant, (await transport.request('GET', `/suite-tenants/${encodeURIComponent(tenantId)}`, signalOf(options?.signal))).body);
    },
    async getTenantCompany(options) {
      return checked('P-32', parseTenantCompany, (await transport.request('GET', COMPANY, signalOf(options?.signal))).body);
    },
    async linkTenantCompany(partyId, version) {
      const { etagVersion } = await transport.request('PUT', COMPANY, { body: { partyId }, ...(version === null ? { createOnly: true } : { ifMatch: version }) });
      if (etagVersion === null) throw new MdmContractError('P-33', 'la escritura no devolvió la versión (ETag)', newCorrelation());
      return { version: etagVersion };
    },
    async unlinkTenantCompany(version) {
      await transport.request('DELETE', COMPANY, { ifMatch: version });
    },
  };
}
