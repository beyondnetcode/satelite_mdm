import type { AppConfigurationPort } from '@suite/studio';
import { createContext, use } from 'react';

/** La configuración de MDM en el tenant vigente (Studio, D-053); `null` si el anfitrión no la entrega. */
export const MdmConfigurationContext = createContext<AppConfigurationPort | null>(null);

export function useMdmConfiguration(): AppConfigurationPort | null {
  return use(MdmConfigurationContext);
}
