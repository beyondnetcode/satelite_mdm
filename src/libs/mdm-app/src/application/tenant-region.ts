import { createContext, use } from 'react';
import { FALLBACK_COUNTRY_CODE } from '../domain/establishment-form.ts';

/**
 * Lo que MDM usa de la región que el tenant eligió en el Studio de la suite (D-062 de SSM, D-070): su país, con el que nace una sede
 * cuando nadie dice otro. Es personalización del tenant, no Geografía: solo se comparte el código ISO del país.
 */
export interface TenantRegion {
  /** ISO 3166-1 alfa-2. */
  readonly countryCode: string;
}

/** La región que entrega el anfitrión; `null` si el tenant aún no eligió o la suite no responde. */
export const MdmTenantRegionContext = createContext<TenantRegion | null>(null);

/** El país del tenant o, sin región elegida, el de omisión. */
export function useTenantCountry(): string {
  return use(MdmTenantRegionContext)?.countryCode ?? FALLBACK_COUNTRY_CODE;
}
