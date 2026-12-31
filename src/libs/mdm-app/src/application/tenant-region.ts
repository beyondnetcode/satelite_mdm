import { civilDateIn } from '@mdm/contracts';
import { createContext, use } from 'react';
import { FALLBACK_COUNTRY_CODE } from '../domain/establishment-form.ts';

/**
 * Lo que MDM usa de la región que el tenant eligió en el Studio de la suite (D-062 de SSM, D-070): su país, con el que nace una sede
 * cuando nadie dice otro, y su zona horaria, que decide qué día es hoy (G-731). Es personalización del tenant, no Geografía: solo se comparte el código ISO del país.
 */
export interface TenantRegion {
  /** ISO 3166-1 alfa-2. */
  readonly countryCode: string;
  /** Zona IANA. */
  readonly timeZone?: string;
}

/** La región que entrega el anfitrión; `null` si el tenant aún no eligió o la suite no responde. */
export const MdmTenantRegionContext = createContext<TenantRegion | null>(null);

/** El país del tenant o, sin región elegida, el de omisión. */
export function useTenantCountry(): string {
  return use(MdmTenantRegionContext)?.countryCode ?? FALLBACK_COUNTRY_CODE;
}

/** La zona horaria del tenant, o `null` si aún no la eligió. */
export function useTenantTimeZone(): string | null {
  return use(MdmTenantRegionContext)?.timeZone ?? null;
}

/** El «hoy» de las vigencias y de las fechas que proponen los formularios: el día del tenant, el mismo con el que decide el servidor. */
export function useToday(): string {
  return civilDateIn(useTenantTimeZone());
}
