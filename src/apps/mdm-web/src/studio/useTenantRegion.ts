import type { TenantRegion } from '@mdm/app';
import { useEffect, useState } from 'react';
import { GATEWAY_SESSION_ENABLED } from '../session/gateway-session.ts';
import { fetchSuiteRegion } from './suite-region.ts';

/** La región del tenant de la sesión, leída del servidor de la suite al entrar. Con la sesión de prueba no hay servidor: `null`. */
export function useTenantRegion(tenantCode: string): TenantRegion | null {
  const [served, setServed] = useState<{ readonly tenant: string; readonly region: TenantRegion | null } | null>(null);
  useEffect(() => {
    if (!GATEWAY_SESSION_ENABLED) return undefined;
    let alive = true;
    void fetchSuiteRegion().then((region) => {
      if (alive) setServed({ tenant: tenantCode, region });
    });
    return () => {
      alive = false;
    };
  }, [tenantCode]);
  return served?.tenant === tenantCode ? served.region : null;
}
