import type { SuiteTenantType } from '@mdm/app';
import { useEffect, useState } from 'react';
import { GATEWAY_SESSION_ENABLED } from '../session/gateway-session.ts';
import { fetchTenantType } from './suite-tenant-admin.ts';

/** El tipo del tenant de la sesión, leído del servidor de la suite al entrar. Con la sesión de prueba no hay servidor: `null`. */
export function useTenantType(tenantCode: string): SuiteTenantType | null {
  const [served, setServed] = useState<{ readonly tenant: string; readonly type: SuiteTenantType | null } | null>(null);
  useEffect(() => {
    if (!GATEWAY_SESSION_ENABLED) return undefined;
    let alive = true;
    void fetchTenantType().then((type) => {
      if (alive) setServed({ tenant: tenantCode, type });
    });
    return () => {
      alive = false;
    };
  }, [tenantCode]);
  return served?.tenant === tenantCode ? served.type : null;
}
