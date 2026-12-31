// API pública de MDM: solo el módulo montable. Nada más se importa de forma estática, para que la entrada
// quede en su propio chunk (D-026, D-044).
export { mdmModule } from './mdm-module.ts';
// Los scopes del token que el anfitrión entrega (G-163 de SSM): solo un contexto de React, no arrastra la entrada.
export { MdmGrantedScopesContext } from './application/granted-scopes.ts';
// El anfitrión dice que hay `mdm-api` detrás para los socios de negocio (D-074): también solo un contexto.
export { MdmLegacyAddressContext } from './application/legacy-address-report.ts';
export { MdmPartyApiContext } from './application/party-api.ts';
// La región del tenant que el anfitrión entrega (D-070): también solo un contexto.
export { MdmTenantRegionContext, type TenantRegion } from './application/tenant-region.ts';
// El tipo del tenant (D-102): también solo un contexto.
export { MdmTenantTypeContext } from './application/platform-data.ts';
export type { SuiteTenantType } from '@mdm/contracts';
// Dónde se administran los tenants, si la persona puede (D-082): también solo un contexto.
export { MdmTenantAdminContext } from './application/suite-tenant-admin.ts';
