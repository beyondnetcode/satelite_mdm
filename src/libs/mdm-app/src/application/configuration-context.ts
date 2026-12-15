import type { AppConfigurationPort, BrandingPort } from '@suite/studio';
import { createContext, use } from 'react';

/** La configuración de MDM en el tenant vigente (Studio, D-053); `null` si el anfitrión no la entrega. */
export const MdmConfigurationContext = createContext<AppConfigurationPort | null>(null);

export function useMdmConfiguration(): AppConfigurationPort | null {
  return use(MdmConfigurationContext);
}

/** La marca del tenant vigente para administrarla en Studio (white labeling, D-054); `null` si el anfitrión no la entrega. */
export const MdmBrandingContext = createContext<BrandingPort | null>(null);

export function useMdmBranding(): BrandingPort | null {
  return use(MdmBrandingContext);
}
